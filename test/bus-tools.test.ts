import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BUS_TOOLS,
  BusRecords,
  MemoryStore,
  MemoryTokenKey,
  createBusServer,
  functionUrlHandler,
  hashInput,
  mintToken,
  type Actor,
  type BusServer,
} from '../src/bus/index.js';

const HOUR = 3600_000;
const owner: Actor = { kind: 'owner', id: 'enri' };

let clock: Date;
let records: BusRecords;
let key: MemoryTokenKey;
let bus: BusServer;
let clients: Client[];

const scope = (productId = 'birds') => ({ productId, ownerId: 'enri' });

const tokenFor = (agent = 'developer', product = 'birds', expiresIn = HOUR) =>
  mintToken(key, {
    agent,
    product,
    owner: 'enri',
    session: `sesn-${agent}`,
    exp: Math.floor((clock.getTime() + expiresIn) / 1000),
  });

/** Connects as an agent would, with the official MCP client, in the older or the newest protocol version. */
async function connect(agent = 'developer', era: 'legacy' | 'modern' = 'legacy', product = 'birds') {
  const token = await tokenFor(agent, product);
  const client = new Client(
    { name: `test-${agent}`, version: '1.0.0' },
    era === 'modern' ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {},
  );
  const transport = new StreamableHTTPClientTransport(new URL('https://bus.test/mcp'), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
    fetch: (input, init) => bus.fetch(new Request(input, init)),
  });
  await client.connect(transport);
  clients.push(client);
  return client;
}

interface Answer {
  text: string;
  data: Record<string, any>;
  isError: boolean;
}

async function call(client: Client, name: string, args: Record<string, unknown>): Promise<Answer> {
  const result = (await client.callTool({ name, arguments: args })) as any;
  return { text: result.content?.[0]?.text ?? '', data: result.structuredContent ?? {}, isError: result.isError === true };
}

const rawPost = (headers: Record<string, string>, body: unknown) =>
  bus.fetch(
    new Request('https://bus.test/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
      body: JSON.stringify(body),
    }),
  );

const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'raw', version: '1.0.0' } },
};

beforeEach(async () => {
  clock = new Date('2026-12-09T10:00:00Z');
  records = new BusRecords(new MemoryStore(), () => clock);
  key = new MemoryTokenKey();
  bus = createBusServer({ records, tokenKey: key, now: () => clock, turnBudget: 3 });
  clients = [];
  for (const id of ['birds', 'blog']) {
    await records.create(
      'product',
      { id, ownerId: 'enri', name: id, repos: [], ruleFiles: [], accounts: [], monthlyBudgetUsd: 10 },
      owner,
    );
    await records.create('channel', { ...scope(id), name: 'general', kind: 'text' }, owner);
  }
});

afterEach(async () => {
  await Promise.all(clients.map((c) => c.close()));
});

describe('who may call the bus', () => {
  it('answers a client of the older and of the newest protocol version', async () => {
    for (const era of ['legacy', 'modern'] as const) {
      const { tools } = await (await connect('developer', era)).listTools();
      expect(tools.map((t) => t.name)).toEqual(BUS_TOOLS.map((t) => t.name));
      for (const tool of tools) {
        expect(tool.description).toBeTruthy();
        expect(tool.inputSchema.type).toBe('object');
      }
    }
  });

  it('refuses a request without a valid token', async () => {
    const other = await mintToken(new MemoryTokenKey(), {
      agent: 'developer',
      product: 'birds',
      owner: 'enri',
      session: 's',
      exp: clock.getTime() / 1000 + 3600,
    });
    const expired = await tokenFor('developer', 'birds', -1000);
    for (const headers of [
      {},
      { authorization: 'Bearer nonsense' },
      { authorization: `Bearer ${other}` },
      { authorization: `Bearer ${expired}` },
      { authorization: `Basic ${await tokenFor()}` },
    ]) {
      const response = await rawPost(headers, initialize);
      expect(response.status).toBe(401);
      expect(response.headers.get('www-authenticate')).toContain('Bearer');
    }
    expect((await rawPost({ authorization: `Bearer ${await tokenFor()}` }, initialize)).status).toBe(200);
  });

  it('takes the agent from the token, never from the call', async () => {
    const tester = await connect('tester');
    const started = await call(tester, 'start_thread', { channel: 'general', title: 'Hello', body: 'First' });
    const [message] = await records.messages('birds', started.data.thread);
    expect(message?.actor).toEqual({ kind: 'agent', id: 'tester' });

    for (const sneaky of [{ agent: 'owner' }, { productId: 'blog' }, { actor: { kind: 'owner', id: 'enri' } }]) {
      const answer = await call(tester, 'post', { thread: started.data.thread, body: 'Hi', ...sneaky });
      expect(answer.isError).toBe(true);
    }
  });

  it('acts only inside the product of the token', async () => {
    const channel = (await records.channels('blog'))[0]!;
    const thread = await records.create(
      'thread',
      { ...scope('blog'), channelId: channel.id, title: 'Blog', turnBudget: 5, turnsUsed: 0, status: 'open' },
      owner,
    );
    const task = await records.create(
      'task',
      { ...scope('blog'), title: 'Write', goal: 'A post', status: 'todo', assignee: 'developer' },
      owner,
    );
    const developer = await connect('developer');
    expect((await call(developer, 'read_thread', { thread: thread.id })).text).toBe(`There is no thread with the id ${thread.id}.`);
    expect((await call(developer, 'post', { thread: thread.id, body: 'Hi' })).isError).toBe(true);
    expect((await call(developer, 'update_task', { task: task.id, status: 'done' })).isError).toBe(true);
    expect((await call(developer, 'list_tasks', {})).data.tasks).toEqual([]);
    expect((await records.get('task', 'blog', task.id))?.status).toBe('todo');
  });
});

describe('threads', () => {
  it('start, post, read and close a thread, within its turns', async () => {
    const developer = await connect('developer');
    const started = await call(developer, 'start_thread', {
      channel: 'general',
      title: 'Which version',
      body: 'Version 5 or 6?',
      mentions: ['tester'],
    });
    expect(started.isError).toBe(false);
    const thread = started.data.thread;

    expect((await call(developer, 'post', { thread, body: 'I say 6.' })).text).toContain('turn 2 of 3');
    const read = await call(developer, 'read_thread', { thread });
    expect(read.data.messages.map((m: any) => [m.from, m.body])).toEqual([
      ['developer', 'Version 5 or 6?'],
      ['developer', 'I say 6.'],
    ]);
    expect(read.data.messages[0].mentions).toEqual(['tester']);

    expect((await call(developer, 'post', { thread, body: 'Last one.' })).text).toContain('turn 3 of 3');
    const full = await call(developer, 'post', { thread, body: 'One more?' });
    expect(full.isError).toBe(true);
    expect(full.text).toContain('used all its 3 turns');

    const closed = await call(developer, 'close_thread', { thread, status: 'decided', outcome: 'Version 6.' });
    expect(closed.isError).toBe(false);
    expect((await call(developer, 'post', { thread, body: 'Hi' })).text).toContain('Version 6.');
    expect((await call(developer, 'close_thread', { thread, status: 'decided', outcome: 'Again' })).isError).toBe(true);
  });

  it('names the channels when the channel is wrong', async () => {
    const answer = await call(await connect(), 'start_thread', { channel: 'random', title: 'Hi', body: 'Hi' });
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain('"general"');
  });

  it('refuses a message that is too long, with a reason the agent can read', async () => {
    const answer = await call(await connect(), 'start_thread', { channel: 'general', title: 'Hi', body: 'x'.repeat(8001) });
    expect(answer.isError).toBe(true);
    expect(answer.text).toMatch(/body/);
  });
});

describe('tasks', () => {
  it('create, list and update a task', async () => {
    const developer = await connect('developer');
    expect((await call(developer, 'create_task', { title: 'No goal' })).isError).toBe(true);

    const created = await call(developer, 'create_task', {
      title: 'Bump one package',
      goal: 'Stay current',
      assignee: 'developer',
    });
    const task = created.data.task;
    const stored = await records.get('task', 'birds', task);
    expect(stored).toMatchObject({ status: 'todo', assignee: 'developer', actor: { kind: 'agent', id: 'developer' } });
    expect(stored).not.toHaveProperty('spec');

    expect((await call(developer, 'list_tasks', {})).data.tasks.map((t: any) => t.id)).toEqual([task]);
    expect((await call(developer, 'list_tasks', { role: 'tester' })).data.tasks).toEqual([]);

    const updated = await call(developer, 'update_task', { task, status: 'in_progress', branch: 'gareel/bump' });
    expect(updated.text).toBe(`Updated task ${task}: status in_progress, branch gareel/bump.`);
    expect((await call(developer, 'list_tasks', { status: 'in_progress' })).data.tasks[0]).toMatchObject({
      id: task,
      branch: 'gareel/bump',
    });
    expect((await call(developer, 'list_tasks', { status: 'in_progress', role: 'tester' })).data.tasks).toEqual([]);
    expect((await call(developer, 'update_task', { task })).text).toBe('Give at least one field to change.');
  });
});

describe('approvals', () => {
  it('asks the owner, waits, and shows the answer', async () => {
    const developer = await connect('developer');
    const plan = { steps: ['bump fast-xml-parser', 'run every check', 'push once'] };
    const asked = await call(developer, 'request_approval', { tool: 'plan', input: plan, summary: 'Bump one package.' });
    expect(asked.data.expiresAt).toBe('2026-12-10T10:00:00.000Z');

    const stored = await records.get('approval', 'birds', asked.data.approval);
    expect(stored).toMatchObject({
      status: 'pending',
      tool: 'plan',
      inputHash: hashInput('plan', plan),
      requestedBy: 'developer',
      sessionId: 'sesn-developer',
    });
    expect((await call(developer, 'check_approval', { approval: stored!.id })).data.status).toBe('pending');

    await records.change(stored!, { status: 'denied', decidedAt: clock.toISOString(), reason: 'Not on a Sunday.' }, owner);
    const denied = await call(developer, 'check_approval', { approval: stored!.id });
    expect(denied.data.status).toBe('denied');
    expect(denied.text).toContain('Not on a Sunday.');
  });

  it('shows an approval as expired once its time has passed', async () => {
    const developer = await connect('developer');
    const asked = await call(developer, 'request_approval', { tool: 'plan', input: 'Plan A', summary: 'Plan A.' });
    clock = new Date(clock.getTime() + 25 * HOUR);
    expect((await call(await connect('developer'), 'check_approval', { approval: asked.data.approval })).data.status).toBe(
      'expired',
    );
  });

  it('refuses an input that is too large', async () => {
    const answer = await call(await connect(), 'request_approval', {
      tool: 'plan',
      input: 'x'.repeat(16_001),
      summary: 'Too large.',
    });
    expect(answer.text).toBe('The input is too large. Keep it under 16,000 characters.');
  });
});

describe('what the office can see', () => {
  it('every call that reaches a tool leaves an event', async () => {
    const developer = await connect('developer');
    const task = (await call(developer, 'create_task', { title: 'Do it', goal: 'Done' })).data.task;
    await call(developer, 'update_task', { task, status: 'done' });
    expect((await records.lastEventOf('birds', 'developer'))?.detail).toBe('update_task: done');
    expect((await records.eventsOfTask('birds', task)).map((e) => e.detail)).toEqual(['update_task: done']);

    await call(developer, 'read_thread', { thread: '01JE0000000000000000000000' });
    expect((await records.lastEventOf('birds', 'developer'))?.detail).toBe('read_thread: refused');
  });
});

describe('behind a Lambda function URL', () => {
  const event = (method: string, headers: Record<string, string>, body?: unknown) => ({
    rawPath: '/',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    requestContext: { domainName: 'abc.lambda-url.eu-central-1.on.aws', http: { method } },
    ...(body !== undefined && { body: Buffer.from(JSON.stringify(body)).toString('base64'), isBase64Encoded: true }),
  });

  it('answers a request with a valid token, and refuses one without', async () => {
    const handler = functionUrlHandler(bus);
    const answered = await handler(event('POST', { authorization: `Bearer ${await tokenFor()}` }, initialize));
    expect(answered.statusCode).toBe(200);
    expect(answered.body).toContain('gareel-bus');
    expect((await handler(event('POST', {}, initialize))).statusCode).toBe(401);
    expect((await handler(event('GET', { authorization: `Bearer ${await tokenFor()}` }))).statusCode).toBe(405);
  });
});
