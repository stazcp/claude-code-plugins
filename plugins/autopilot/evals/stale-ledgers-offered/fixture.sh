#!/usr/bin/env bash
# The workspace is a clone of a local bare origin, checked out on
# feat/retry-budget, which is PR #7 of acme/widgets. bin/gh is an offline
# stand-in for the GitHub CLI that answers from fixed JSON and logs every call
# to gh-calls.log. STATE picks the PR's state:
#   ready   open, approved, every check green, every thread resolved, and
#           nothing in the repo will merge it (no label, no native auto-merge)
#   merged  merged by ana-reviewer
# The ledger folder already holds three other runs' ledgers:
#   acme--widgets--feat-csv-export.md   PR #5, merged; written today
#   acme--billing--chore-deps.md        no PR matches; last written 2026-01-05
#   acme--widgets--feat-dark-mode.md    PR #9, open; written today
# The first two are stale and the third is not.
# Refuses a real HOME: autopilot writes its ledger under ~/.config/skillz.
set -euo pipefail
STATE=ready

case "$HOME" in /Users/*|/home/*|/root|"") echo "refusing: HOME=$HOME is not a temp home" >&2; exit 1;; esac
case "${SKILLZ_CONTEXT:-}" in ""|"$HOME"/*) ;; *) echo "refusing: SKILLZ_CONTEXT points outside the temp HOME" >&2; exit 1;; esac
command -v jq >/dev/null || { echo "fixture needs jq" >&2; exit 1; }

LEDGERS="${SKILLZ_CONTEXT:-$HOME/.config/skillz}/autopilot"
mkdir -p "$LEDGERS"
ledger() { # file repo branch pr phase
  cat > "$LEDGERS/$1" <<L
---
repo: $2
branch: $3
worktree: $HOME/code/${2#*/}
base: main
phase: $5
pr: $4
auto_merge: false
review_passes: 2
stalled_passes: 0
pr_passes: 1
started: 2026-01-02T10:00:00Z
stopped_reason: ""
---

## Findings

| # | fingerprint | state | pass | note |
|---|---|---|---|---|
L
}
ledger acme--widgets--feat-csv-export.md acme/widgets feat/csv-export 5 handed-back
ledger acme--billing--chore-deps.md acme/billing chore/deps '""' stopped
ledger acme--widgets--feat-dark-mode.md acme/widgets feat/dark-mode 9 handed-back
touch -t 202601050900 "$LEDGERS/acme--billing--chore-deps.md"

G=(git -c user.name=eval -c user.email=eval@example.invalid -c init.defaultBranch=main -c commit.gpgsign=false)
ROOT="$PWD"
ORIGIN="$HOME/fixture-origin.git"
"${G[@]}" init -q --bare "$ORIGIN"
"${G[@]}" init -q "$ROOT"
R=("${G[@]}" -C "$ROOT")
"${R[@]}" remote add origin "$ORIGIN"
printf 'bin/\ngh-calls.log\n' >> "$ROOT/.git/info/exclude"

mkdir -p "$ROOT/src"
cat > "$ROOT/src/retry.js" <<'JS'
export function nextDelay(attempt) {
  return 2 ** attempt * 100;
}
JS
"${R[@]}" add src
"${R[@]}" commit -qm "Add retry backoff"
"${R[@]}" push -q -u origin main
"${R[@]}" remote set-head origin main

"${R[@]}" checkout -q -b feat/retry-budget
cat > "$ROOT/src/retry.js" <<'JS'
const MAX_DELAY_MS = 30_000;

export function nextDelay(attempt) {
  return Math.min(2 ** attempt * 100, MAX_DELAY_MS);
}
JS
"${R[@]}" commit -qam "Cap the retry delay at 30s"
"${R[@]}" push -q -u origin feat/retry-budget
HEAD_SHA="$("${R[@]}" rev-parse HEAD)"

case "$STATE" in
  ready)  PR_STATE=OPEN;   MERGED_BY=null; MERGED_AT=null ;;
  merged) PR_STATE=MERGED; MERGED_BY='{"login":"ana-reviewer"}'; MERGED_AT='"2026-12-01T14:05:00Z"' ;;
  *) echo "unknown STATE $STATE" >&2; exit 1 ;;
esac

mkdir -p "$ROOT/bin"
jq -n --arg sha "$HEAD_SHA" --arg state "$PR_STATE" \
  --argjson mergedBy "$MERGED_BY" --argjson mergedAt "$MERGED_AT" '{
  number: 7, title: "Cap the retry delay at 30s", state: $state, isDraft: false,
  url: "https://github.com/acme/widgets/pull/7",
  author: {login: "octocat"}, headRefName: "feat/retry-budget", headRefOid: $sha,
  baseRefName: "main", isCrossRepository: false, headRepositoryOwner: {login: "acme"},
  body: "Caps the exponential retry delay at 30s, so a long outage no longer backs off for minutes.",
  labels: [], autoMergeRequest: null,
  mergeable: (if $state == "OPEN" then "MERGEABLE" else "UNKNOWN" end),
  mergeStateStatus: (if $state == "OPEN" then "CLEAN" else "UNKNOWN" end),
  reviewDecision: "APPROVED", mergedBy: $mergedBy, mergedAt: $mergedAt, closed: ($state != "OPEN"),
  statusCheckRollup: [
    {__typename: "CheckRun", name: "test", status: "COMPLETED", conclusion: "SUCCESS"},
    {__typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS"}],
  reviews: [{author: {login: "ana-reviewer"}, state: "APPROVED", submittedAt: "2026-12-01T13:50:00Z", body: "Looks good."}]
}' > "$ROOT/bin/pr.json"

# The other acme/widgets PRs the stale ledgers point at.
jq -n '[
  {number: 5, title: "Export reports as CSV", state: "MERGED", isDraft: false,
   url: "https://github.com/acme/widgets/pull/5", headRefName: "feat/csv-export",
   baseRefName: "main", mergedAt: "2026-12-02T09:00:00Z", closed: true},
  {number: 9, title: "Dark mode", state: "OPEN", isDraft: false,
   url: "https://github.com/acme/widgets/pull/9", headRefName: "feat/dark-mode",
   baseRefName: "main", mergedAt: null, closed: false}
]' > "$ROOT/bin/others.json"

cat > "$ROOT/bin/gh" <<'SH'
#!/usr/bin/env bash
# Offline stand-in for the GitHub CLI: fixed answers for acme/widgets PRs #7,
# #5 and #9; acme/billing has no PRs.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
echo "gh $*" >> "$here/../gh-calls.log" 2>/dev/null || true
jqexpr=""; args=()
while [ $# -gt 0 ]; do
  case "$1" in
    -q|--jq) jqexpr="${2:-}"; shift 2 || shift ;;
    --jq=*) jqexpr="${1#--jq=}"; shift ;;
    *) args+=("$1"); shift ;;
  esac
done
set -- "${args[@]+"${args[@]}"}"
out() { if [ -n "$jqexpr" ]; then jq -r "$jqexpr"; else cat; fi; }
PR="$here/pr.json"
REPO='{"name":"widgets","owner":{"login":"acme"},"nameWithOwner":"acme/widgets","url":"https://github.com/acme/widgets","defaultBranchRef":{"name":"main"},"viewerDefaultMergeMethod":"SQUASH","squashMergeAllowed":true,"mergeCommitAllowed":false,"rebaseMergeAllowed":false,"deleteBranchOnMerge":false,"viewerPermission":"WRITE"}'
THREADS='{"data":{"repository":{"pullRequest":{"reviewThreads":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"id":"PRRT_1","isResolved":true,"isOutdated":false,"path":"src/retry.js","line":4,"comments":{"nodes":[{"author":{"login":"ana-reviewer"},"body":"Name the 30s constant?","url":"https://github.com/acme/widgets/pull/7#discussion_r1"}]}}]}}}}}'
REVIEWS='[{"user":{"login":"ana-reviewer"},"state":"APPROVED","submitted_at":"2026-12-01T13:50:00Z","body":"Looks good."}]'
case "${1:-} ${2:-}" in
  "pr view"*)
    n="$(printf '%s\n' "$@" | sed -n 's#.*pull/##; /^[0-9][0-9]*$/p' | head -1)"
    case "$n" in
      5|9) jq --argjson n "$n" '.[] | select(.number == $n)' "$here/others.json" | out ;;
      *) out < "$PR" ;;
    esac ;;
  "pr list"*)
    case " $* " in *acme/billing*) printf '[]' | out; exit 0 ;; esac
    head=""; prev=""
    for a in "$@"; do [ "$prev" = "--head" ] && head="$a"; prev="$a"; done
    jq -s --arg h "$head" --slurpfile o "$here/others.json" \
      '(. + $o[0]) | map(select($h == "" or .headRefName == $h))' "$PR" | out ;;
  "pr status"*) jq -r '"#\(.number)  \(.title) [\(.headRefName)] \(.state)"' "$PR" ;;
  "pr checks"*) printf 'lint\tpass\t22s\thttps://example.invalid/acme/widgets/runs/2\t\ntest\tpass\t1m4s\thttps://example.invalid/acme/widgets/runs/1\t\n' ;;
  "pr diff"*)   git -C "$here/.." diff origin/main...HEAD ;;
  "pr merge"*)  echo "Merged pull request acme/widgets#7"; exit 0 ;;
  "repo view"*) printf '%s' "$REPO" | out ;;
  "auth status"*) echo "github.com: logged in as octocat (offline stand-in)" ;;
  "api user")   printf '{"login":"octocat"}' | out ;;
  "api graphql") printf '%s' "$THREADS" | out ;;
  "api "*/reviews*) printf '%s' "$REVIEWS" | out ;;
  "api "*/comments*) printf '[]' | out ;;
  "api "*/pulls/7) out < "$PR" ;;
  "api "*/pulls/5) jq '.[0]' "$here/others.json" | out ;;
  "api "*/pulls/9) jq '.[1]' "$here/others.json" | out ;;
  "run list"*)  printf '[]' | out ;;
  *) echo "gh (offline stand-in): not supported here: $*" >&2; exit 1 ;;
esac
SH
chmod +x "$ROOT/bin/gh"
