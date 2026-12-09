# Contributing

Thanks for wanting to help. Gareel is small and made by one person, so a short issue before a large change saves us both time.

## Sign off every commit

Every commit carries a line that says the work is yours to give, under the licence of this repo:

```
Signed-off-by: Your Name <you@example.com>
```

`git commit -s` adds it. By signing off you state the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change, or have the right to submit it under the Apache License 2.0.

## Keep others' work out

Do not send code, prompts, configuration, data or names that belong to an employer, a client or anyone else, unless you have the right to share them under this licence.

## A pull request

1. Open an issue first for anything larger than a fix
2. Keep the change to one thing, with its tests
3. Write plain and short: one or two sentences that say what a thing is or does

## Writing a doc

A doc is written so a reader can act on it at once.

1. Start with what the reader can do: a command, a path or a snippet. Background comes after
2. Number anything with more than one step
3. Draw each idea as a sketch: a Mermaid diagram with `look: handDrawn`, and one or two sentences under it
4. Keep a list or a table to about five rows. Group what is longer
5. Put tables to look things up in at the bottom, under a heading that starts with "Look up"
6. A choice that is costly to change gets a short decision record in `docs/adr/`: what was decided, why, what it costs, and what was not chosen
