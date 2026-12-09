// The records of the bus: what is stored, and in what shape.
// Every record names its product, its owner and the actor of its last change.

import { createHash } from 'node:crypto';
import { z } from 'zod';

/** Work that spans products belongs to the company. */
export const COMPANY = 'company';

// An id never holds '#': the keys of the table use it as a separator.
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'lower case letters, digits and dashes');
const plainId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/, 'no spaces and no #');
const ulid = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, 'a ULID');
const time = z.iso.datetime();
const text = z.string().min(1);

/** The shapes of ids, for other parts of the bus that take ids as input. */
export { slug as Slug, plainId as PlainId, ulid as Ulid };

/** Who did something: the owner, an agent in a role, or the bus itself. */
export const Actor = z.strictObject({
  kind: z.enum(['owner', 'agent', 'bus']),
  id: plainId,
});
export type Actor = z.infer<typeof Actor>;

const base = {
  id: ulid,
  productId: slug,
  ownerId: plainId,
  /** The actor of the last change. */
  actor: Actor,
  createdAt: time,
  updatedAt: time,
  /** Goes up by one on every change, so two writers cannot overwrite each other. */
  version: z.number().int().min(1),
};

export const Product = z
  .strictObject({
    ...base,
    type: z.literal('product'),
    id: slug,
    name: text,
    repos: z.array(text),
    ruleFiles: z.array(text),
    accounts: z.array(text),
    monthlyBudgetUsd: z.number().min(0),
  })
  .refine((p) => p.id === p.productId, { message: 'a product is its own product', path: ['productId'] });

export const Channel = z.strictObject({
  ...base,
  type: z.literal('channel'),
  name: text,
  kind: z.enum(['text', 'voice']),
});

export const Thread = z
  .strictObject({
    ...base,
    type: z.literal('thread'),
    channelId: ulid,
    title: text,
    turnBudget: z.number().int().min(1),
    turnsUsed: z.number().int().min(0),
    status: z.enum(['open', 'decided', 'asked_owner']),
    /** The decision, or the question to the owner. */
    outcome: text.optional(),
  })
  .refine((t) => t.status === 'open' || t.outcome !== undefined, {
    message: 'a thread ends in a decision or a question',
    path: ['outcome'],
  });

export const Message = z.strictObject({
  ...base,
  type: z.literal('message'),
  channelId: ulid,
  threadId: ulid,
  body: text,
  /** Agents that receive it. */
  mentions: z.array(plainId),
});

export const TASK_STATUSES = ['todo', 'in_progress', 'waiting_owner', 'blocked', 'done', 'failed'] as const;

export const Task = z.strictObject({
  ...base,
  type: z.literal('task'),
  title: text,
  /** The goal this task serves, so the agent knows why. */
  goal: text,
  status: z.enum(TASK_STATUSES),
  /** The role that does it. */
  assignee: plainId.optional(),
  threadId: ulid.optional(),
  spec: text.optional(),
  branch: text.optional(),
  pullRequest: text.optional(),
});

export const APPROVAL_STATUSES = ['pending', 'allowed', 'denied', 'used', 'expired'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** An approval only moves forward: a yes is used once, and nothing comes back. */
export const APPROVAL_MOVES: Record<ApprovalStatus, readonly ApprovalStatus[]> = {
  pending: ['allowed', 'denied', 'expired'],
  allowed: ['used', 'expired'],
  denied: [],
  used: [],
  expired: [],
};

export const Approval = z
  .strictObject({
    ...base,
    type: z.literal('approval'),
    taskId: ulid.optional(),
    sessionId: plainId,
    /** The agent that asks. */
    requestedBy: plainId,
    tool: text,
    /** The exact input of the action. */
    input: z.json(),
    /** SHA-256 of that input, see hashInput. */
    inputHash: z.string().regex(/^[0-9a-f]{64}$/),
    summary: text,
    evidence: text.optional(),
    recommendation: text.optional(),
    status: z.enum(APPROVAL_STATUSES),
    expiresAt: time,
    decidedAt: time.optional(),
    reason: text.optional(),
    usedAt: time.optional(),
  })
  .refine((a) => a.inputHash === hashInput(a.tool, a.input), {
    message: 'the hash is not that of this tool and input',
    path: ['inputHash'],
  })
  .refine((a) => a.status !== 'denied' || a.reason !== undefined, {
    message: 'a no carries a reason',
    path: ['reason'],
  })
  .refine((a) => a.status === 'pending' || a.status === 'expired' || a.decidedAt !== undefined, {
    message: 'a decision carries its time',
    path: ['decidedAt'],
  })
  .refine((a) => a.status !== 'used' || a.usedAt !== undefined, {
    message: 'a used approval carries its time',
    path: ['usedAt'],
  });

export const Event = z.strictObject({
  ...base,
  type: z.literal('event'),
  kind: z.enum(['tool_call', 'state_change', 'cost']),
  /** The agent it is about. */
  agentId: plainId.optional(),
  sessionId: plainId.optional(),
  taskId: ulid.optional(),
  detail: text,
  costUsd: z.number().min(0).optional(),
});

export const BusRecord = z.union([Product, Channel, Thread, Message, Task, Approval, Event]);

export type Product = z.infer<typeof Product>;
export type Channel = z.infer<typeof Channel>;
export type Thread = z.infer<typeof Thread>;
export type Message = z.infer<typeof Message>;
export type Task = z.infer<typeof Task>;
export type Approval = z.infer<typeof Approval>;
export type Event = z.infer<typeof Event>;
export type BusRecord = z.infer<typeof BusRecord>;
export type RecordType = BusRecord['type'];
export type RecordOf<T extends RecordType> = Extract<BusRecord, { type: T }>;

export const SCHEMAS = {
  product: Product,
  channel: Channel,
  thread: Thread,
  message: Message,
  task: Task,
  approval: Approval,
  event: Event,
} as const;

/** What happened stays as it was written. */
export const WRITTEN_ONCE: readonly RecordType[] = ['message', 'event'];

/** The same value always gives the same text, whatever the order of its keys. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The hash of one exact action: the SHA-256 of the tool and its input. */
export function hashInput(tool: string, input: unknown): string {
  return createHash('sha256').update(canonical({ tool, input })).digest('hex');
}
