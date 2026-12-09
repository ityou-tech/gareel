import { describe, expect, it } from 'vitest';
import { MemoryTokenKey, mintToken, readToken, type TokenClaims } from '../src/bus/index.js';

const now = new Date('2026-12-09T10:00:00Z');
const claims: TokenClaims = {
  agent: 'developer',
  product: 'birds',
  owner: 'enri',
  session: 'sesn_1',
  exp: now.getTime() / 1000 + 3600,
};

describe('a bus token', () => {
  it('gives back its claims when the key and the time are right', async () => {
    const key = new MemoryTokenKey();
    const token = await mintToken(key, claims);
    expect(await readToken(key, token, now)).toEqual(claims);
  });

  it('is refused when someone changes its claims', async () => {
    const key = new MemoryTokenKey();
    const [, mac] = (await mintToken(key, claims)).split('.');
    const changed = Buffer.from(JSON.stringify({ ...claims, product: 'blog' })).toString('base64url');
    expect(await readToken(key, `${changed}.${mac}`, now)).toBeUndefined();
  });

  it('is refused when another key made it', async () => {
    const token = await mintToken(new MemoryTokenKey(), claims);
    expect(await readToken(new MemoryTokenKey(), token, now)).toBeUndefined();
  });

  it('is refused from the second it expires', async () => {
    const key = new MemoryTokenKey();
    const token = await mintToken(key, claims);
    expect(await readToken(key, token, new Date(claims.exp * 1000 - 1))).toEqual(claims);
    expect(await readToken(key, token, new Date(claims.exp * 1000))).toBeUndefined();
  });

  it('is refused when it is not a token at all', async () => {
    const key = new MemoryTokenKey();
    const token = await mintToken(key, claims);
    for (const wrong of ['', 'abc', 'a.b', `${token}.extra`, token.replace('.', '')]) {
      expect(await readToken(key, wrong, now)).toBeUndefined();
    }
  });

  it('cannot be made with claims of the wrong shape', async () => {
    const key = new MemoryTokenKey();
    await expect(mintToken(key, { ...claims, product: 'birds#TASK' })).rejects.toThrow();
    await expect(mintToken(key, { ...claims, session: undefined } as never)).rejects.toThrow();
    await expect(mintToken(key, { ...claims, role: 'admin' } as never)).rejects.toThrow();
  });
});
