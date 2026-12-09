# The bus

**To try it:** run `npm install`, then `npm test`.

**To use it:** make a `BusRecords` with a store, then call `create`, `change` and the reads in the table below.

```ts
import { BusRecords, MemoryStore } from 'gareel/bus';

const records = new BusRecords(new MemoryStore());
const owner = { kind: 'owner', id: 'you' } as const;
await records.create('task', { productId: 'birds', ownerId: 'you', title: 'Bump one package', goal: 'Stay current', status: 'todo' }, owner);
```

**Why it is built this way:** three short decision records.

1. [A bus between the agents](adr/0001-a-bus-between-the-agents.md)
2. [One DynamoDB table, with two indexes](adr/0002-one-dynamodb-table.md)
3. [Every write is checked, stamped and versioned](adr/0003-every-write-is-checked.md)

## What the bus keeps

Seven records, all under a product. Their fields and rules are in [`src/bus/records.ts`](../src/bus/records.ts).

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
  K -. talked about in .-> T
```

## How an approval lives

One yes counts for one exact action, once. Nothing comes back from used, denied or expired.

```mermaid
---
config:
  look: handDrawn
---
stateDiagram-v2
  [*] --> pending: an agent asks
  pending --> allowed: the owner says yes
  pending --> denied: the owner says no, with a reason
  pending --> expired: nobody answered in time
  allowed --> used: the bus runs the action
  allowed --> expired: not used in time
  used --> [*]
  denied --> [*]
  expired --> [*]
```

## Look up: the questions the bus asks

Each one is a function of `BusRecords`. The keys themselves are in [`src/bus/keys.ts`](../src/bus/keys.ts).

| Question | Function | Answered by |
|---|---|---|
| One record | `get` | Main key |
| The products of an owner | `productsOf` | Index 1, by owner |
| The channels of a product | `channels` | Main key |
| The threads of a channel, newest first | `threads` | Index 1, by channel |
| The messages of a thread, oldest first | `messages` | Index 1, by thread |
| The tasks of a product in one status | `tasksByStatus` | Index 1, by product and status |
| The tasks of a role | `tasksOfRole` | Index 2, by product and role |
| The owner's inbox, over all products | `pendingApprovals` | Index 1, by owner and status |
| An unused yes for one exact action | `unusedApproval` | Index 2, by product and fingerprint |
| The events of a task | `eventsOfTask` | Index 1, by task |
| The events of a stretch of time, for today's cost | `eventsBetween` | Main key, between two ids |
| What an agent did last | `lastEventOf` | Index 2, by product and agent |

## Look up: keys kept free for stage 2

Not built yet, and in no code. A change to the keys must leave room for these.

| Question | Record | Key |
|---|---|---|
| The decisions of a product, newest first | Decision | `pk`, `sk` starts with `DECISION#`, backwards |
| The feedback on an agent | Feedback | gsi2 `PRODUCT#<product>#AGENT#<agent>`, `sk` starts with `FEEDBACK#` |
| The experiments of a product by status | Experiment | gsi1 `PRODUCT#<product>#EXPERIMENTS#<status>` |
| The follow ups that are due | Follow up | gsi1 `FOLLOWUPS#<day>`, sorted by time |
| The schedules of an owner | Schedule | gsi1 `OWNER#<owner>#SCHEDULES` |
