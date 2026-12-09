# 5. A signed token says who is calling

**Decided:** every call to the bus carries a bus token. The token names the agent, the one product it may act in, the owner, the session, and when it expires. The bus reads the agent and the product from the token only, never from the call.

Status: accepted, December 2026.

```mermaid
---
config:
  look: handDrawn
---
flowchart LR
  B1[Bus makes a token] --> V[(Vault of the runtime)]
  V -->|added to every call| A[Agent's call]
  A --> B2{Bus checks the MAC and the time}
  B2 -- wrong or expired --> X[Refused with 401]
  B2 -- right --> T[The tool runs for that agent and product]
```

## What a token looks like

A token has two parts, joined by a dot. The first part is the claims, written as JSON: for example `{"agent":"developer","product":"birds",…}`. The second part is a MAC of the claims.

A MAC, a message authentication code, is a short code that a secret key calculates from a message. Only someone with the key can make the right code. If anyone changes the claims, the code no longer matches, and the bus refuses the token.

## Why we chose this

1. **The bus knows who is calling without asking the agent.** An agent cannot pretend to be another agent, and it cannot reach another product. Neither can text that the agent read and followed.
2. **No secret is stored.** On AWS, the key is an HMAC key in KMS, and it never leaves KMS. The bus asks KMS to make and check each MAC. In tests, the key lives in memory.
3. **A token expires.** A copied token stops working after a short time.
4. **The model never sees the token.** In Claude Managed Agents, the token sits in a vault. The runtime adds it to each call to the bus, outside the model's view.

## What it costs

- **The bus cannot take a token back before it expires.** If someone copies a token, they can act as that agent, in that product, until the token expires. We keep the lifetime short.
- **A long session needs a new token.** When a session runs longer than its token lives, the bus must give it a new one.
- **Every check needs the key.** On AWS, that is one call to KMS for every request to the bus.

## What we did not choose

| Option | Why not |
|---|---|
| One fixed secret for all agents. | Anyone who reads it can act as any agent, in any product, and it never expires. |
| The agent says who it is in each call. | An agent, or text it read, could claim to be another agent. |
| A JSON Web Token (JWT). | A JWT is a standard format for the same idea. It adds a header and fields that the bus does not need, and a library to read them. The bus is the only one that makes and reads its tokens, so a smaller format is enough. |
