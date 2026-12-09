// The tools that an agent can call on the bus. Every tool acts for the agent and the
// product in the caller's token. No input can name another agent or another product.

import { z } from 'zod';
import type { BusRecords } from './bus-records.js';
import { PlainId, TASK_STATUSES, Ulid, type Actor, type Task, type Thread } from './records.js';
import { VersionConflict } from './store.js';
import type { TokenClaims } from './token.js';

export interface ToolSettings {
  /** How long an approval waits for the owner, in hours. */
  approvalHours: number;
  /** How many messages a new thread may hold. */
  turnBudget: number;
}

export interface ToolContext {
  claims: TokenClaims;
  records: BusRecords;
  now: () => Date;
  settings: ToolSettings;
}

export interface ToolResult {
  /** What the agent reads. */
  text: string;
  /** The same answer as data, for clients that read structured results. */
  data: Record<string, unknown>;
}

/** A refusal that the agent can act on. Its message goes back to the agent as it is. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

export interface BusTool<S extends z.ZodObject = z.ZodObject> {
  name: string;
  description: string;
  input: S;
  run(ctx: ToolContext, input: z.infer<S>): Promise<ToolResult>;
}

const define = <S extends z.ZodObject>(tool: BusTool<S>): BusTool<S> => tool;

const actorOf = (claims: TokenClaims): Actor => ({ kind: 'agent', id: claims.agent });

/** Leaves out the fields that were not given, so a record never stores an empty field. */
const given = <T extends Record<string, unknown>>(fields: T) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
const scopeOf = (claims: TokenClaims) => ({ productId: claims.product, ownerId: claims.owner });

async function findThread(ctx: ToolContext, id: string): Promise<Thread> {
  const thread = await ctx.records.get('thread', ctx.claims.product, id);
  if (!thread) throw new ToolError(`There is no thread with the id ${id}.`);
  return thread;
}

async function findTask(ctx: ToolContext, id: string): Promise<Task> {
  const task = await ctx.records.get('task', ctx.claims.product, id);
  if (!task) throw new ToolError(`There is no task with the id ${id}.`);
  return task;
}

const body = z.string().min(1).max(8000).describe('The text of the message.');
const mentions = z
  .array(PlainId)
  .max(10)
  .optional()
  .describe('The roles that must read this message, for example ["tester"].');
const threadId = Ulid.describe('The id of the thread.');
const taskId = Ulid.describe('The id of the task.');
const taskStatus = z.enum(TASK_STATUSES);
const spec = z.string().min(1).max(8000).describe('What exactly to do, and how to know that it is done.');

const startThread = define({
  name: 'start_thread',
  description: 'Start a new thread in a channel, with its first message. Returns the id of the thread.',
  input: z.strictObject({
    channel: z.string().min(1).max(100).describe('The name of the channel, for example "general".'),
    title: z.string().min(1).max(200).describe('What the thread is about, in a few words.'),
    body,
    mentions,
  }),
  async run(ctx, input) {
    const channels = await ctx.records.channels(ctx.claims.product);
    const channel = channels.find((c) => c.name === input.channel);
    if (!channel) {
      const names = channels.map((c) => `"${c.name}"`).join(', ') || 'none';
      throw new ToolError(`There is no channel named "${input.channel}". The channels are: ${names}.`);
    }
    const actor = actorOf(ctx.claims);
    const thread = await ctx.records.create(
      'thread',
      {
        ...scopeOf(ctx.claims),
        channelId: channel.id,
        title: input.title,
        turnBudget: ctx.settings.turnBudget,
        turnsUsed: 1,
        status: 'open',
      },
      actor,
    );
    const message = await ctx.records.create(
      'message',
      { ...scopeOf(ctx.claims), channelId: channel.id, threadId: thread.id, body: input.body, mentions: input.mentions ?? [] },
      actor,
    );
    return {
      text: `Started thread ${thread.id} in the channel "${channel.name}".`,
      data: { thread: thread.id, message: message.id },
    };
  },
});

const post = define({
  name: 'post',
  description:
    'Post a message in a thread. Each message uses one turn of the thread. When no turns are left, close the thread with close_thread.',
  input: z.strictObject({ thread: threadId, body, mentions }),
  async run(ctx, input) {
    const actor = actorOf(ctx.claims);
    let thread = await findThread(ctx, input.thread);
    for (let attempt = 1; ; attempt++) {
      if (thread.status !== 'open') {
        throw new ToolError(`Thread ${thread.id} is closed. Its outcome is: ${thread.outcome}`);
      }
      if (thread.turnsUsed >= thread.turnBudget) {
        throw new ToolError(
          `Thread ${thread.id} has used all its ${thread.turnBudget} turns. Close it with close_thread, with a decision or a question to the owner.`,
        );
      }
      try {
        thread = await ctx.records.change(thread, { turnsUsed: thread.turnsUsed + 1 }, actor);
        break;
      } catch (error) {
        // Counting the turn is the first write of this call, so a count that lost a race to
        // another agent can safely be counted again.
        if (!(error instanceof VersionConflict) || attempt === 3) throw error;
        thread = await findThread(ctx, input.thread);
      }
    }
    const message = await ctx.records.create(
      'message',
      { ...scopeOf(ctx.claims), channelId: thread.channelId, threadId: thread.id, body: input.body, mentions: input.mentions ?? [] },
      actor,
    );
    return {
      text: `Posted message ${message.id} in thread ${thread.id}. This was turn ${thread.turnsUsed} of ${thread.turnBudget}.`,
      data: { message: message.id, turnsUsed: thread.turnsUsed, turnBudget: thread.turnBudget },
    };
  },
});

const readThread = define({
  name: 'read_thread',
  description: 'Read a thread: its title, its status and all its messages, oldest first.',
  input: z.strictObject({ thread: threadId }),
  async run(ctx, input) {
    const thread = await findThread(ctx, input.thread);
    const messages = await ctx.records.messages(ctx.claims.product, thread.id);
    const data = {
      thread: {
        id: thread.id,
        title: thread.title,
        status: thread.status,
        outcome: thread.outcome,
        turnsUsed: thread.turnsUsed,
        turnBudget: thread.turnBudget,
      },
      messages: messages.map((m) => ({ id: m.id, from: m.actor.id, at: m.createdAt, body: m.body, mentions: m.mentions })),
    };
    return { text: JSON.stringify(data, null, 2), data };
  },
});

const closeThread = define({
  name: 'close_thread',
  description: 'Close a thread with its outcome: a decision, or a question to the owner. A closed thread takes no more messages.',
  input: z.strictObject({
    thread: threadId,
    status: z
      .enum(['decided', 'asked_owner'])
      .describe('"decided" when the thread ended in a decision, "asked_owner" when it ended in a question to the owner.'),
    outcome: z.string().min(1).max(2000).describe('The decision, or the question to the owner.'),
  }),
  async run(ctx, input) {
    const thread = await findThread(ctx, input.thread);
    if (thread.status !== 'open') throw new ToolError(`Thread ${thread.id} is already closed.`);
    await ctx.records.change(thread, { status: input.status, outcome: input.outcome }, actorOf(ctx.claims));
    return { text: `Closed thread ${thread.id} as ${input.status}.`, data: { thread: thread.id, status: input.status } };
  },
});

const createTask = define({
  name: 'create_task',
  description: 'Create a task. Every task needs the goal it serves. Returns the id of the task.',
  input: z.strictObject({
    title: z.string().min(1).max(200).describe('The task in a few words.'),
    goal: z.string().min(1).max(2000).describe('The goal this task serves, so whoever does it knows why.'),
    assignee: PlainId.optional().describe('The role that does the task, for example "developer".'),
    thread: threadId.optional().describe('The thread where the task was discussed.'),
    spec: spec.optional(),
  }),
  async run(ctx, input) {
    if (input.thread) await findThread(ctx, input.thread);
    const task = await ctx.records.create(
      'task',
      {
        ...scopeOf(ctx.claims),
        title: input.title,
        goal: input.goal,
        status: 'todo',
        ...given({ assignee: input.assignee, threadId: input.thread, spec: input.spec }),
      },
      actorOf(ctx.claims),
    );
    return { text: `Created task ${task.id}: ${task.title}.`, data: { task: task.id } };
  },
});

const updateTask = define({
  name: 'update_task',
  description: 'Change a task: its status, its assignee, its branch, its pull request or its spec. Give only the fields to change.',
  input: z.strictObject({
    task: taskId,
    status: taskStatus.optional(),
    assignee: PlainId.optional().describe('The role that does the task, for example "developer".'),
    branch: z.string().min(1).max(200).optional().describe('The branch the work is on.'),
    pullRequest: z.string().min(1).max(300).optional().describe('The link to the pull request.'),
    spec: spec.optional(),
  }),
  async run(ctx, input) {
    const { task: id, ...fields } = input;
    const change = given(fields);
    if (Object.keys(change).length === 0) throw new ToolError('Give at least one field to change.');
    const task = await findTask(ctx, id);
    try {
      await ctx.records.change(task, change, actorOf(ctx.claims));
    } catch (error) {
      if (error instanceof VersionConflict) {
        throw new ToolError(`Task ${id} changed while you were updating it. Read it again with list_tasks, then try again.`);
      }
      throw error;
    }
    const changed = Object.entries(change).map(([name, value]) => `${name} ${String(value)}`).join(', ');
    return { text: `Updated task ${id}: ${changed}.`, data: { task: id, ...change } };
  },
});

const listTasks = define({
  name: 'list_tasks',
  description:
    'List tasks. Give a status, a role or both. Give neither to list the tasks of your own role.',
  input: z.strictObject({
    status: taskStatus.optional(),
    role: PlainId.optional().describe('The role whose tasks to list, for example "tester".'),
  }),
  async run(ctx, input) {
    const { product, agent } = ctx.claims;
    const tasks = input.status
      ? (await ctx.records.tasksByStatus(product, input.status)).filter((t) => !input.role || t.assignee === input.role)
      : await ctx.records.tasksOfRole(product, input.role ?? agent);
    const data = {
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        goal: t.goal,
        status: t.status,
        assignee: t.assignee,
        branch: t.branch,
        pullRequest: t.pullRequest,
      })),
    };
    return { text: JSON.stringify(data, null, 2), data };
  },
});

const requestApproval = define({
  name: 'request_approval',
  description:
    'Ask the owner to approve one exact action, for example a plan. The approval is valid only for this exact input, and only once. Returns the id of the approval.',
  input: z.strictObject({
    tool: z.string().min(1).max(100).describe('The name of the action to approve, for example "plan" or the name of a tool.'),
    input: z.json().describe('The exact input of the action, for example the full text of the plan.'),
    summary: z.string().min(1).max(500).describe('One or two sentences for the owner: what you want to do.'),
    evidence: z.string().min(1).max(4000).optional().describe('What you found that supports it.'),
    recommendation: z.string().min(1).max(2000).optional().describe('What you advise the owner to answer, and why.'),
    task: taskId.optional(),
  }),
  async run(ctx, input) {
    if (JSON.stringify(input.input).length > 16_000) {
      throw new ToolError('The input is too large. Keep it under 16,000 characters.');
    }
    if (input.task) await findTask(ctx, input.task);
    const expiresAt = new Date(ctx.now().getTime() + ctx.settings.approvalHours * 3600_000).toISOString();
    const approval = await ctx.records.create(
      'approval',
      {
        ...scopeOf(ctx.claims),
        sessionId: ctx.claims.session,
        requestedBy: ctx.claims.agent,
        tool: input.tool,
        input: input.input,
        summary: input.summary,
        status: 'pending',
        expiresAt,
        ...given({ taskId: input.task, evidence: input.evidence, recommendation: input.recommendation }),
      },
      actorOf(ctx.claims),
    );
    return {
      text: `Asked the owner to approve: ${input.summary} The approval ${approval.id} waits until ${expiresAt}. Check it with check_approval.`,
      data: { approval: approval.id, expiresAt },
    };
  },
});

const checkApproval = define({
  name: 'check_approval',
  description: 'See whether the owner has answered an approval: pending, allowed, denied, used or expired. A denied approval comes with the reason.',
  input: z.strictObject({ approval: Ulid.describe('The id of the approval.') }),
  async run(ctx, input) {
    const approval = await ctx.records.get('approval', ctx.claims.product, input.approval);
    if (!approval) throw new ToolError(`There is no approval with the id ${input.approval}.`);
    const open = approval.status === 'pending' || approval.status === 'allowed';
    const status = open && approval.expiresAt <= ctx.now().toISOString() ? 'expired' : approval.status;
    const data = {
      approval: approval.id,
      status,
      reason: approval.reason,
      decidedAt: approval.decidedAt,
      expiresAt: approval.expiresAt,
    };
    const reason = approval.reason ? ` The reason: ${approval.reason}` : '';
    return { text: `Approval ${approval.id} is ${status}.${reason}`, data };
  },
});

/** Every tool of the bus, in the order an agent sees them. */
export const BUS_TOOLS: readonly BusTool<any>[] = [
  startThread,
  post,
  readThread,
  closeThread,
  createTask,
  updateTask,
  listTasks,
  requestApproval,
  checkApproval,
];
