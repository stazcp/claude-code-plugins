# standup

A Yesterday / Today / Blockers report for your standup, built from your real
GitHub activity: pull requests, issues and commits. It takes about thirty
seconds to read aloud. It prints plain text for you to read out or paste, and
never posts it anywhere.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install standup@staz
```

## Use it

| | |
|---|---|
| `/standup` | Since the start of your last working day (on Monday, since Friday) |
| `/standup --since <YYYY-MM-DD>` | Since that date, for example after time off |

It checks each pull request's real state before it writes a line, and doesn't
invent a plan or a blocker. If it can't tell what you are doing today, it asks
one question.

## Example prompts

- `/standup`
- `/standup --since 2026-01-05`
- `What should I say at standup? I'm blocked on the API key rotation`

## What it runs and touches

- It reads your PRs, issues and commits from GitHub with `gh`, using the
  account you are signed in to. It only reads.
- It reads two optional files in `~/.config/skillz/` (or `$SKILLZ_CONTEXT`):
  `prefs.md`, with your `github_user`, the `gh_orgs` to look in and your main
  focus, and `notes.md`, for what GitHub can't see, such as meetings,
  blockers and time off.
- The one thing it writes is `notes.md`: it retires a note whose work has
  shipped, and tells you.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

[`gh`](https://cli.github.com), signed in. Without it you still get the three
headings, from your notes alone.

## If something goes wrong

- **Personal repos show up in a work standup.** Put `gh_orgs` in
  `~/.config/skillz/prefs.md`.
- **Something is missing.** GitHub's commit search only sees default branches,
  so work on a branch with no PR doesn't show. Add a line to `notes.md`.
- **"GitHub could not be checked".** Run `gh auth status`.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
