# Contributing

Thank you for wanting to help. Gareel is small and one person maintains it. If you plan a large change, please open a short issue first. That saves time for both of us.

## Sign off every commit

Add this line to every commit message:

```
Signed-off-by: Your Name <you@example.com>
```

`git commit -s` adds the line for you. With this line you confirm the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change yourself, or you have the right to submit it under the Apache License 2.0.

## Only send work that is yours to share

Do not send code, prompts, configuration, data or names that belong to an employer, a client or anyone else. The only exception is when you have the right to share them under this licence.

## How to send a pull request

1. Open an issue first if the change is larger than a small fix.
2. Change one thing in each pull request, and include its tests.
3. Run `npm test` and `npm run typecheck` before you push.

## How to write a doc

Write a doc so that a reader can understand it the first time, act on it straight away, and still trust it a year from now.

**Use easy English**

1. Write full sentences with common words. Write "expensive", not "dear". Write "the owner must give a reason", not "a no carries a reason".
2. Put one idea in each sentence. Keep sentences under about 25 words.
3. Use the active voice and say who does what: "the bus checks the limit".
4. Talk to the reader as "you". Use "we" for choices that the project made.
5. End every sentence with a full stop, also in lists and tables.

**Be clear and exact**

1. Use the standard word for a thing, and add its short name once: "the partition key (`pk`)".
2. Explain a word before you rely on it, and give an example: "the kind of record, for example `TASK`".
3. Say the concrete thing. Do not write "this is expensive". Write what it costs and why.
4. Do not claim more than is true. "Slow and expensive on a large table" is not the same as "impossible".
5. Answer the reader's next question in the place where it comes up.

**Use this structure**

1. Start with one or two sentences that say what the thing is and who the page is for. Then show what the reader can do: a command, a path or a code example.
2. Explain every code example. Keep its lines short, and say in numbered steps what each part does.
3. Number the steps when there is more than one.
4. Draw each idea as a sketch. Use a Mermaid diagram with `look: handDrawn`, and explain it in one or two sentences.
5. Keep a list or a table to about five rows. Split a longer one into groups.
6. Put reference tables at the bottom, under a heading that starts with "Look up".

**Keep it true over time**

Do not mention stages, tickets, plans or anything that is "not ready yet". Describe what exists, not how far the work is.

**Record important decisions**

If a choice would be expensive to change later, write a short decision record in `docs/adr/`. It says what we decided, why, what it costs, and what we did not choose.
