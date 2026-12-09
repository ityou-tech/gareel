# The records of the bus

**To try it:** run `npm install`, then `npm test`. All 22 tests pass in about a second.

**To use it:** make a `BusRecords` with a store, then call `create`, `change` and the reads at the bottom of this page.

```ts
import { BusRecords, MemoryStore } from 'gareel/bus';

const records = new BusRecords(new MemoryStore());
const owner = { kind: 'owner', id: 'you' } as const;
await records.create('task', { productId: 'birds', ownerId: 'you', title: 'Bump one package', goal: 'Stay current', status: 'todo' }, owner);
```

The rest of this page is three sketches, then the tables to look things up in.

## Why it is built this way

Three short decision records, each with its reasons and what was not chosen:

1. [A bus between the agents](adr/0001-a-bus-between-the-agents.md): why agents never talk to each other directly
2. [One DynamoDB table, with two indexes](adr/0002-one-dynamodb-table.md): why DynamoDB, and what a key and an index are
3. [Every write is checked, stamped and versioned](adr/0003-every-write-is-checked.md): why a schema, an actor and a version on every record

In one line: the **bus** is the one place all work passes, so the owner can see it and limit it. Its **records** are what it remembers.

## 1. What the bus keeps

Seven records. Everything hangs under a product.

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

Every record carries the same six things:

1. `id`: sorts by the time it was made
2. `productId`: its product, or `company` for work that spans products
3. `ownerId`: the person the office works for
4. `actor`: who made the last change, the owner, an agent or the bus
5. `createdAt` and `updatedAt`
6. `version`: goes up by one on every change

A record without a product, an owner or an actor is refused.

## 2. How an approval lives

One yes counts for one exact action, once.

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

Four rules hold it:

1. **It has a fingerprint.** The SHA-256 of the tool and the exact input. The same action always gives the same fingerprint
2. **It stays with its action.** Tool, input and fingerprint never change
3. **It only moves forward.** Nothing comes back from used, denied or expired
4. **It is spent once.** Using it changes the version it was read at, so a second user is refused

## 3. Where a record sits in the table

One table, and two indexes for the questions the main key cannot answer.

A table finds a record by its key only, like a phone book finds people by last name. An index is a second copy of the book, sorted another way, which the database keeps up to date by itself. So one write of a task makes it findable in three ways:

```mermaid
---
config:
  look: handDrawn
---
flowchart LR
  R([A task]) --> M[Main key: its product, then TASK and its id]
  R --> G1[Index 1: its product and its status]
  R --> G2[Index 2: its product and its role]
  M --> Q1[Get one task]
  G1 --> Q2[All tasks that are todo]
  G2 --> Q3[All tasks of the developer]
```

The main key of every record:

```
pk = PRODUCT#<productId>     sk = <TYPE>#<id>
```

## Look up: the rules per record

| Record | Holds | Rule |
|---|---|---|
| Product | Name, repos, rule files, accounts, monthly budget | Is its own product |
| Channel | Name, text or voice | |
| Thread | Channel, title, turn budget, turns used, status, outcome | Ends in a decision or a question to the owner |
| Message | Channel, thread, body, mentions | Written once |
| Task | Title, goal, status, role, thread, spec, branch, pull request | Always carries the goal it serves |
| Approval | Session, who asks, tool, exact input, fingerprint, summary, status, expiry, reason | A no carries a reason |
| Event | Kind (tool call, state change, cost), agent, session, task, detail, cost | Written once |

Also refused: a field the schema does not know, an id with a `#` in it, and a write by someone who read an older version.

## Look up: the index keys

The sort key of both indexes is the record's own `sk`.

| Record | Index 1, `gsi1` | Index 2, `gsi2` |
|---|---|---|
| Product | `OWNER#<owner>` | |
| Thread | `CHANNEL#<channel>` | |
| Message | `THREAD#<thread>` | |
| Task | `PRODUCT#<product>#TASKS#<status>` | `PRODUCT#<product>#ROLE#<role>` |
| Approval | `OWNER#<owner>#APPROVALS#<status>` | `PRODUCT#<product>#HASH#<hash>` |
| Event | `TASK#<task>` | `PRODUCT#<product>#AGENT#<agent>` |

A channel has no index key: the main key lists it.

## Look up: the questions of stage 1

Each one is a function of `BusRecords`.

**About the office**

| Question | Function | Key |
|---|---|---|
| One record | `get` | `pk`, `sk` |
| The products of an owner | `productsOf` | gsi1 `OWNER#` |
| The channels of a product | `channels` | `pk`, `sk` starts with `CHANNEL#` |
| The threads of a channel, newest first | `threads` | gsi1 `CHANNEL#`, backwards |
| The messages of a thread, oldest first | `messages` | gsi1 `THREAD#` |

**About the work**

| Question | Function | Key |
|---|---|---|
| The tasks of a product in one status | `tasksByStatus` | gsi1 `…#TASKS#<status>` |
| The tasks of a role | `tasksOfRole` | gsi2 `…#ROLE#<role>` |
| The owner's inbox, over all products | `pendingApprovals` | gsi1 `OWNER#…#APPROVALS#pending` |
| An unused yes for one exact action | `unusedApproval` | gsi2 `…#HASH#<hash>` |

**About what happened**

| Question | Function | Key |
|---|---|---|
| The events of a task | `eventsOfTask` | gsi1 `TASK#` |
| The events of a stretch of time, for today's cost | `eventsBetween` | `pk`, `sk` between two `EVENT#` ids |
| What an agent did last | `lastEventOf` | gsi2 `…#AGENT#`, backwards, one |

A key named by a channel, a thread or a task does not name its product. Those reads also check the product of what they find.

## Look up: the questions of stage 2

Not built yet. These keys are kept free.

| Question | Record | Key |
|---|---|---|
| The decisions of a product, newest first | Decision | `pk`, `sk` starts with `DECISION#`, backwards |
| The feedback on an agent | Feedback | gsi2 `…#AGENT#<agent>`, `sk` starts with `FEEDBACK#` |
| The experiments of a product by status | Experiment | gsi1 `PRODUCT#<product>#EXPERIMENTS#<status>` |
| The follow ups that are due | Follow up | gsi1 `FOLLOWUPS#<day>`, sorted by time |
| The schedules of an owner | Schedule | gsi1 `OWNER#<owner>#SCHEDULES` |

## Two things to know

1. A message to several agents is one record. Delivering it is a push from the bus, not a question to the table
2. When a clock steps back, a new id keeps the later time, so ids never sort before older ones. A read of a stretch of time can then be off by that step
