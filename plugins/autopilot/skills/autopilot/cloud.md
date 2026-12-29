# Where `gh pr` and GraphQL are refused

Read this when a `gh` command fails with "GraphQL is not available", as it
does in Claude Code cloud sessions. `gh api` on REST paths still works. Every
other rule in this skill stands; only the commands change. **A refused command
is not an empty answer**: never read "no PR", "no threads" or "no default
branch" from one.

`R` is `repos/<owner>/<repo>`.

| Instead of | Use |
|---|---|
| `gh repo view --json defaultBranchRef` | `gh api R --jq .default_branch` |
| `gh pr list --head <branch>` | `gh api "R/pulls?state=all&head=<owner>:<branch>"` |
| `gh pr view <n>` | `gh api R/pulls/<n>`: `state`, `merged`, `merged_by`, `draft`, `mergeable_state`, `auto_merge`, `head.sha` |
| `gh pr checks <n>` | `gh api "R/commits/<head sha>/check-runs?per_page=100"` and `gh api R/commits/<head sha>/status` |
| `reviewDecision` | the latest non-`COMMENTED` review per reviewer, from `gh api "R/pulls/<n>/reviews?per_page=100"` |
| the `reviewThreads` query | `gh api R/pulls/<n>/ccr/review_threads` |
| `resolveReviewThread` | `gh api -X POST R/pulls/<n>/ccr/comments/<comment id>/resolve` |
| `gh pr create` | push, then `gh api R/pulls -f title=... -f head=<branch> -f base=<base> -F body=@<file>` (a draft: `-F draft=true`) |
| `gh pr merge` (auto-merge on only) | `gh api -X PUT R/pulls/<n>/merge -f merge_method=<squash, merge or rebase> -f sha=<head sha you checked>` |
| `viewerDefaultMergeMethod` | the `allow_*` fields of `gh api R`, checked against the base branch's history |

`mergeable_state` is lower case and reads `unknown` until GitHub works it out;
read it again before deciding. Page with `per_page=100&page=N` rather than
`--paginate`.

What else differs there:

- **The branch.** The session may be allowed to push only a branch it was
  given. Use that one; a refused push is a stop, not a reason to try another.
- **Waiting.** Where the session can subscribe to a PR's activity, do that and
  end the turn instead of sleeping between passes.
- **The user's settings folder** is not there either, so an `auto-merge: on`
  saved on their machine does not reach the session. Their standing
  instructions do, and detection works there (`SKILL.md` §1, *Settle
  auto-merge*).
- **The ledger** lives in the container and goes when it does. A later
  `--resume` that finds none says so, as `ledger.md` has it.
- **`/wrap`** reads PR state with `gh pr list`, so it keeps every branch it
  cannot confirm. Report that; do not clean up by hand.
- **The merge command in the report** is for the user's own machine, so keep
  it as `gh pr merge <n> <strategy>`, and link the PR as well.
- **Video** goes to the user, not to GitHub: `fallback/recording.md`.
