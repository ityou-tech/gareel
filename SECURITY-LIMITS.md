# Security limits

What Gareel does not protect against. Read this before you use it, or anything built from it.

The design limits what an agent can reach and keeps a record of what it did. It does not make an agent safe to trust with everything. These limits are known and stay true until this page says otherwise.

## Prompt injection is contained, not excluded

An agent reads text it did not write: issues, pull requests, web pages, mail, files. Any of that text can carry instructions. Gareel limits what an agent can reach, so a hijacked agent can do less. It cannot stop an agent from being misled.

## The checker can be wrong

A second agent checks the work of the first. It is a model too, and it can miss what the first one missed, or approve something it should not. A check lowers the odds of a mistake. It is not a proof.

## A sandbox with a token can push to any host it may reach

An agent that holds a token can send data to any address its network allows. Keep the list of allowed hosts short, and keep tokens short lived and narrow.

## The managed runtime keeps session history

Sessions run on a managed platform that stores their history. Do not put in a session what you would not want stored there.

## A merge can be a deploy

Where a merge to main deploys, whoever can merge can deploy. On GitHub an agent may act under the owner's name, and GitHub cannot tell the two apart. The rule that only the owner merges lives in instructions, not in GitHub, until agents have an identity of their own.

## Cost is a limit, not a guarantee

Budgets and turn limits end a loop and warn before money runs out. They warn after the money is spent, not before each call.

## Report a problem

Open an issue without details, and ask for a private channel. Do not post a way to break it in public.
