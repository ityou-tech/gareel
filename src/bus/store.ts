// Where records are kept. The table on AWS and the store in memory answer to the same interface.

import { keysFor, type IndexName, type Keys } from './keys.js';
import type { BusRecord } from './records.js';

export interface QueryOptions {
  /** Only sort keys that start with this. */
  prefix?: string;
  /** Only sort keys from this one on. */
  from?: string;
  /** Only sort keys before this one. */
  before?: string;
  newestFirst?: boolean;
  limit?: number;
}

export interface PutOptions {
  /** The version the stored record must have. 0 means: it must not exist yet. */
  expectedVersion: number;
}

export interface Store {
  /** Writes a record, and refuses when the stored version is not the expected one. */
  put(record: BusRecord, options: PutOptions): Promise<void>;
  get(pk: string, sk: string): Promise<BusRecord | undefined>;
  query(index: IndexName, pk: string, options?: QueryOptions): Promise<BusRecord[]>;
}

export class VersionConflict extends Error {
  constructor(pk: string, sk: string) {
    super(`${pk} ${sk} was changed by someone else`);
    this.name = 'VersionConflict';
  }
}

const INDEX: Record<IndexName, [keyof Keys, keyof Keys]> = {
  main: ['pk', 'sk'],
  gsi1: ['gsi1pk', 'gsi1sk'],
  gsi2: ['gsi2pk', 'gsi2sk'],
};

/** The store for tests and for the simulation. It keeps nothing after the process ends. */
export class MemoryStore implements Store {
  private readonly items = new Map<string, { keys: Keys; record: BusRecord }>();

  async put(record: BusRecord, { expectedVersion }: PutOptions): Promise<void> {
    const keys = keysFor(record);
    const at = `${keys.pk}|${keys.sk}`;
    const stored = this.items.get(at)?.record.version ?? 0;
    if (stored !== expectedVersion) throw new VersionConflict(keys.pk, keys.sk);
    this.items.set(at, { keys, record: structuredClone(record) });
  }

  async get(pk: string, sk: string): Promise<BusRecord | undefined> {
    const item = this.items.get(`${pk}|${sk}`);
    return item && structuredClone(item.record);
  }

  async query(index: IndexName, pk: string, options: QueryOptions = {}): Promise<BusRecord[]> {
    const [pkName, skName] = INDEX[index];
    const { prefix, from, before, newestFirst = false, limit } = options;
    const found = [...this.items.values()]
      .filter(({ keys }) => keys[pkName] === pk)
      .map(({ keys, record }) => ({ sk: keys[skName] as string, record }))
      .filter(({ sk }) => prefix === undefined || sk.startsWith(prefix))
      .filter(({ sk }) => from === undefined || sk >= from)
      .filter(({ sk }) => before === undefined || sk < before)
      .sort((a, b) => (a.sk < b.sk ? -1 : a.sk > b.sk ? 1 : 0));
    if (newestFirst) found.reverse();
    return found.slice(0, limit).map(({ record }) => structuredClone(record));
  }
}
