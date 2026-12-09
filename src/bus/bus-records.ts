// Writing and reading the records of the bus. Every write is checked against its schema
// and stamped with the actor. Every read is one of the questions in docs/bus-records.md.

import { idAt, newId } from './id.js';
import { key } from './keys.js';
import {
  APPROVAL_MOVES,
  SCHEMAS,
  WRITTEN_ONCE,
  hashInput,
  type Actor,
  type Approval,
  type BusRecord,
  type Channel,
  type Event,
  type Message,
  type Product,
  type RecordOf,
  type RecordType,
  type Task,
  type Thread,
} from './records.js';
import type { Store } from './store.js';

type Stamped = 'type' | 'id' | 'actor' | 'createdAt' | 'updatedAt' | 'version';
type Fixed = Stamped | 'productId' | 'ownerId';

/** What a caller gives for a new record. The bus adds the id, the times, the version and the actor. */
export type NewRecord<T extends RecordType> = T extends 'product'
  ? Omit<Product, Stamped | 'productId'> & { id: string }
  : T extends 'approval'
    ? Omit<Approval, Stamped | 'inputHash'>
    : Omit<RecordOf<T>, Stamped>;

export type Change<R extends BusRecord> = Partial<Omit<R, Fixed>>;

export class Refused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Refused';
  }
}

export class BusRecords {
  constructor(
    private readonly store: Store,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create<T extends RecordType>(type: T, fields: NewRecord<T>, actor: Actor): Promise<RecordOf<T>> {
    const at = this.now();
    const given = fields as Record<string, unknown>;
    const record = SCHEMAS[type].parse({
      ...given,
      type,
      id: type === 'product' ? given.id : newId(at.getTime()),
      ...(type === 'product' && { productId: given.id }),
      ...(type === 'approval' && { inputHash: hashInput(String(given.tool), given.input) }),
      actor,
      createdAt: at.toISOString(),
      updatedAt: at.toISOString(),
      version: 1,
    });
    await this.store.put(record, { expectedVersion: 0 });
    return record as RecordOf<T>;
  }

  /** Changes a record as it was read. Refused when someone else changed it in between. */
  async change<R extends BusRecord>(record: R, change: Change<R>, actor: Actor): Promise<R> {
    if (WRITTEN_ONCE.includes(record.type)) throw new Refused(`a ${record.type} is written once`);
    const next = { ...record, ...change } as BusRecord;
    for (const field of ['type', 'id', 'productId', 'ownerId', 'createdAt'] as const) {
      if (next[field] !== record[field]) throw new Refused(`${field} cannot change`);
    }
    if (record.type === 'approval' && next.type === 'approval') {
      if (next.inputHash !== record.inputHash || next.tool !== record.tool) {
        throw new Refused('an approval stays with its action');
      }
      if (next.status !== record.status && !APPROVAL_MOVES[record.status].includes(next.status)) {
        throw new Refused(`an approval cannot go from ${record.status} to ${next.status}`);
      }
    }
    const checked = SCHEMAS[record.type].parse({
      ...next,
      actor,
      updatedAt: this.now().toISOString(),
      version: record.version + 1,
    });
    await this.store.put(checked, { expectedVersion: record.version });
    return checked as R;
  }

  async get<T extends RecordType>(type: T, productId: string, id: string): Promise<RecordOf<T> | undefined> {
    return (await this.store.get(key.product(productId), key.sort(type, id))) as RecordOf<T> | undefined;
  }

  async productsOf(ownerId: string): Promise<Product[]> {
    return (await this.store.query('gsi1', key.owner(ownerId), { prefix: key.sort('product') })) as Product[];
  }

  async channels(productId: string): Promise<Channel[]> {
    return (await this.store.query('main', key.product(productId), { prefix: key.sort('channel') })) as Channel[];
  }

  /** The threads of a channel, newest first. */
  async threads(productId: string, channelId: string, limit?: number): Promise<Thread[]> {
    const found = await this.store.query('gsi1', key.channel(channelId), { newestFirst: true, ...(limit && { limit }) });
    return within(productId, found) as Thread[];
  }

  /** The messages of a thread, oldest first. */
  async messages(productId: string, threadId: string): Promise<Message[]> {
    return within(productId, await this.store.query('gsi1', key.thread(threadId))) as Message[];
  }

  async tasksByStatus(productId: string, status: Task['status']): Promise<Task[]> {
    return (await this.store.query('gsi1', key.tasksByStatus(productId, status))) as Task[];
  }

  async tasksOfRole(productId: string, role: string): Promise<Task[]> {
    return (await this.store.query('gsi2', key.tasksOfRole(productId, role))) as Task[];
  }

  /** The owner's inbox: what waits for an answer, over all products, oldest first. */
  async pendingApprovals(ownerId: string): Promise<Approval[]> {
    return (await this.store.query('gsi1', key.approvalsOfOwner(ownerId, 'pending'))) as Approval[];
  }

  /** A yes for this exact action that is not used and not expired, if there is one. */
  async unusedApproval(productId: string, tool: string, input: unknown): Promise<Approval | undefined> {
    const hash = hashInput(tool, input);
    const found = (await this.store.query('gsi2', key.approvalsByHash(productId, hash))) as Approval[];
    const now = this.now().toISOString();
    return found.find((a) => a.status === 'allowed' && a.expiresAt > now);
  }

  async eventsOfTask(productId: string, taskId: string): Promise<Event[]> {
    return within(productId, await this.store.query('gsi1', key.task(taskId), { prefix: key.sort('event') })) as Event[];
  }

  /** The events of a product from one moment up to another, for today's cost and the feed. */
  async eventsBetween(productId: string, from: Date, before: Date): Promise<Event[]> {
    return (await this.store.query('main', key.product(productId), {
      from: key.sort('event', idAt(from)),
      before: key.sort('event', idAt(before)),
    })) as Event[];
  }

  /** What an agent did last, for its state in the office. */
  async lastEventOf(productId: string, agentId: string): Promise<Event | undefined> {
    const [last] = await this.store.query('gsi2', key.eventsOfAgent(productId, agentId), { newestFirst: true, limit: 1 });
    return last as Event | undefined;
  }
}

// A partition named by a channel, thread or task does not name its product, so check it.
function within(productId: string, records: BusRecord[]): BusRecord[] {
  return records.filter((r) => r.productId === productId);
}
