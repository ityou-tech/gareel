# 1. A bus between the agents

**Decided:** agents never talk to each other. Every message, task and request for approval goes through one place we own: the bus.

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

## Why

1. **The owner can see everything.** What passes the bus is stored. So the office can show who does what, and nothing happens in a side channel
2. **Limits live in code.** A turn budget, a spending cap or an approval is checked by the bus. A limit that asks an agent to behave is no limit
3. **The bus knows who calls.** Each agent has a signed token. The bus reads the agent from the token, never from what the agent says
4. **Agents stay simple.** An agent needs one tool, the bus. It does not need to know who else exists or how to reach them
5. **The runtime does not connect agents.** Sessions of a managed agent runtime cannot reach each other. Something has to sit between them

## What it costs

- Every exchange takes one extra hop. In a first test that hop was small next to the model's own turn
- The bus is the one part that must not fail, so it stays small and well tested

## What we did not choose

| Option | Why not |
|---|---|
| Agents call each other directly | Nobody sees it, and no place to hold a limit |
| One coordinator agent that hands out work | The coordinator is an agent too: its limits would be prompts again |
| A chat tool such as Slack as the bus | The record and the limits would live in someone else's product |
