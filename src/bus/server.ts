// The bus as a web service. It checks the caller's token, then answers MCP requests
// with the tools in tools.ts. It keeps nothing between requests.

import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { Refused, type BusRecords } from './bus-records.js';
import { Ulid } from './records.js';
import { VersionConflict } from './store.js';
import { readToken, type TokenClaims, type TokenKey } from './token.js';
import { BUS_TOOLS, ToolError, type BusTool, type ToolContext, type ToolSettings } from './tools.js';

export interface BusServerOptions {
  records: BusRecords;
  /** The key that checks bus tokens. */
  tokenKey: TokenKey;
  now?: () => Date;
  /** How long an approval waits for the owner, in hours. Default: 24. */
  approvalHours?: number;
  /** How many messages a new thread may hold. Default: 20. */
  turnBudget?: number;
}

/** Takes one web request and returns its response. */
export interface BusServer {
  fetch(request: Request): Promise<Response>;
}

const INSTRUCTIONS =
  'This is the bus of a Gareel office. Every message, task and approval goes through it. ' +
  'You act for the role and the product in your bus token.';

export function createBusServer(options: BusServerOptions): BusServer {
  const now = options.now ?? (() => new Date());
  const settings: ToolSettings = { approvalHours: options.approvalHours ?? 24, turnBudget: options.turnBudget ?? 20 };
  const mcp = createMcpHandler(
    ({ authInfo }) => {
      const claims = authInfo?.extra?.claims as TokenClaims | undefined;
      if (!claims) throw new Error('The bus only serves requests whose token it has checked.');
      return toolServer({ claims, records: options.records, now, settings });
    },
    // Each answer comes back in one piece, and no stream stays open between requests: on
    // Lambda an open stream would hold a function until it times out.
    { responseMode: 'json', maxSubscriptions: 0 },
  );
  return {
    async fetch(request) {
      const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
      const claims = token ? await readToken(options.tokenKey, token, now()) : undefined;
      if (!token || !claims) return unauthorized();
      return mcp.fetch(request, {
        authInfo: { token, clientId: claims.agent, scopes: [], expiresAt: claims.exp, extra: { claims } },
      });
    },
  };
}

function unauthorized(): Response {
  return new Response(JSON.stringify({ error: 'The bus token is missing, invalid or expired.' }), {
    status: 401,
    headers: { 'content-type': 'application/json', 'www-authenticate': 'Bearer realm="gareel-bus", error="invalid_token"' },
  });
}

function toolServer(ctx: ToolContext): McpServer {
  const server = new McpServer({ name: 'gareel-bus', version: '0.1.0' }, { instructions: INSTRUCTIONS });
  for (const tool of BUS_TOOLS) {
    server.registerTool(tool.name, { description: tool.description, inputSchema: tool.input }, (input: unknown) =>
      runTool(ctx, tool, input),
    );
  }
  return server;
}

async function runTool(ctx: ToolContext, tool: BusTool<any>, input: unknown) {
  let outcome = 'done';
  try {
    const result = await tool.run(ctx, input);
    return { content: [{ type: 'text' as const, text: result.text }], structuredContent: result.data };
  } catch (error) {
    const known = error instanceof ToolError || error instanceof Refused;
    outcome = known || error instanceof VersionConflict || error instanceof z.ZodError ? 'refused' : 'failed';
    return { content: [{ type: 'text' as const, text: messageFor(error) }], isError: true };
  } finally {
    await recordCall(ctx, tool.name, input, outcome);
  }
}

function messageFor(error: unknown): string {
  if (error instanceof ToolError || error instanceof Refused) return error.message;
  if (error instanceof VersionConflict) return 'The record changed while you were changing it. Read it again, then try again.';
  if (error instanceof z.ZodError) return `The bus refused the record. ${z.prettifyError(error)}`;
  console.error('A bus tool failed', error);
  return 'The bus could not finish this call because of an error on its side. Tell the owner if it happens again.';
}

/** Every call that reaches a tool leaves an event, so the office can show what each agent did last. */
async function recordCall(ctx: ToolContext, tool: string, input: unknown, outcome: string): Promise<void> {
  const task = Ulid.safeParse((input as { task?: unknown } | undefined)?.task);
  try {
    await ctx.records.create(
      'event',
      {
        productId: ctx.claims.product,
        ownerId: ctx.claims.owner,
        kind: 'tool_call',
        agentId: ctx.claims.agent,
        sessionId: ctx.claims.session,
        detail: `${tool}: ${outcome}`,
        ...(task.success && { taskId: task.data }),
      },
      { kind: 'agent', id: ctx.claims.agent },
    );
  } catch (error) {
    console.error('The bus could not record a tool call', error);
  }
}
