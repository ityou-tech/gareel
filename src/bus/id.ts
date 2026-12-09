// A ULID: 48 bits of time, then 80 random bits. Ids sort by the time they were made,
// so "newest first" and "between two moments" are plain ranges on the sort key.

import { randomBytes } from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function encode(value: bigint, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out = ALPHABET[Number(value & 31n)] + out;
    value >>= 5n;
  }
  return out;
}

let lastTime = 0;
let lastRandom = 0n;

/** A new id. Two ids made in the same millisecond still sort in the order they were made. */
export function newId(now: number = Date.now()): string {
  if (now <= lastTime) {
    lastRandom += 1n;
  } else {
    lastTime = now;
    lastRandom = BigInt(`0x${randomBytes(10).toString('hex')}`) >> 1n;
  }
  return encode(BigInt(lastTime), 10) + encode(lastRandom, 16);
}

/** The lowest id of a moment: the start of a range of time. */
export function idAt(time: Date | number): string {
  return encode(BigInt(typeof time === 'number' ? time : time.getTime()), 10) + '0'.repeat(16);
}
