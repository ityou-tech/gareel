# The records of the bus

The bus keeps everything the team does: products, channels, threads, messages, tasks, approvals and events. This page says what each record holds, and which key of the table answers which question.

The code is in `src/bus/`. The schemas are in `records.ts`, the keys in `keys.ts`, and every question below is one function of `BusRecords` in `bus-records.ts`.

## What every record carries

| Field | What |
|---|---|
| `id` | A ULID, so ids sort by the time they were made. A product's id is its short name |
| `productId` | The product it belongs to, or `company` for work that spans products |
| `ownerId` | The person the office works for |
| `actor` | Who made the last change: the owner, an agent or the bus |
| `createdAt`, `updatedAt` | When |
| `version` | Goes up by one on every change. A writer who read an older version is refused |

A record without a product, an owner or an actor is refused. So is a field the schema does not know, and an id with a `#` in it.

## The records

| Record | Holds | Rules |
|---|---|---|
| Product | Name, repos, rule files, accounts, monthly budget | Is its own product |
| Channel | Name, text or voice | |
| Thread | Channel, title, turn budget, turns used, status, outcome | Ends in a decision or a question to the owner |
| Message | Channel, thread, body, mentions | Written once |
| Task | Title, goal, status, role, thread, spec, branch, pull request | Always carries the goal it serves |
| Approval | Session, who asks, tool, exact input, its hash, summary, status, expiry, reason | See below |
| Event | Kind (tool call, state change, cost), agent, session, task, detail, cost | Written once |

### An approval

- Its hash is the SHA-256 of the tool and the input, with keys in a fixed order. The same action always gives the same hash
- It stays with its action: tool, input and hash never change
- It only moves forward: pending to allowed, denied or expired; allowed to used or expired
- A no carries a reason
- Using it is a change of the version it was read at, so two users cannot both spend it

## One table

Partition key `pk`, sort key `sk`, and two indexes, `gsi1` and `gsi2`. Every record sits at:

```
pk = PRODUCT#<productId>     sk = <TYPE>#<id>
```

| Record | gsi1 | gsi2 |
|---|---|---|
| Product | `OWNER#<owner>` | |
| Channel | | |
| Thread | `CHANNEL#<channel>` | |
| Message | `THREAD#<thread>` | |
| Task | `PRODUCT#<product>#TASKS#<status>` | `PRODUCT#<product>#ROLE#<role>` |
| Approval | `OWNER#<owner>#APPROVALS#<status>` | `PRODUCT#<product>#HASH#<hash>` |
| Event | `TASK#<task>` | `PRODUCT#<product>#AGENT#<agent>` |

The sort key of both indexes is the record's own `sk`.

## The questions, stage 1

| Question | Function | Key |
|---|---|---|
| One record | `get` | `pk`, `sk` |
| The products of an owner | `productsOf` | gsi1 `OWNER#` |
| The channels of a product | `channels` | `pk`, `sk` starts with `CHANNEL#` |
| The threads of a channel, newest first | `threads` | gsi1 `CHANNEL#`, backwards |
| The messages of a thread, oldest first | `messages` | gsi1 `THREAD#` |
| The tasks of a product in one status | `tasksByStatus` | gsi1 `…#TASKS#<status>` |
| The tasks of a role | `tasksOfRole` | gsi2 `…#ROLE#<role>` |
| The owner's inbox, over all products | `pendingApprovals` | gsi1 `OWNER#…#APPROVALS#pending` |
| An unused yes for one exact action | `unusedApproval` | gsi2 `…#HASH#<hash>` |
| The events of a task | `eventsOfTask` | gsi1 `TASK#` |
| The events of a stretch of time, for today's cost | `eventsBetween` | `pk`, `sk` between two `EVENT#` ids |
| What an agent did last | `lastEventOf` | gsi2 `…#AGENT#`, backwards, one |

A partition named by a channel, a thread or a task does not name its product, so those reads also check the product of what they find.

## The questions, stage 2

Not built yet. Each new record sits under its product like the rest, and these keys are kept free for it.

| Question | Record | Key |
|---|---|---|
| The decisions of a product, newest first | Decision | `pk`, `sk` starts with `DECISION#`, backwards |
| The feedback on an agent | Feedback | gsi2 `PRODUCT#<product>#AGENT#<agent>`, `sk` starts with `FEEDBACK#` |
| The experiments of a product by status | Experiment | gsi1 `PRODUCT#<product>#EXPERIMENTS#<status>` |
| The follow ups that are due | Follow up | gsi1 `FOLLOWUPS#<day>`, sorted by time |
| The schedules of an owner | Schedule | gsi1 `OWNER#<owner>#SCHEDULES` |
| The cost of an agent this month | Event | gsi2 `…#AGENT#`, `sk` between two `EVENT#` ids |

## Two things to know

- A message to several agents is one record. Delivering it is a push from the bus, not a question to the table
- When a clock steps back, a new id keeps the later time, so ids never sort before older ones. A read of a stretch of time can then be off by that step
