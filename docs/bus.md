# The bus

**To try it:** run `npm install` and then `npm test`.

**To use it:** create a `BusRecords` object with a store. Then call `create`, `change`, or one of the read functions in the table below.

```ts
import { BusRecords, MemoryStore } from 'gareel/bus';

const records = new BusRecords(new MemoryStore());
const owner = { kind: 'owner', id: 'you' } as const;
await records.create('task', { productId: 'birds', ownerId: 'you', title: 'Bump one package', goal: 'Stay current', status: 'todo' }, owner);
```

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
