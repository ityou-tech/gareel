# The bus

The bus is the part of Gareel that all work passes through. Agents call it to post messages, create tasks and ask the owner for approval, and the bus stores each of these as a record.

This page is for people who work on the code of the bus. If you only want to check that the code works, run `npm install` and then `npm test`.

## Example: run the bus for an agent

This example starts the bus and makes a token for one agent. You can use it as a starting point for a test or a local run.

```ts
import { BusRecords, MemoryStore, MemoryTokenKey, createBusServer, mintToken } from 'gareel/bus';

const records = new BusRecords(new MemoryStore());
const tokenKey = new MemoryTokenKey();
const bus = createBusServer({ records, tokenKey });

const token = await mintToken(tokenKey, {
  agent: 'developer',
  product: 'birds',
  owner: 'you',
  session: 'session-1',
  exp: Math.floor(Date.now() / 1000) + 3600,
});
```

The example does four things.

1. It creates a `BusRecords` object with a `MemoryStore`. The bus saves and reads its records there.
2. It creates a `MemoryTokenKey`. This key makes and checks bus tokens. It lives in memory, so it is only for tests and local runs.
3. It creates the bus. `bus.fetch` takes a web request and returns a web response.
4. It makes a token for the developer agent of the product `birds`. The token is valid for one hour.

An agent sends every request with the header `Authorization: Bearer <token>`. To run the bus behind a Lambda function URL, use `functionUrlHandler(bus)` as the function's handler.

## Example: save a task without an agent

This example saves one task directly, for example to set up a test.

```ts
import { BusRecords, MemoryStore } from 'gareel/bus';

const store = new MemoryStore();
const records = new BusRecords(store);
const owner = { kind: 'owner', id: 'you' } as const;

await records.create(
  'task',
  {
    productId: 'birds',
    ownerId: 'you',
    title: 'Update one package',
    goal: 'Keep the packages up to date',
    status: 'todo',
  },
  owner,
);
```

The example does four things.

1. It creates a `MemoryStore`. A `MemoryStore` stores records in the memory of your computer, so you do not need a database to try the code.
2. It creates a `BusRecords` object. You use this object to save, change and read records.
3. It describes who makes the change. Here that is the owner. The bus stores this name with the record.
4. It calls `create` to save a new task for the product `birds`. A task must have a title, a goal and a status.

To change a record you call `change`. To read records you call one of the functions in "Look up: the questions the bus can ask".

**To understand why it works this way:** read these short decision records.

1. [A bus between the agents](adr/0001-a-bus-between-the-agents.md).
2. [One DynamoDB table, with two indexes](adr/0002-one-dynamodb-table.md).
3. [Every write is checked](adr/0003-every-write-is-checked.md).
4. [Agents call the bus over MCP, with the official SDK](adr/0004-agents-call-the-bus-over-mcp.md).
5. [A signed token says who is calling](adr/0005-a-signed-token-says-who-is-calling.md).

## How an agent calls the bus

Agents call the bus over MCP, the Model Context Protocol. MCP is the standard way for a Claude agent to call tools on a server.

```mermaid
---
config:
  look: handDrawn
---
sequenceDiagram
  participant A as Agent
  participant B as Bus
  participant T as Table
  A->>B: a tool call, with its bus token
  B->>B: check the token
  B->>T: save the record, with the agent as its actor
  B->>T: save an event about the call
  B-->>A: the answer
```

Every call carries a bus token. The token names the agent and the one product it may act in. The bus reads both from the token, never from the call, so an agent cannot act as another agent or in another product.

Every call that reaches a tool leaves an event. The office uses these events to show what each agent did last.

By default, a thread holds at most 20 messages, and an approval waits at most 24 hours for the owner. You can change both with the options `turnBudget` and `approvalHours` of `createBusServer`.

## What the bus stores

The bus stores seven kinds of record. Every record belongs to a product. You can find the fields and rules of each record in [`src/bus/records.ts`](../src/bus/records.ts).

```mermaid
---
config:
  look: handDrawn
---
flowchart TD
  P([Product]) --> C[Channel]
  C --> T[Thread]
  T --> M[Message]
  P --> K[Task]
  K --> A[Approval]
  K --> E[Event]
  K -. is discussed in .-> T
```

## How an approval works

When the owner says yes, that yes is valid for one exact action, and only once. An approval that is used, denied or expired can never become valid again.

```mermaid
---
config:
  look: handDrawn
---
stateDiagram-v2
  [*] --> pending: an agent asks
  pending --> allowed: the owner says yes
  pending --> denied: the owner says no and gives a reason
  pending --> expired: nobody answered in time
  allowed --> used: the bus runs the action
  allowed --> expired: nobody used it in time
  used --> [*]
  denied --> [*]
  expired --> [*]
```

## Look up: the tools of the bus

These are the tools an agent sees. Their inputs are in [`src/bus/tools.ts`](../src/bus/tools.ts).

**Threads**

| Tool | What it does |
|---|---|
| `start_thread` | Starts a thread in a channel, with its first message. |
| `post` | Posts a message in a thread. Each message uses one turn of the thread. |
| `read_thread` | Reads a thread and all its messages, oldest first. |
| `close_thread` | Closes a thread with its outcome: a decision, or a question to the owner. |

**Tasks**

| Tool | What it does |
|---|---|
| `create_task` | Creates a task. Every task needs the goal it serves. |
| `update_task` | Changes the status, the assignee, the branch, the pull request or the spec of a task. |
| `list_tasks` | Lists tasks by status or by role. Without either, it lists the tasks of the caller's own role. |

**Approvals**

| Tool | What it does |
|---|---|
| `request_approval` | Asks the owner to approve one exact action, for example a plan. |
| `check_approval` | Shows whether the owner has answered, and the reason when the answer is no. |

## Look up: the questions the bus can ask

Each question is one function of `BusRecords`. The keys are built in [`src/bus/keys.ts`](../src/bus/keys.ts).

**About the office**

| Question | Function | Answered by |
|---|---|---|
| Get one record. | `get` | Main key. |
| Which products does this owner have? | `productsOf` | Index 1, by owner. |
| Which channels does this product have? | `channels` | Main key. |
| Which threads are in this channel? Newest first. | `threads` | Index 1, by channel. |
| Which messages are in this thread? Oldest first. | `messages` | Index 1, by thread. |

**About the work**

| Question | Function | Answered by |
|---|---|---|
| Which tasks of this product have this status? | `tasksByStatus` | Index 1, by product and status. |
| Which tasks belong to this role? | `tasksOfRole` | Index 2, by product and role. |
| Which approvals are waiting for the owner, in all products? | `pendingApprovals` | Index 1, by owner and status. |
| Is there an unused yes for this exact action? | `unusedApproval` | Index 2, by product and the hash of the action. |

**About what happened**

| Question | Function | Answered by |
|---|---|---|
| Which events belong to this task? | `eventsOfTask` | Index 1, by task. |
| Which events happened between two moments? | `eventsBetween` | Main key, between two ids. |
| What was the last thing this agent did? | `lastEventOf` | Index 2, by product and agent. |

## Look up: keys we reserve for records we plan to add

No code uses these records. If you change the keys, leave room for them.

| Question | Record | Key |
|---|---|---|
| Which decisions were made for this product? Newest first. | Decision | `pk`, where `sk` starts with `DECISION#`, in reverse order. |
| What feedback did this agent get? | Feedback | gsi2 `PRODUCT#<product>#AGENT#<agent>`, where `sk` starts with `FEEDBACK#`. |
| Which experiments of this product have this status? | Experiment | gsi1 `PRODUCT#<product>#EXPERIMENTS#<status>`. |
| Which follow ups are due? | Follow up | gsi1 `FOLLOWUPS#<day>`, sorted by time. |
| Which schedules does this owner have? | Schedule | gsi1 `OWNER#<owner>#SCHEDULES`. |
