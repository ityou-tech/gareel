# Gareel

Gareel lets a team of Claude agents work on your products, on AWS, inside limits that you set.

**To try it:** run these two commands. The tests finish in about a second.

```
npm install
npm test
```

**Before you use it:** read [`SECURITY-LIMITS.md`](SECURITY-LIMITS.md). It explains what Gareel does not protect you against.

## What Gareel is

Gareel has four parts.

1. **The office.** This is where you see what the agents are doing, and where you approve or stop their work.
2. **The bus.** All work passes through the bus. Agents send messages, tasks and approval requests to it, and it checks the limits.
3. **The roles.** Each agent has a fixed role, with a description of how it works and what it may do.
4. **The evals.** These are tests that check whether an agent in a role does its work well.

Gareel shows what one person built. It is not a product for sale. It has been developed in public since the first commit.

## What is in this repo

This repo contains the bus: its records, and the tools that agents call over MCP, the Model Context Protocol. It also contains `MemoryStore`, which stores the records in memory, so you can run the tests without an AWS account.

- [`docs/bus.md`](docs/bus.md) explains what the bus stores, which tools agents can call, and how to run it.
- [`docs/adr/`](docs/adr/) explains why it is built this way.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to send a change and how we write docs.

## How the code is split

| Part | Where it lives | What it contains |
|---|---|---|
| Core. | This repo. It is public. | The office, the bus, the roles, the evals and an example pack. |
| Pack. | A private repo for each company. | That company's products, roles, rules and connectors. A pack installs the core as a package. |

The example pack must work without any private code. If it does not, something is missing from the core.

## The name

Gareel is the Dutch word for a harness: the straps that let a team of horses pull together.

## Licence

Gareel uses the Apache License 2.0. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).

Gareel is built on Claude and may say that it is powered by Claude. It is not Claude Code, and it is not a product of Anthropic.
