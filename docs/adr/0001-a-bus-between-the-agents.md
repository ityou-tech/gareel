# 1. A bus between the agents

**Decided:** agents never talk to each other directly. Every message, task and approval request goes through one service that we own. We call it the bus.

Status: accepted, December 2026.

```mermaid
---
config:
  look: handDrawn
---
flowchart LR
  A1[Agent] -->|tool call| B((Bus))
  A2[Agent] -->|tool call| B
  B -->|pushes a message| A1
  B -->|pushes a message| A2
  B --> T[(Table)]
  O([Owner]) <-->|sees, approves, stops| B
```

## Why we chose this

1. **The owner can see everything.** The bus stores every message that passes through it. The office can show who is doing what, and no work happens out of sight.
2. **The limits are code, not instructions.** The bus checks every turn budget, spending cap and approval. If a limit only works when an agent chooses to follow it, it is not a real limit.
3. **The bus knows who is calling.** Each agent gets a signed token. The bus reads the agent's name from that token, so an agent cannot pretend to be another one.
4. **Agents stay simple.** An agent needs only one tool: the bus. It does not need to know which other agents exist or how to reach them.
5. **Agents cannot reach each other anyway.** Each agent runs in its own session, and sessions have no connection to each other. Something has to sit in the middle.

## What it costs

- Every message takes one extra step: a call to the bus and a write to its table. This is much faster than the time the model needs to think.
- If the bus fails, all work stops. For that reason we keep it small and test it well.

## What we did not choose

| Option | Why not |
|---|---|
| Agents call each other directly. | Nobody can see what they say, and there is no place to check a limit. |
| One coordinator agent hands out the work. | The coordinator is also an agent. Its limits would be instructions that it can ignore, not code that says no. |
| A chat tool such as Slack is the bus. | The history and the limits would live in another company's product. |
