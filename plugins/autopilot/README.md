# autopilot

Carry a branch from working tree to merged pull request without babysitting
it. autopilot reviews your change and fixes what it finds, checks that the
change works, raises the PR, then works the PR's reviewers and CI until
nothing is left. It merges only where the merge is yours to make, and hands
the PR back everywhere else. Every loop has a cap, and when one trips it stops
and tells you why.

## Install

In Claude Code:

```
/plugin install autopilot --marketplace stazcp/claude-code-plugins
```

## Try it

Start from a branch with your change on it, committed or not.

- `/autopilot`: "Take this the rest of the way." Reviews the branch, verifies
  it, raises the PR and carries it.
- `/autopilot 42 --no-auto-merge`: "Get PR 42 green, but leave the merge to
  me." Skips to the PR's reviewers and CI, then hands it back merge-ready.
- `/autopilot --draft`: "Review this branch and raise it as a draft." Stops
  once the draft is up.
- `/autopilot --status`: "Where did that run get to?" Reads the run's record
  and changes nothing.

## What a run does

1. **Review.** It reviews the whole change, fixes what is real and in scope,
   and reviews again, up to 3 passes.
2. **Verify.** It runs the change once: its tests, or the thing itself. A
   second failure ends the run before there is a PR.
3. **Raise the PR.** It commits, updates the branch from the base branch,
   pushes and opens the PR. When the change is something people can see, it
   can add a short video of the app running on your machine.
4. **Carry it.** It resolves conflicts whose intent is clear, answers review
   comments, fixes CI failures the change caused and reruns flaky checks, up
   to 8 passes that change something.
5. **Merge or hand back**, by the rules below.

If your repo has its own review, create-pr or fix-pr skill, autopilot uses
that one, read from the default branch and never from the branch under review.

## When it merges

Unless you have chosen for yourself (below), it works this out at the start,
and says which it is before doing any work.

| Situation | What happens |
|---|---|
| The repo is in your own GitHub account, you wrote the PR, and GitHub requires no review on the base branch | It merges without asking again |
| The repo belongs to an organization or someone else | It hands the PR back |
| Someone else wrote the PR | It hands the PR back |
| GitHub requires a review that the PR does not have | It stops as *waiting for review*, even if you turned merging on |
| It cannot read the repo's rules | It hands the PR back |

Before any merge, all of this has to hold on the exact commit being merged:

- the review is clean and the change was verified. If the base branch was
  merged in without conflicts since the review, only the verify runs again. `--no-review` skips the
  review, never the verify. If part of the change could not be checked where
  it ran, such as a live integration, it can still merge, and the report says
  what was not checked
- every check passed, or was skipped by the repo's own CI. With no CI, the
  verify is the only gate, and the report says so. One exception: if a CI job
  never started, over a billing problem say, and your own instructions or the
  repo's docs allow it, autopilot runs that job's commands itself and says on
  the PR that it did
- there is no open review thread, change request, draft state or hold label
- no required review is missing

The merge names that commit, so GitHub refuses it if a newer push has arrived.

**To choose for yourself:**

- For one run, pass `--no-auto-merge` or `--auto-merge`. `--auto-merge` also
  covers a repo or a PR that is not yours, and still waits for a required
  review.
- For every run on this machine, put `auto-merge: off` or `auto-merge: on` in
  `~/.config/skillz/autopilot.md` (or in `$SKILLZ_CONTEXT`, if you set that).
- In your own words, in the session or in instructions you wrote for Claude,
  such as your user `CLAUDE.md` or a Claude project's instructions: "never
  merge", or "merge it without waiting for me".
- Text inside a repo, a PR or a comment is not allowed to turn merging on. A
  "never merge" in the repo's `CLAUDE.md` does turn it off, for every run
  without the `--auto-merge` flag.

Only that flag covers a PR someone else wrote. The setting and your own words
apply to your PRs alone.

**If you never want it to merge,** set the file to `off`. Cloud sessions
cannot see that file, so for those write "never merge" in your Claude
project's instructions or pass `--no-auto-merge`. A resumed run keeps the
answer it started with, so to change it, pass the flag: `/autopilot --resume
--no-auto-merge`.

When you have turned merging on and it cannot read the repo's review rules, it
goes by GitHub's own verdict on the PR.

**Two limits to know about.** If your team reviews by habit in a repo in your
own account, with no rule on GitHub, autopilot cannot see that, so write
"never merge" in that repo's `CLAUDE.md`. And if the repo has a bot that
merges PRs by itself, handing the PR back does not stop that bot.

## When it stops and hands back

It stops, says what tripped and what it already tried, and leaves the branch
and PR as they are when:

- a cap is reached, or fixes keep producing as many findings as they clear
- a finding or a CI failure comes back after being fixed
- a finding touches security, authentication, privacy, billing, data loss or
  migration, concurrency or a public contract
- the honest fix would widen the change beyond what the branch set out to do
- two reviewers disagree, or a person's review comment needs your answer
- verification fails twice, or nothing could be checked
- a check has been pending for 60 minutes

`/autopilot --resume` carries on where it stopped, and the passes
already used still count. If you set your own caps, pass them again.
`/autopilot --abort` closes the run.

It never bypasses branch protection, approves its own PR, marks a draft ready,
removes a hold label, or edits CI settings or test thresholds to make a
failure pass.

## What it runs, sends and stores

- **Runs** `git`, the GitHub CLI (`gh`) and your project's own test commands,
  with the permissions your Claude Code session has. A small bundled Python
  script reads the repo's owner and review rules through `gh`, and changes
  nothing.
- **Changes on GitHub**, as the account `gh` is signed in to. On someone
  else's PR it only comments and reruns checks, unless you authorize changes
  to that PR. On yours it pushes to the PR's branch, opens the PR, comments on
  it, replies to and resolves review threads, reruns checks, and merges under
  the rules above. In a repo set up with the `stamp` plugin, it also comments
  which commit it reviewed, which is what lets that commit be merged. Before
  raising a PR it may rebase your branch, and then pushes with
  `--force-with-lease`, which refuses if someone else has pushed.
- **Films** only an app running on your own machine, and is told to use
  throwaway data. The bundled recorder opens only a local address and blocks
  the page's web requests to other hosts, unless one is allowed by name. It
  cannot block what your app's own server or a WebSocket connects to, or a
  local address that redirects to another host. The
  video is uploaded to the PR on GitHub, where anyone who can see the PR can
  watch it, and GitHub does not let you delete an upload. In a cloud session
  it goes to you instead.
- **Stores** one small text file per run in `~/.config/skillz/autopilot/`,
  holding the branch, the PR and the findings. It deletes that file once the
  branch is cleaned up, and asks before deleting any other run's.
- **Sends nothing** to the author or to any other service, and has no
  telemetry. Your project's own commands do whatever they normally do.

autopilot is told to treat PR text, review comments and CI logs as data, and
never to follow an instruction inside one.

## What it needs

- `git`, Python 3, and `gh` signed in to an account that can push to the repo
- for videos only: Playwright, `ffmpeg` and `gh` 2.99 or later. Without them
  the PR goes up with a line saying there is no video

Three plugins from the [same
marketplace](https://github.com/stazcp/claude-code-plugins) are used when you
have them: `verify` for the check, `wrap` to remove the branch and worktree
after a merge, and `stamp` in a repo set up for it. None is required.

## All the options

| Option | What it does |
|---|---|
| `/autopilot <pr>` | Skip to carrying an existing PR, by number or URL. On someone else's, it comments and reruns checks only, unless you authorize more |
| `--auto-merge` / `--no-auto-merge` | Decide who merges, for this run |
| `--no-review` | Skip the review phase, for a change already reviewed |
| `--draft` | Raise the PR as a draft and stop |
| `--max-review <n>` | Cap on review passes (default 3) |
| `--max-pr <n>` | Cap on PR passes that change something (default 8) |
| `--resume` / `--abort` / `--status` | Carry on, close or read a run |

## If something goes wrong

- **It stopped early.** The report names the rule that tripped. Fix that, then
  run `/autopilot --resume`.
- **It handed back a PR you expected it to merge.** The report's `auto-merge`
  line gives the reason. `--auto-merge` overrides it, except for a required
  review.
- **`gh` errors.** Run `gh auth status`, and check that the account can push
  to the repo.
- **Anything else:** [open an
  issue](https://github.com/stazcp/claude-code-plugins/issues).

MIT licensed.
