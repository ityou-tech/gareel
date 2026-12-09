// The keys of the one table. docs/bus-records.md says which question each key answers.

import type { BusRecord, RecordType } from './records.js';

export type IndexName = 'main' | 'gsi1' | 'gsi2';

export interface Keys {
  pk: string;
  sk: string;
  gsi1pk?: string;
  gsi1sk?: string;
  gsi2pk?: string;
  gsi2sk?: string;
}

const PREFIX: Record<RecordType, string> = {
  product: 'PRODUCT',
  channel: 'CHANNEL',
  thread: 'THREAD',
  message: 'MESSAGE',
  task: 'TASK',
  approval: 'APPROVAL',
  event: 'EVENT',
};

/** The partition and sort key of a record: its product, then its type and id. */
export const key = {
  product: (productId: string) => `PRODUCT#${productId}`,
  sort: (type: RecordType, id = '') => `${PREFIX[type]}#${id}`,
  owner: (ownerId: string) => `OWNER#${ownerId}`,
  channel: (channelId: string) => `CHANNEL#${channelId}`,
  thread: (threadId: string) => `THREAD#${threadId}`,
  task: (taskId: string) => `TASK#${taskId}`,
  tasksByStatus: (productId: string, status: string) => `PRODUCT#${productId}#TASKS#${status}`,
  tasksOfRole: (productId: string, role: string) => `PRODUCT#${productId}#ROLE#${role}`,
  approvalsOfOwner: (ownerId: string, status: string) => `OWNER#${ownerId}#APPROVALS#${status}`,
  approvalsByHash: (productId: string, inputHash: string) => `PRODUCT#${productId}#HASH#${inputHash}`,
  eventsOfAgent: (productId: string, agentId: string) => `PRODUCT#${productId}#AGENT#${agentId}`,
};

export function keysFor(record: BusRecord): Keys {
  const keys: Keys = { pk: key.product(record.productId), sk: key.sort(record.type, record.id) };
  const sk = keys.sk;
  switch (record.type) {
    case 'product':
      return { ...keys, gsi1pk: key.owner(record.ownerId), gsi1sk: sk };
    case 'channel':
      return keys;
    case 'thread':
      return { ...keys, gsi1pk: key.channel(record.channelId), gsi1sk: sk };
    case 'message':
      return { ...keys, gsi1pk: key.thread(record.threadId), gsi1sk: sk };
    case 'task':
      return {
        ...keys,
        gsi1pk: key.tasksByStatus(record.productId, record.status),
        gsi1sk: sk,
        ...(record.assignee && { gsi2pk: key.tasksOfRole(record.productId, record.assignee), gsi2sk: sk }),
      };
    case 'approval':
      return {
        ...keys,
        gsi1pk: key.approvalsOfOwner(record.ownerId, record.status),
        gsi1sk: sk,
        gsi2pk: key.approvalsByHash(record.productId, record.inputHash),
        gsi2sk: sk,
      };
    case 'event':
      return {
        ...keys,
        ...(record.taskId && { gsi1pk: key.task(record.taskId), gsi1sk: sk }),
        ...(record.agentId && { gsi2pk: key.eventsOfAgent(record.productId, record.agentId), gsi2sk: sk }),
      };
  }
}
