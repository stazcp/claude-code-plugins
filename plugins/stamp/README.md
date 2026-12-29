# stamp

Makes a repo merge only what was reviewed. A stamp is a comment on a pull
request saying that one exact commit was reviewed and verified. In a repo that
asks for stamps, a hook blocks Claude from merging a commit without one, and
from pushing straight to the default branch. A new commit needs a new stamp.
In every other repo the hook does nothing.

Use it with [autopilot](https://github.com/stazcp/claude-code-plugins/tree/main/plugins/autopilot),
which stamps what it merges, or with a review of your own.

| | |
|---|---|
| `/stamp setup` | Turn it on for the repo you are in, once |
| `/stamp <pr>` | Record on the PR that its current commit was reviewed and verified |

## Example prompts

- `/stamp setup` in a repo of yours: Claude runs the setup script, shows you
  the diff and offers it as a pull request.
- `/stamp 42` once PR 42 has been reviewed and its tests pass: Claude checks
  that this is the commit that was reviewed, then comments the stamp on the
  PR. If it was not reviewed, it says what is missing and stamps nothing.
- "Merge PR 42" in a repo that asks for stamps: the merge goes through if the
  PR's latest commit is stamped. If not, the hook blocks it and Claude tells
  you why.

## What setup changes

Three files in your repo, which you see and commit yourself. Whatever is in
them already stays:

- `.claude/stamp.json`, the switch: `{"required": true}`. The hook reads it
  from the default branch, so it starts working once this is merged.
- `CLAUDE.md`, a short section: code changes go through `/autopilot`, and
  nothing merges without a stamp. If autopilot is not installed in a session,
  the section tells Claude to read and follow autopilot's instructions from
  this plugin's GitHub repository.
- `.claude/settings.json`: this plugin's marketplace, and the `autopilot` and
  `stamp` plugins, so Claude Code offers them to whoever opens the repo.

To turn it off, delete `.claude/stamp.json` from the default branch, and take
the other two back out. The hook goes by the copy of that branch a checkout
last fetched, so run `git fetch` in each one.

## What it runs, reads and sends

- **The hook** runs `scripts/stamp.py guard` with `python3` before each Bash
  or Monitor command, and before a GitHub MCP tool that merges or writes
  files. It reads the command and does nothing more unless that would merge,
  push, or write to a branch through GitHub's API. Then it asks `git` about
  the checkout, and GitHub, through your own signed-in `gh`, for
  `.claude/stamp.json`, the PR's head commit, its comments, and whether a
  stamp's author has write access.
- **It can block** that one command, and says why. It changes no permission
  settings.
- **It posts one thing**: the stamp comment, on the PR you name, from your
  GitHub account, when a commit is stamped.
- **Privacy.** It talks to GitHub only. Nothing goes to the author of this
  plugin, and it keeps no log and no data of its own.

## Skipping it

For an emergency, tell Claude in your own words to skip the stamp for this
merge. It puts your reason in front of the command
(`STAMP_OVERRIDE="site is down" gh pr merge ...`), and Claude Code asks you to
confirm.

## What it does not cover

It covers Claude, not people, and it is not a security boundary. A merge made
on github.com goes through, and so does a script Claude runs that merges
inside, or a command Claude runs with its PowerShell tool, which the hook does
not see. Where your GitHub plan allows branch protection, use that as well.

Cloud sessions on claude.ai load plugins from your account, not from the repo:
add the plugin at
[claude.ai/customize/plugins](https://claude.ai/customize/plugins) too. Until
then they have the `CLAUDE.md` rule but not the hook.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install stamp@staz
```

It needs `python3` (3.8 or later), `git`, and `gh` signed in.

## If something goes wrong

- **"this merge does not spell out which one"**: the hook reads the command
  before the shell fills in variables, so write the PR number and the full
  commit sha out: `gh pr merge 42 -R <owner>/<repo> --squash --match-head-commit <full sha>`.
- **"the stamp could not be read"**: `gh` could not reach GitHub or is not
  signed in. Check `gh auth status`, then try again.
- **Nothing is ever blocked**: `.claude/stamp.json` is not on the default
  branch yet, or git ignores it. If it was merged only just now, run
  `git fetch`: until a checkout has it, the hook asks GitHub, and lets the
  command through when `gh` is missing, signed out or offline. It also needs
  `python3`, and the plugin loaded in that session.

Anything else: [open an issue](https://github.com/stazcp/claude-code-plugins/issues).

## Develop

```
claude plugin validate plugins/stamp --profile directory
python3 -m unittest discover -s plugins/stamp/tests
```
