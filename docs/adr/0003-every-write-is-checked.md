# 3. Every write is checked, stamped and versioned

**Decided:** a record reaches the table only through `BusRecords`. It checks the shape, stamps who did it, and raises the version.

Status: accepted, December 2026.

```mermaid
---
config:
  look: handDrawn
---
flowchart LR
  C[create or change] --> S{Shape right?}
  S -- no --> X[Refused]
  S -- yes --> R{Rule kept?}
  R -- no --> X
  R -- yes --> V{Version still the one that was read?}
  V -- no --> X
  V -- yes --> T[(Written, with actor and version + 1)]
```

## Why

1. **A schema per record, in code.** DynamoDB stores whatever it is given. The schemas (zod) are the only thing between a typo and bad data that every later part would have to live with
2. **An actor on every change.** The audit trail is not a separate log that can be forgotten. A record cannot be written without saying who did it
3. **A version on every record.** Two writers who read the same record cannot both win. The second is refused and must read again. An approval uses this: spending it is a change, so it can be spent once
4. **Ids that sort by time.** An id starts with the moment it was made (a ULID). "Newest first" and "today's events" are plain ranges on the sort key, with no extra index
5. **Some records are written once.** A message and an event say what happened. They are never changed afterwards

## What it costs

- A change is read, then write. Two calls where one blind write would do
- A refused write must be tried again by the caller. For an approval that is the point

## What we did not choose

| Option | Why not |
|---|---|
| Trust the callers to send the right shape | One wrong field reaches every reader |
| Last write wins | Two uses of one approval would both succeed |
| Random ids and a time index | An index more, for an order the id can carry itself |
