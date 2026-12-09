# Security limits

This page lists what Gareel does not protect you against. Read it before you use Gareel or anything built with it.

Gareel limits what an agent can reach, and it keeps a record of what the agent did. That does not make it safe to trust an agent with everything. The limits below are known, and they stay true until this page says something else.

## An agent can still be misled by text it reads

An agent reads text that it did not write: issues, pull requests, web pages, emails and files. Any of that text can contain instructions. This is called prompt injection. Gareel limits what an agent can reach, so a misled agent can do less damage. Gareel cannot stop an agent from being misled.

## The checker can be wrong

A second model checks some actions before they happen. It can miss the same thing the agent missed, or allow something that it should not allow. A check makes a mistake less likely. It does not prove that an action is safe.

## An agent with a token can send data to any host it can reach

If an agent holds a token, it can send data to every address that its network allows. Keep the list of allowed hosts short. Give tokens a short lifetime and as few permissions as possible.

## The platform keeps the history of every session

Agents run on a managed platform, and that platform stores the history of each session. Do not put anything in a session that you would not want to be stored there.

## Whoever can merge can deploy

In a repo where a merge to main starts a deploy, anyone who can merge can also deploy. Make sure the agents' identity on GitHub cannot merge or approve. If an agent acts under your own name, GitHub cannot tell the two of you apart, and only your instructions stop it from merging.

## A budget stops spending late, not early

Budgets and turn limits end a loop, and they warn you before the money runs out. They are checked after money is spent, not before each call. A single expensive call can go over the limit.

## A bus token works until it expires

Every call to the bus carries a token that names the agent and its product. The bus cannot take a token back before it expires. If someone copies a token, they can act as that agent, in that product, until then. Keep token lifetimes short.

## How to report a problem

Open an issue without any details and ask for a private channel. Do not describe in public how to break Gareel.
