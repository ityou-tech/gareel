# 4. Agents call the bus over MCP, with the official SDK

**Decided:** the bus is an MCP server. We build it with the official TypeScript SDK for MCP servers, `@modelcontextprotocol/server`. Every request stands on its own: the bus keeps no session between requests.

Status: accepted, December 2026.

```mermaid
---
config:
  look: handDrawn
---
flowchart LR
  A[Agent] -->|MCP over HTTPS| U[Lambda function URL]
  U --> H[The SDK's handler]
  H --> T[The tools of the bus]
  T --> D[(Table)]
```

## What MCP is

MCP, the Model Context Protocol, is the standard way for an AI agent to call tools on a server. The agent asks the server which tools it has, and then calls them with JSON. Each tool describes its input, so the agent knows what to send.

MCP has dated versions. The version of 28 July 2026 (`2026-07-28`) changed how a request starts. In older versions, a client first opened a connection with a handshake. In this version, every request carries its own protocol version, and no handshake is needed.

## Why we chose this

1. **Agents already speak MCP.** Claude Managed Agents connects to remote MCP servers. For an agent, the bus is one more server with tools.
2. **The official SDK follows the protocol for us.** Version 2 of the SDK supports the `2026-07-28` version. The same handler also answers clients of the older versions. We do not have to follow each change to the protocol ourselves.
3. **Every request stands on its own.** The handler needs no session and keeps nothing between requests. That fits Lambda, which can start a fresh copy of the function for any request.
4. **It speaks web requests.** The handler takes a standard web `Request` and returns a `Response`. A Lambda function URL event becomes a web request in a few lines, in `function-url.ts`.

## What it costs

- **A dependency we do not control.** The SDK brings two packages with it: `@modelcontextprotocol/core` and `@opentelemetry/api`. Version 2.0.0 came out on 27 July 2026, so it is young. We pin the version, and the tests call the bus with the official MCP client in both the older and the newest protocol version.
- **Older clients get a short event stream.** A client of an older version gets its answer in the format for server-sent events, a simple streaming format, not as plain JSON. MCP clients read both.
- **No messages while a tool runs.** The bus answers each call in one piece. It cannot send progress messages, and it refuses to keep a stream open, because on Lambda an open stream holds the function until it times out.

## What we did not choose

| Option | Why not |
|---|---|
| Write the protocol by hand. | A small handler can answer the few methods a tool server needs. But every change to the protocol would then be ours to follow, and the `2026-07-28` version changed how every request starts. |
| Version 1 of the SDK, `@modelcontextprotocol/sdk`. | It supports protocol versions up to `2025-11-25`, not the newest one. It also brings a web framework, Express, that the bus does not use. |
| A session for each agent on the server. | Lambda keeps no memory between requests, so a session would need its own storage. The bus does not need one: the token says who is calling. |
