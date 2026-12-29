# verify

A one-shot check of the change you have right now, the way an engineer
double-checks before submitting. It uses the strongest check there is, tells
you what it measured and what it only inferred, and ends with one line:
`VERIFIED: yes`, `partial` or `no`. It never fixes the change, commits or
pushes.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install verify@staz
```

## Use it

| | |
|---|---|
| `/verify:verify` | Your uncommitted work, or with a clean tree the branch's diff against the default branch |
| `/verify:verify <path>` | The change to one file or folder |
| `/verify:verify <a..b>` or `<PR number>` | A commit range, or a pull request |

Type the `verify:` prefix. A bare `/verify` runs the skill built into Claude
Code, not this one.

It tries an existing test that covers the change first, then a new test kept
in the repo, then a throwaway check, and last reading the change back. It adds
a test only for new behaviour or an untested bug fix. Frontend changes get a
browser check when Claude has browser tools.

## Example prompts

- `/verify:verify`
- `/verify:verify src/billing`
- `Double-check my change before I open the PR. Did I break anything?`

## What it runs and touches

- It runs your project's own test commands, and `git` to read the change. For
  a pull request number it reads the PR with `gh`.
- It may add one new test file to your repo, and says so. Throwaway checks go
  in a temp folder outside the repo.
- It never touches your existing files, index, stash or branch.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

`git`. `gh`, signed in, only to check a pull request by number.

## If something goes wrong

- **It says `partial`.** Only a weaker check was possible, or only part of the
  change ran. The "Not verified" list says which. A docs-only change is always
  `partial`, and so is a PR that isn't the branch you have checked out.
- **It says `no` with nothing failing.** There was nothing to check: a clean
  tree with no difference from the default branch.
- **A failing test isn't yours.** Problems that were there before are listed
  apart and don't count against the change.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
