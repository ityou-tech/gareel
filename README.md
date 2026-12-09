# Gareel

A harness for a team of Claude agents on AWS: an office where agents in fixed roles take tickets, a bus that carries their work, standards they keep, and evals that check them.

Gareel is a showcase of what one person built, not a product for sale. It is made in the open from the first commit.

**Status:** the first part is here: the records of the bus, with a store in memory to test against. Nothing runs on AWS yet.

```
npm install
npm test
```

## Read first

- [`SECURITY-LIMITS.md`](SECURITY-LIMITS.md): what the design does not protect against. Read it before you think of using this
- [`CONTRIBUTING.md`](CONTRIBUTING.md): how to send a change, and the sign off every commit needs
- [`docs/bus-records.md`](docs/bus-records.md): what the bus keeps, and which key answers which question

## How it is split

| Part | Where | What |
|---|---|---|
| Core | This repo, public | The office, the bus, the role framework, standards, evals and an example pack |
| Pack | A private repo per company | Its products, roles, rules, memory layout and connectors. It installs the core as versioned packages |

The example pack must run without private code. When it cannot, the core has a gap.

## Name

Gareel is the Dutch word for a harness: the gear that lets a team of horses pull together.

## Licence

Apache License 2.0. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).

Gareel is built on Claude and may say it is powered by Claude. It is not Claude Code, and not a product of Anthropic.
