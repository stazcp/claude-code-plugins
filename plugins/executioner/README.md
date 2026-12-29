# executioner

Hand over an issue and get back a draft pull request with CI green and every
review comment addressed. It checks that nobody else is already fixing it,
works in its own worktree, and comes back to you only when a human is really
needed. It never merges.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install executioner@staz
```

## Use it

`/executioner <issue number, URL or short description>`

1. Checks open pull requests and plans, and stops if someone is on it already.
2. Cuts a branch and a worktree, so your own checkout stays as it is.
3. Has one strong agent write the fix, test it and open a draft PR.
4. Works through CI failures and review comments. When that agent is stuck, a
   stronger one takes over before you hear about it.
5. Reports the PR, the approach, how it was verified and what is left for you.

## Example prompts

- `/executioner 212`
- `/executioner https://github.com/acme/api/issues/212`
- `Take issue 212 all the way to a PR, and only come back if you're blocked`

## What it runs and touches

Starting it is your go-ahead for these steps, which it takes without asking
again, under your Claude Code permission settings:

- On GitHub, as you, with `gh`: it assigns the issue to you, sets it to In
  Progress on its project board, opens a draft PR and answers review comments.
  Given only a description, it files an issue first.
- On your machine: it creates a branch and a worktree next to your repo, runs
  the repo's tests and lint, commits, and pushes that branch.
- It starts subagents that can run for a long time and count towards your
  usage.

It never merges or turns on auto-merge, never marks the PR ready, sends no
chat messages, and doesn't work around a permission it was refused.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

`git`, and [`gh`](https://cli.github.com) signed in to an account that can
push to the repository. It works on its own. With the `orc` plugin it uses
orc's agents, and with `autopilot` it uses that to carry the PR.

## If something goes wrong

- **It stopped straight away.** Someone is already fixing the issue. It says
  who and where.
- **It came back with a blocker.** It needs something only you can give: a
  credential, an approval or a decision. It says what it tried and its best
  next step.
- **The worktree is still there afterwards.** That is on purpose, because the
  PR is still open. Remove it with `git worktree remove` after the merge, or
  use the `wrap` plugin.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
