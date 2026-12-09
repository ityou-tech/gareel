# 2. One DynamoDB table, with two indexes

**Decided:** the bus keeps all its records in one DynamoDB table. Two indexes answer the questions the main key cannot.

Status: accepted, December 2026.

## What a key and an index are

A DynamoDB table finds a record by its key, and by nothing else. Think of a phone book: sorted by last name, so "all people named Jansen" is fast, and "who lives on Dorpsstraat" means reading every page.

- The **partition key** (`pk`) says which drawer a record is in. Ours is the product
- The **sort key** (`sk`) is the order inside that drawer. Ours is the type and the id, and ids sort by time
- An **index** is a second copy of the phone book, sorted another way. DynamoDB keeps it up to date by itself

```mermaid
---
config:
  look: handDrawn
---
flowchart TD
  W[A task is written once] --> M[(Main: by product, then type and id)]
  M -. copied by DynamoDB .-> G1[(Index 1: by product and status)]
  M -. copied by DynamoDB .-> G2[(Index 2: by product and role)]
  G1 --> Q1[What is still to do?]
  G2 --> Q2[What is on the developer's plate?]
```

So each question the bus asks must have a key that answers it. [`bus-records.md`](../bus-records.md) lists every question with its key.

## Why DynamoDB

1. **It costs nothing when nobody works.** There is no server to keep on. A team of agents is idle most of the day
2. **No connections to manage.** Functions on Lambda start and stop all the time. DynamoDB is called over HTTPS, so there is no pool to fill up
3. **A write can carry a condition.** "Write this only if the version is still 3" is one call. That is how an approval is spent exactly once
4. **Rights per function.** IAM can let one function read and another write, down to the table

## Why one table

1. One thing to deploy, to back up and to give rights on
2. A product's records sit together, so "everything of this product" is one read
3. New kinds of record need no new table, only a new prefix in the sort key

## What it costs

- **Questions must be known up front.** A question without a key means a new index, or reading everything. That is why the page of questions exists, and why stage 2 has its keys kept free
- **No joins.** What belongs together is found by its key, or stored together
- **Keys are strings we build.** An id may hold no `#`, and a test holds that

## What we did not choose

| Option | Why not |
|---|---|
| Postgres on a server | Always on and always billed, with a connection pool to manage from Lambda |
| A serverless SQL database | Fits if the bus ever needs free questions over its data. It does not yet, and it stays the way out |
| A table per kind of record | Seven tables and seven sets of rights, for no question that one table cannot answer |
| Files in S3 only | No condition on a write, so no approval that is spent once |
