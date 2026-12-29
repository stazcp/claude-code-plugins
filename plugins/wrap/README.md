# wrap

Clean up after a pull request or task is done, so worktrees and branches don't
pile up. It finds the ones that are finished, shows you a table of what it
would remove and why, and removes them only when you say so. Anything that
could lose work is kept.

Finished means the PR merged or closed (squash merges included), the branch's
upstream is gone, or the branch has nothing that the default branch doesn't.
That last one includes a new local branch with no commits yet, unless it is
checked out in a worktree.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install wrap@staz
```

## Use it

| | |
|---|---|
| `/wrap` | The repo you are in: show what it would remove, then ask |
| `/wrap --all [DIR]` | Every repo under DIR (default: the folder that holds this repo) |
| `/wrap <path> ...` | Those repos, or every repo under those folders |
| `/wrap <branch>` | Only that branch and its worktree |
| `/wrap --yes <branch>` | Remove that branch and its worktree without asking |
| `/wrap --note` | Also write a done / open / decisions note |

Always kept, with the reason: a worktree with uncommitted or untracked
changes, a branch with commits on no remote or after its PR's last head, a
branch with an open PR, the primary worktree, the current branch and the
default branch.

## Example prompts

- `/wrap`
- `/wrap --all ~/code`
- `That PR just merged. Clean up its branch and worktree`

## What it runs and touches

- A small Python script in the plugin (`skills/wrap/scripts/wrap.py`) runs
  `git fetch --prune` and asks GitHub for each branch's PR with
  `gh pr list`.
- On your yes, or with `--yes`, it runs `git worktree remove` (never
  `--force`) and `git branch -D`. A removed worktree takes its git-ignored
  files with it, such as `node_modules` or a local env file. The table names
  up to eight of them per worktree, so look yourself when there may be more.
- It deletes a remote branch only when you say yes to that, only when its PR
  merged and only if nothing was pushed since.
- `--note` writes to `~/.wrap/notes/`, outside any repo.
- It may offer to delete temp files that the same session created, and lists
  them first.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

Python 3.9 or later and `git`. `gh`, signed in, is optional, but without it
squash-merged branches can't be recognised and stay.

## If something goes wrong

- **A merged branch is kept as "not on any remote".** `gh` is missing or not
  signed in. Run `gh auth status`.
- **A command was denied.** Claude Code's sandbox can block writes to `.git`
  or `gh`'s network access. It gives you the exact command to run yourself.
- **It won't remove the worktree you are in.** Run it from another one.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
