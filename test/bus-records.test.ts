import { beforeEach, describe, expect, it } from 'vitest';
import {
  BusRecords,
  COMPANY,
  MemoryStore,
  Refused,
  VersionConflict,
  hashInput,
  idAt,
  keysFor,
  newId,
  type Actor,
} from '../src/bus/index.js';

const owner: Actor = { kind: 'owner', id: 'enri' };
const dev: Actor = { kind: 'agent', id: 'developer' };
const bus: Actor = { kind: 'bus', id: 'gate' };

let clock: Date;
let records: BusRecords;
const tick = (ms = 1000) => (clock = new Date(clock.getTime() + ms));

const product = (id: string, ownerId = 'enri') =>
  records.create(
    'product',
    { id, ownerId, name: id, repos: [`example/${id}`], ruleFiles: ['CLAUDE.md'], accounts: [], monthlyBudgetUsd: 20 },
    owner,
  );
const scope = (productId = 'birds') => ({ productId, ownerId: 'enri' });
const task = (fields: object = {}, productId = 'birds') =>
  records.create('task', { ...scope(productId), title: 'Bump one package', goal: 'Stay current', status: 'todo', ...fields }, dev);
const approval = (input: unknown = { version: '1.0' }, fields: object = {}) =>
  records.create(
    'approval',
    {
      ...scope(),
      sessionId: 'sesn_1',
      requestedBy: 'developer',
      tool: 'deploy',
      input: input as never,
      summary: 'Deploy 1.0',
      status: 'pending',
      expiresAt: new Date(clock.getTime() + 24 * 3600_000).toISOString(),
      ...fields,
    },
    dev,
  );

beforeEach(() => {
  clock = new Date('2026-12-09T10:00:00Z');
  records = new BusRecords(new MemoryStore(), () => clock);
});

describe('every record', () => {
  it('names its product, its owner and the actor of its last change', async () => {
    const made = await task();
    expect(made).toMatchObject({ productId: 'birds', ownerId: 'enri', actor: dev, version: 1 });
    tick();
    const changed = await records.change(made, { status: 'in_progress' }, bus);
    expect(changed).toMatchObject({ actor: bus, version: 2, createdAt: made.createdAt });
    expect(changed.updatedAt > made.updatedAt).toBe(true);
  });

  it('is refused without a product, an owner or an actor', async () => {
    await expect(task({ productId: undefined })).rejects.toThrow();
    await expect(task({ ownerId: undefined })).rejects.toThrow();
    await expect(
      records.create('task', { ...scope(), title: 't', goal: 'g', status: 'todo' }, undefined as never),
    ).rejects.toThrow();
    await expect(
      records.create('task', { ...scope(), title: 't', goal: 'g', status: 'todo' }, { kind: 'stranger', id: 'x' } as never),
    ).rejects.toThrow();
  });

  it('is refused with a field it does not know, or an id that could break a key', async () => {
    await expect(task({ surprise: true })).rejects.toThrow();
    await expect(task({ productId: 'birds#TASK' })).rejects.toThrow();
    await expect(task({ assignee: 'dev#x' })).rejects.toThrow();
  });

  it('keeps its product, owner and id for good', async () => {
    const made = await task();
    for (const change of [{ productId: 'other' }, { ownerId: 'other' }, { id: newId() }, { type: 'event' }]) {
      await expect(records.change(made, change as never, bus)).rejects.toThrow(Refused);
    }
  });

  it('is not overwritten by a writer who read an older version', async () => {
    const made = await task();
    await records.change(made, { status: 'in_progress' }, dev);
    await expect(records.change(made, { status: 'done' }, dev)).rejects.toThrow(VersionConflict);
    await expect(product('birds').then(() => product('birds'))).rejects.toThrow(VersionConflict);
  });

  it('can belong to the company when it spans products', async () => {
    expect((await task({}, COMPANY)).productId).toBe(COMPANY);
  });
});

describe('the records', () => {
  it('a product is its own product, listed for its owner', async () => {
    const birds = await product('birds');
    expect(birds.productId).toBe('birds');
    await product('blog');
    await product('elsewhere', 'someone');
    expect((await records.productsOf('enri')).map((p) => p.id)).toEqual(['birds', 'blog']);
    expect(await records.get('product', 'birds', 'birds')).toEqual(birds);
  });

  it('a task carries the goal it serves', async () => {
    await expect(task({ goal: undefined })).rejects.toThrow();
    await expect(task({ goal: '' })).rejects.toThrow();
  });

  it('a thread ends in a decision or a question', async () => {
    const channel = await records.create('channel', { ...scope(), name: 'general', kind: 'text' }, owner);
    const thread = await records.create(
      'thread',
      { ...scope(), channelId: channel.id, title: 'Which version', turnBudget: 6, turnsUsed: 0, status: 'open' },
      dev,
    );
    await expect(records.change(thread, { status: 'decided' }, dev)).rejects.toThrow();
    const decided = await records.change(thread, { status: 'decided', outcome: 'Version 5' }, dev);
    expect(decided.outcome).toBe('Version 5');
  });

  it('a message and an event are written once', async () => {
    const event = await records.create('event', { ...scope(), kind: 'cost', detail: 'session', costUsd: 0.33 }, bus);
    await expect(records.change(event, { costUsd: 0 }, bus)).rejects.toThrow(Refused);
  });
});

describe('an approval', () => {
  it('carries the fingerprint of its exact action, whatever the order of the keys', async () => {
    const made = await approval({ version: '1.0', region: 'eu' });
    expect(made.inputHash).toBe(hashInput('deploy', { region: 'eu', version: '1.0' }));
    expect(made.inputHash).not.toBe(hashInput('deploy', { region: 'eu', version: '2.0' }));
    expect(made.inputHash).not.toBe(hashInput('delete', { region: 'eu', version: '1.0' }));
  });

  it('stays with its action', async () => {
    const made = await approval();
    await expect(records.change(made, { input: { version: '2.0' } }, bus)).rejects.toThrow();
    await expect(
      records.change(made, { input: { version: '2.0' }, inputHash: hashInput('deploy', { version: '2.0' }) }, bus),
    ).rejects.toThrow(Refused);
    await expect(records.change(made, { tool: 'delete' }, bus)).rejects.toThrow(Refused);
  });

  it('a no carries a reason', async () => {
    const made = await approval();
    const decidedAt = clock.toISOString();
    await expect(records.change(made, { status: 'denied', decidedAt }, owner)).rejects.toThrow();
    const denied = await records.change(made, { status: 'denied', decidedAt, reason: 'not on a Sunday' }, owner);
    expect(denied.reason).toBe('not on a Sunday');
    await expect(records.change(denied, { status: 'allowed' }, owner)).rejects.toThrow(Refused);
  });

  it('is used once, and only after a yes', async () => {
    const made = await approval();
    const at = clock.toISOString();
    await expect(records.change(made, { status: 'used', decidedAt: at, usedAt: at }, bus)).rejects.toThrow(Refused);
    const allowed = await records.change(made, { status: 'allowed', decidedAt: at }, owner);
    const used = await records.change(allowed, { status: 'used', usedAt: at }, bus);
    await expect(records.change(used, { status: 'allowed' }, bus)).rejects.toThrow(Refused);
    await expect(records.change(allowed, { status: 'used', usedAt: at }, bus)).rejects.toThrow(VersionConflict);
  });

  it('is found unused for its exact action only, until it is used or expires', async () => {
    const input = { version: '1.0' };
    const made = await approval(input);
    expect(await records.unusedApproval('birds', 'deploy', input)).toBeUndefined();
    const allowed = await records.change(made, { status: 'allowed', decidedAt: clock.toISOString() }, owner);
    expect((await records.unusedApproval('birds', 'deploy', input))?.id).toBe(made.id);
    expect(await records.unusedApproval('birds', 'deploy', { version: '2.0' })).toBeUndefined();
    expect(await records.unusedApproval('blog', 'deploy', input)).toBeUndefined();
    tick(25 * 3600_000);
    expect(await records.unusedApproval('birds', 'deploy', input)).toBeUndefined();
    tick(-25 * 3600_000);
    await records.change(allowed, { status: 'used', usedAt: clock.toISOString() }, bus);
    expect(await records.unusedApproval('birds', 'deploy', input)).toBeUndefined();
  });

  it('waits in the owner\'s inbox over all products, oldest first, until it is answered', async () => {
    const first = await approval();
    tick();
    const second = await records.create(
      'approval',
      { ...scope('blog'), sessionId: 's2', requestedBy: 'developer', tool: 'publish', input: 'post-1', summary: 'Publish', status: 'pending', expiresAt: '2026-12-10T10:00:00Z' },
      dev,
    );
    await approval({}, { ownerId: 'someone' });
    expect((await records.pendingApprovals('enri')).map((a) => a.id)).toEqual([first.id, second.id]);
    await records.change(first, { status: 'allowed', decidedAt: clock.toISOString() }, owner);
    expect((await records.pendingApprovals('enri')).map((a) => a.id)).toEqual([second.id]);
  });
});

describe('the questions the table answers', () => {
  it('channels of a product; threads of a channel newest first; messages of a thread oldest first', async () => {
    const general = await records.create('channel', { ...scope(), name: 'general', kind: 'text' }, owner);
    await records.create('channel', { ...scope('blog'), name: 'general', kind: 'text' }, owner);
    expect((await records.channels('birds')).map((c) => c.id)).toEqual([general.id]);

    const thread = (title: string) =>
      records.create('thread', { ...scope(), channelId: general.id, title, turnBudget: 6, turnsUsed: 0, status: 'open' }, dev);
    const one = await thread('one');
    tick();
    const two = await thread('two');
    expect((await records.threads('birds', general.id)).map((t) => t.title)).toEqual(['two', 'one']);
    expect((await records.threads('birds', general.id, 1)).map((t) => t.title)).toEqual(['two']);
    expect(await records.threads('blog', general.id)).toEqual([]);

    const say = (body: string) =>
      records.create('message', { ...scope(), channelId: general.id, threadId: one.id, body, mentions: ['tester'] }, dev);
    await say('ping');
    await say('pong');
    expect((await records.messages('birds', one.id)).map((m) => m.body)).toEqual(['ping', 'pong']);
    expect(await records.messages('birds', two.id)).toEqual([]);
    expect(await records.messages('blog', one.id)).toEqual([]);
  });

  it('tasks by status and by role, which follow a change', async () => {
    const one = await task({ assignee: 'developer' });
    await task({ assignee: 'tester' });
    await task({}, 'blog');
    expect((await records.tasksByStatus('birds', 'todo')).length).toBe(2);
    expect((await records.tasksOfRole('birds', 'developer')).map((t) => t.id)).toEqual([one.id]);
    await records.change(one, { status: 'done', assignee: 'tester' }, dev);
    expect((await records.tasksByStatus('birds', 'todo')).length).toBe(1);
    expect((await records.tasksByStatus('birds', 'done')).map((t) => t.id)).toEqual([one.id]);
    expect(await records.tasksOfRole('birds', 'developer')).toEqual([]);
    expect((await records.tasksOfRole('birds', 'tester')).length).toBe(2);
  });

  it('events of a task, of a stretch of time, and the last of an agent', async () => {
    const work = await task();
    const event = (detail: string, fields: object = {}) =>
      records.create('event', { ...scope(), kind: 'tool_call', detail, agentId: 'developer', ...fields }, bus);
    await event('yesterday', { taskId: work.id });
    clock = new Date('2026-12-10T08:00:00Z');
    await event('today 1', { taskId: work.id, kind: 'cost', costUsd: 0.2 });
    tick();
    await event('today 2', { kind: 'cost', costUsd: 0.13, agentId: 'tester' });
    await records.create('event', { ...scope('blog'), kind: 'cost', detail: 'other product', costUsd: 9 }, bus);

    expect((await records.eventsOfTask('birds', work.id)).map((e) => e.detail)).toEqual(['yesterday', 'today 1']);
    expect(await records.eventsOfTask('blog', work.id)).toEqual([]);
    const today = await records.eventsBetween('birds', new Date('2026-12-10T00:00:00Z'), new Date('2026-12-11T00:00:00Z'));
    expect(today.map((e) => e.detail)).toEqual(['today 1', 'today 2']);
    expect(today.reduce((sum, e) => sum + (e.costUsd ?? 0), 0)).toBeCloseTo(0.33);
    expect((await records.lastEventOf('birds', 'developer'))?.detail).toBe('today 1');
    expect(await records.lastEventOf('birds', 'nobody')).toBeUndefined();
  });
});

describe('ids and keys', () => {
  it('ids sort by the time they were made, also within one millisecond', () => {
    const t = Date.UTC(2030, 0, 1);
    const ids = [newId(t), newId(t), newId(t), newId(t + 1000)];
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(4);
    expect(idAt(t) <= ids[0]!).toBe(true);
    expect(idAt(t + 1000) > ids[2]!).toBe(true);
  });

  it('an id never sorts before one made earlier, even when the clock steps back', () => {
    const t = Date.UTC(2031, 0, 1);
    const first = newId(t);
    expect(newId(t - 5000) > first).toBe(true);
  });

  it('every record sits under its product, by type and id', async () => {
    const made = await task({ assignee: 'developer' });
    expect(keysFor(made)).toEqual({
      pk: 'PRODUCT#birds',
      sk: `TASK#${made.id}`,
      gsi1pk: 'PRODUCT#birds#TASKS#todo',
      gsi1sk: `TASK#${made.id}`,
      gsi2pk: 'PRODUCT#birds#ROLE#developer',
      gsi2sk: `TASK#${made.id}`,
    });
  });
});
