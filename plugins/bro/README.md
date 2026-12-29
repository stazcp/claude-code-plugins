# bro

Type `/bro` when Claude's last reply ran long or got technical. It says the
same thing again the way you'd tell a friend: the answer or the one thing to
do first, then a few short sentences, and the question you were asked, if
there was one. It does no new work and adds nothing that wasn't in the reply.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install bro@staz
```

## Use it

Type `/bro` right after the reply. It takes no arguments and only runs when
you type it: Claude never starts it on its own.

## Example prompts

It is always the same prompt, `/bro`. Three times it helps:

- After "why is the build failing?" came back as a page of log analysis:
  `/bro` gives you the cause and the fix.
- After a long plan that ends in a question you can't find: `/bro` gives you
  the gist and repeats the question.
- After a code review full of terms you don't use: `/bro` says what matters in
  plain words.

## What it runs and touches

Nothing. It runs no tools, reads no files and writes none. It is one short
instruction to Claude about the reply already in your conversation.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

Claude Code. There is nothing to set up.

## If something goes wrong

- **It restated the wrong thing.** It always restates the last reply, so type
  it before you send anything else.
- **It dropped a detail you need.** The full reply is still above it. Ask for
  that detail by name.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed. Adapted from
the `bro` skill in cursor/plugins (pstack, MIT).
