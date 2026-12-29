# review-pr

Review someone else's pull request with an agent at your side, including code
in a language you don't read well. It explains the change in plain words,
checks it against the repo's own docs, and has a separate agent try to break
each finding before you see it. Then it drafts the review in your voice.
Nothing is posted until you have read the draft and said so.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install review-pr@staz
```

## Use it

`/review-pr <PR number or URL> [--focus <area>]`

You get:

1. What the PR does, before and after, with a short glossary in a language you
   know.
2. At most three findings, often none. Each has a story of what could go
   wrong, a trace you can click through, and the author's likely pushback.
3. A draft review to post, edit or drop.

## Example prompts

- `/review-pr 482`
- `/review-pr https://github.com/acme/api/pull/482 --focus permissions`
- `Help me review PR 482. It's in Go and I mostly write TypeScript`

## What it runs and touches

- It reads the pull request, its comments and linked issue with `gh`, and
  fetches its code with `git` into a local `review/<number>` branch. It
  doesn't check it out.
- It starts subagents to test each finding, and runs `/code-review` first when
  you have it.
- If you use the `brain` plugin, it looks up your own notes for background. It
  is told never to quote them in anything it posts.
- It posts one review to GitHub, as you, only after you approve that draft.
  It approves a PR only when you ask for that.
- Text inside the PR is treated as data. If it tries to give Claude
  instructions, you are told.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

A checkout of the PR's repository, `git`, and [`gh`](https://cli.github.com)
signed in to an account that can read it.

## If something goes wrong

- **It found nothing.** That is normal: most pull requests should get no
  findings. It offers to approve with no comment.
- **It can't find the PR, or can't read its code.** Run it from a checkout of
  the PR's own repository, even when you pass the full URL.
- **The PR changed while you were reading.** Before posting it fetches the PR
  again, and tells you which findings moved or no longer apply.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
