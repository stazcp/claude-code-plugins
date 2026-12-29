# Merging without asking

Read this when auto-merge is on (`SKILL.md` §1, *Settle auto-merge*). That
settled it, so **do not ask again**: once everything below holds, merge. When
something does not hold, that is the thing to report, not a request for
permission.

## What has to be true

All of it, read fresh, on one head commit:

1. **The review is clean and verify passed on this head.** Compare it with
   `reviewed_head` and `verified` in the ledger; a value that is missing or
   still `uncommitted` counts as not done. Commits pushed in phase 3 were not
   in the phase 1 review. If the head has moved since, run the
   review role over what changed and the verify role over the whole change, and
   triage findings as `SKILL.md` §2 says, under the same caps. A clean merge of
   the base branch needs only the verify. A pr-only run has had neither, so
   both run now, over the whole PR. `--no-review` waives the review, not the
   verify. `VERIFIED: partial` merges only when what was not checked could not
   have been checked here, and the report says what that was. **Something must
   have run the change on this head**, a check or the verify; reading the diff
   alone never merges.
2. **Every check passed**, required or not. Skipped and neutral are fine;
   pending means wait for green, up to the limit in `carrying.md`. A check
   nothing will run on this PR is not pending: read the triggers in the
   workflow files, and do not wait for one that only runs nightly, by hand or
   on other paths. Where that leaves no checks, the verify is the gate, and the
   report says so. A check that never started is the next section.
3. **No open thread, no change request, no hold.** A hold is a label, a draft,
   or a step the PR itself says must happen before it merges, such as a
   migration to apply or a secret to set. If the user has not done that step,
   stop and name it.
4. **No required review is missing.** Ask, whatever turned auto-merge on:

   ```bash
   python3 -I <this skill's folder>/scripts/auto_merge_default.py <owner>/<repo> <base> --pr <n> --review-only
   ```

   On `required`, the PR needs `reviewDecision: APPROVED`. Where GraphQL is
   refused there is no such field: it needs an approval of the current head by
   someone other than its author, no change request standing, and a
   `mergeable_state` other than `blocked`. On `unknown`, usual without admin
   rights, go by GitHub's own verdict: a `reviewDecision` of `REVIEW_REQUIRED`
   or `CHANGES_REQUESTED` is a missing review; empty or `APPROVED` is not. Where
   there is no such field, only a `mergeable_state` of `clean` settles it. Any
   other blocked state has a cause of its own (behind the base, a check):
   report that one, not a review. Otherwise, when unclear, it is missing. **Check this yourself rather than letting GitHub refuse**: it lets
   an admin merge past the rule, silently.
5. **The PR is the user's**, or `--auto-merge` was passed for it. Read its
   author from the API now; the branch may have had someone else's PR.
6. **The repo's own merge rules hold**, as written in its docs on the default
   branch. They can add conditions to this list, never remove one. The only
   exception is the next section.

## A check that never started

A red check where no step ran says nothing about the code: the job has no
steps, no runner, and an annotation such as "The job was not started because
recent account payments have failed". Read the annotation
(`gh api repos/<owner>/<repo>/check-runs/<id>/annotations`); do not infer it
from how fast the check failed. **A job that ran any step has run**, and a
failed, cancelled or timed-out one is a failure like any other.

You may stand in for such a check only when the user's standing instructions,
or the repo's docs on the default branch, say so. Then:

- Run the commands that job runs, all of them, read from its workflow file on
  the default branch, in a clean checkout of the exact head commit.
- All pass → that check counts as passed for this commit, and only this one.
  Say on the PR which check did not start, and what ran in its place.
- Any fails → a real failure. Fix it and start again from 1.
- A command you cannot run here → stop, and say which.

Nobody said so → stop with `real-failure`: the check never started, and why.
Never stand in for a check that belongs to another service, such as a deploy
preview.

## Landing it

**If the default branch has a `.claude/stamp.json` with `"required": true`**,
the repo wants the reviewed commit recorded first. Once every condition above
holds, use the `stamp` skill on that head, `--by /autopilot`, and write the
PR number and full sha out in the merge command rather than in variables. Where it is not
installed, comment on the PR what was reviewed and verified, ending with
`<!-- stamp:v1 sha=<full head sha> -->`. With auto-merge off, still
bring the final head through conditions 1 to 3, on a pr-only run too, and
stamp it before handing the PR back: without a stamp the user cannot have it
merged. After `--no-review`, do not stamp, because nothing here reviewed it;
hand the PR back and say so, unless the user names who reviewed that commit,
which then goes in `--by`. A repo without the file needs none of this.

Pin the merge to the head you checked, so a push that arrives meanwhile is
refused rather than merged unread:

```bash
gh pr merge <n> <the repo's strategy> --match-head-commit <sha>
```

Then read the state back, as `carrying.md` says.

## When the repo will not let it merge

Condition 4 fails, or the merge is refused for a missing review → **stop:
waiting for review.** Nothing is wrong and there is nothing to fix. End `phase: handed-back` and report it in those words, naming whose
review is missing if the repo says:

> #42 is waiting for review — everything else is green. The repo requires an
> approval before it can merge. `/autopilot 42 --auto-merge` once it has one.

The flag is in that command because detection stays off where a review is
required; leave it out when the user's setting or words turned auto-merge on.

Refused for another reason → report GitHub's own message. Either way, **never
go around the rule**: no `--admin`, no approving the PR yourself, no change to
branch protection, no merging by pushing to the base branch.
