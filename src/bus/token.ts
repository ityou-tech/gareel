// Bus tokens. A token says which agent is calling, for which product and session,
// and until when. The bus makes each token and checks it on every call.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { PlainId, Slug } from './records.js';

export const TokenClaims = z.strictObject({
  /** The agent's role, for example `developer`. */
  agent: PlainId,
  /** The only product the agent may act in. */
  product: Slug,
  /** The person the office works for. */
  owner: PlainId,
  /** The runtime session the token was made for. */
  session: PlainId,
  /** When the token expires, in seconds since 1970. */
  exp: z.number().int().positive(),
});
export type TokenClaims = z.infer<typeof TokenClaims>;

/** The key that makes and checks the MAC of a token. On AWS it is an HMAC key in KMS. */
export interface TokenKey {
  mac(message: Uint8Array): Promise<Uint8Array>;
  verifyMac(message: Uint8Array, mac: Uint8Array): Promise<boolean>;
}

/** A key in memory, for tests and local runs. Every new key is a new random secret. */
export class MemoryTokenKey implements TokenKey {
  private readonly secret = randomBytes(32);

  async mac(message: Uint8Array): Promise<Uint8Array> {
    return createHmac('sha256', this.secret).update(message).digest();
  }

  async verifyMac(message: Uint8Array, mac: Uint8Array): Promise<boolean> {
    const expected = await this.mac(message);
    return expected.length === mac.length && timingSafeEqual(expected, mac);
  }
}

/** Makes a token: the claims as JSON, a dot, and their MAC. Both parts are base64url. */
export async function mintToken(key: TokenKey, claims: TokenClaims): Promise<string> {
  const payload = Buffer.from(JSON.stringify(TokenClaims.parse(claims)));
  const mac = await key.mac(payload);
  return `${payload.toString('base64url')}.${Buffer.from(mac).toString('base64url')}`;
}

/** Checks a token. Returns its claims, or undefined when the MAC, the shape or the time is wrong. */
export async function readToken(key: TokenKey, token: string, now: Date = new Date()): Promise<TokenClaims | undefined> {
  const [payloadPart, macPart, extra] = token.split('.');
  if (!payloadPart || !macPart || extra !== undefined) return undefined;
  const payload = Buffer.from(payloadPart, 'base64url');
  if (!(await key.verifyMac(payload, Buffer.from(macPart, 'base64url')))) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(payload.toString('utf8'));
  } catch {
    return undefined;
  }
  const claims = TokenClaims.safeParse(json);
  if (!claims.success || claims.data.exp * 1000 <= now.getTime()) return undefined;
  return claims.data;
}
