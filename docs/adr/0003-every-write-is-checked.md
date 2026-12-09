# 3. Every write is checked

**Decided:** code can save a record only through `BusRecords`. Before it saves, `BusRecords` checks the shape of the record, adds the name of who made the change, and raises the version number.

Status: accepted, December 2026.

```mermaid
---
config:
  look: handDrawn
---
flowchart LR
  C[create or change] --> S{Is the shape correct?}
  S -- no --> X[Refused]
  S -- yes --> R{Does it follow the rules?}
  R -- no --> X
  R -- yes --> V{Is the version still the one we read?}
  V -- no --> X
  V -- yes --> T[(Saved, with the actor and the next version)]
```

## Why we chose this

1. **Every record has a schema in code.** DynamoDB saves anything you give it. The schemas, written with zod, are the only protection against bad data. Without them, one mistake would affect every part that reads the record later.
2. **Every change names its actor.** The actor is the owner, an agent or the bus. We do not keep a separate audit log that someone could forget to write. A record simply cannot be saved without an actor.
3. **Every record has a version number.** If two writers read the same record and both change it, only the first change is saved. The second writer is refused and has to read the record again. Approvals depend on this: using an approval is a change, so it can happen only once.
4. **Ids sort by time.** Every id starts with the time it was created. This format is called a ULID. Because of it, "newest first" and "all events from today" are simple range queries on the sort key, and we do not need an extra index.
5. **Messages and events never change.** They record what happened. After they are saved, nobody can edit them.

## What it costs

- A change takes two calls: one to read the record and one to save it.
- When a save is refused, the caller has to read the record and try again. For an approval this is exactly what we want: the second attempt to use it must fail.

## What we did not choose

| Option | Why not |
|---|---|
| Trust the callers to send correct data. | A record with a wrong or missing field would be saved as it is. Every part that reads it later would have to deal with it. |
| Let the last write win. | Two callers could both use the same approval. |
| Random ids with a separate index on time. | We would need one more index for an order that the id can already give us. |
