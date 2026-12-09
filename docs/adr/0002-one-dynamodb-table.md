# 2. One DynamoDB table, with two indexes

**Decided:** the bus stores all its records in one DynamoDB table. The table has a main key (`pk` and `sk`) and two indexes. The indexes answer the questions that the main key cannot.

Status: accepted, December 2026.

## What a key and an index are

A DynamoDB table finds a record by its key. Think of a phone book. It is sorted by last name, so finding everyone named Jansen is fast. Finding everyone who lives on Dorpsstraat is slow, because you have to read every page.

- The **partition key** (`pk`) decides which group a record belongs to. In our table the group is the product, for example `PRODUCT#birds`.
- The **sort key** (`sk`) decides the order inside that group. Ours is the kind of record followed by its id, for example `TASK#01JE…` or `MESSAGE#01JF…`. Every id starts with the time it was created, so records of the same kind are stored in the order they were created.
- An **index** is a second copy of the phone book that is sorted in a different way. DynamoDB keeps this copy up to date for us.

```mermaid
---
config:
  look: handDrawn
---
flowchart TD
  W[We save a task once] --> M[(Main key: product, then kind and id)]
  M -. DynamoDB copies it .-> G1[(Index 1: product and status)]
  M -. DynamoDB copies it .-> G2[(Index 2: product and role)]
  G1 --> Q1[Which tasks are still to do?]
  G2 --> Q2[Which tasks belong to the developer?]
```

This means that every question the bus asks needs a key that can answer it. We know all the questions in advance, because the bus can only ask them through a fixed list of functions. Each function is one question. You can find the full list in [`bus.md`](../bus.md).

## Why we chose DynamoDB

1. **It costs nothing when nobody is working.** There is no server that has to stay on. A team of agents does nothing for most of the day.
2. **There are no connections to manage.** Lambda functions start and stop all the time. They call DynamoDB over HTTPS, so there is no connection pool that can run out.
3. **A write can have a condition.** For example: "save this only if the version is still 3". This is a single call. We use it to make sure an approval can be used only once.
4. **Each function gets its own permissions.** With IAM we can allow one function to read the table and another function to write to it.

## Why we chose one table

1. There is only one table to deploy, back up and set permissions on.
2. All records of a product are stored together. Reading everything for one product takes a single query.
3. A new kind of record does not need a new table. It only needs a new prefix in the sort key.

## What it costs

- **We must know the questions in advance.** If a question has no key, we must add an index or read the whole table. This is why [`bus.md`](../bus.md) lists every question, and also the keys that we reserve for records we plan to add.
- **There are no joins.** We cannot combine two kinds of record in one query, as SQL can. Records that belong together must share a key.
- **We build the keys ourselves, as text.** A key is made of parts joined with `#`, for example `PRODUCT#birds` and `TASK#01JE…`. DynamoDB does not check this text. An id that contains a `#` could look like a different key, and a spelling mistake in a prefix would hide a record from the questions that look for it. We prevent both problems: the schemas refuse any id that contains a `#`, and a single file, `keys.ts`, builds every key.

## What we did not choose

| Option | Why not |
|---|---|
| Postgres on a server. | A server is always on, so we always pay for it. Lambda functions would also need a connection pool. |
| A serverless SQL database. | SQL can answer any question, including ones we did not plan for. DynamoDB can also do this, but badly: it has to read the whole table and filter the result. That becomes slower and more expensive as the table grows. We can also add an index later, or export the table and query it somewhere else. The bus asks a fixed list of questions, so we do not need SQL today. If that changes, this is the option we would move to. |
| One table for each kind of record. | Every table needs its own deploy, backup, alarms and permissions. Seven kinds of record would mean seven of each. Reading everything for one product would take seven queries. We would gain nothing, because one table already answers every question the bus asks. |
| Only files in S3. | S3 cannot save a file on a condition that depends on its content. Without that, we cannot make sure an approval is used only once. |
