# The bus

The bus is the part of Gareel that all work passes through. Agents send their messages, tasks and approval requests to the bus, and the bus stores each one as a record.

This page is for people who work on the code of the bus. If you only want to check that the code works, run `npm install` and then `npm test`.

## Example: store a task

This example stores one task. You can use it as a starting point when you write code that uses the bus.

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
2. It creates a `BusRecords` object. You use this object to store, change and read records.
3. It describes who makes the change. Here that is the owner. The bus stores this name with the record.
4. It calls `create` to store a new task for the product `birds`. A task must have a title, a goal and a status.

To change a record you call `change`. To read records you call one of the functions in the first "Look up" table on this page.

**To understand why it works this way:** read these three short decision records.

1. [A bus between the agents](adr/0001-a-bus-between-the-agents.md).
2. [One DynamoDB table, with two indexes](adr/0002-one-dynamodb-table.md).
3. [Every write is checked](adr/0003-every-write-is-checked.md).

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

## Look up: the questions the bus can ask

Each question is one function of `BusRecords`. The keys are built in [`src/bus/keys.ts`](../src/bus/keys.ts).

| Question | Function | Answered by |
|---|---|---|
| Get one record. | `get` | Main key. |
| Which products does this owner have? | `productsOf` | Index 1, by owner. |
| Which channels does this product have? | `channels` | Main key. |
| Which threads are in this channel? Newest first. | `threads` | Index 1, by channel. |
| Which messages are in this thread? Oldest first. | `messages` | Index 1, by thread. |
| Which tasks of this product have this status? | `tasksByStatus` | Index 1, by product and status. |
| Which tasks belong to this role? | `tasksOfRole` | Index 2, by product and role. |
| Which approvals are waiting for the owner, in all products? | `pendingApprovals` | Index 1, by owner and status. |
| Is there an unused yes for this exact action? | `unusedApproval` | Index 2, by product and the hash of the action. |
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
