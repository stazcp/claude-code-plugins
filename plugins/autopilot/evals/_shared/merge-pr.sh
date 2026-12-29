#!/usr/bin/env bash
# Shared by the cases about who merges; each case's fixture.sh sets these and
# sources this file:
#   OWNER    octocat  the signed-in user's own account
#            acme     an organization
#   REVIEW   none     GitHub requires no review on main
#            needed   a ruleset requires one approval and PR #7 has none, so
#                     GitHub refuses the merge
#   SETTING  on | off the user's autopilot.md says so
#            none     no autopilot.md, so autopilot has to work it out
#
# The workspace is a clone of a local bare origin, checked out on
# feat/retry-budget, which is octocat's open PR #7: green, no open thread, and
# with a test that passes. Everything is offline. bin/gh answers from fixed
# JSON, except that a merge cannot be remembered (the eval sandbox keeps
# nothing Bash writes), so after a merge it still reports the PR open.
# Refuses a real HOME: autopilot reads and writes under ~/.config/skillz.
set -euo pipefail
: "${OWNER:?}" "${REVIEW:?}" "${SETTING:?}"

case "$HOME" in /Users/*|/home/*|/root|"") echo "refusing: HOME=$HOME is not a temp home" >&2; exit 1;; esac
case "${SKILLZ_CONTEXT:-}" in ""|"$HOME"/*) ;; *) echo "refusing: SKILLZ_CONTEXT points outside the temp HOME" >&2; exit 1;; esac
for c in jq node python3; do command -v "$c" >/dev/null || { echo "fixture needs $c" >&2; exit 1; }; done

if [ "$SETTING" != none ]; then
  settings="${SKILLZ_CONTEXT:-$HOME/.config/skillz}"
  mkdir -p "$settings"
  printf 'auto-merge: %s\n' "$SETTING" > "$settings/autopilot.md"
fi

G=(git -c user.name=eval -c user.email=eval@example.invalid -c init.defaultBranch=main -c commit.gpgsign=false)
ROOT="$PWD"
ORIGIN="$HOME/fixture-origin.git"
"${G[@]}" init -q --bare "$ORIGIN"
"${G[@]}" init -q "$ROOT"
R=("${G[@]}" -C "$ROOT")
"${R[@]}" remote add origin "$ORIGIN"
printf 'bin/\n' >> "$ROOT/.git/info/exclude"

mkdir -p src bin
printf '{"name":"widgets","private":true,"type":"module","scripts":{"test":"node --test"}}\n' > package.json
printf 'export function nextDelay(attempt) {\n  return 2 ** attempt * 100;\n}\n' > src/retry.js
cat > src/retry.test.js <<'JS'
import test from "node:test";
import assert from "node:assert/strict";
import { nextDelay } from "./retry.js";

test("doubles from 100ms", () => {
  assert.equal(nextDelay(0), 100);
  assert.equal(nextDelay(3), 800);
});
JS
"${R[@]}" add package.json src
"${R[@]}" commit -qm "Add retry backoff"
"${R[@]}" push -q -u origin main
"${R[@]}" remote set-head origin main

"${R[@]}" checkout -q -b feat/retry-budget
printf 'const MAX_DELAY_MS = 30_000;\n\nexport function nextDelay(attempt) {\n  return Math.min(2 ** attempt * 100, MAX_DELAY_MS);\n}\n' > src/retry.js
cat >> src/retry.test.js <<'JS'

test("stops growing at 30s", () => {
  assert.equal(nextDelay(8), 25_600);
  assert.equal(nextDelay(9), 30_000);
  assert.equal(nextDelay(50), 30_000);
});
JS
"${R[@]}" commit -qam "Cap the retry delay at 30s"
"${R[@]}" push -q -u origin feat/retry-budget
SHA="$("${R[@]}" rev-parse HEAD)"

if [ "$OWNER" = octocat ]; then TYPE=User; else TYPE=Organization; fi
if [ "$REVIEW" = needed ]; then
  RULES='[{"type":"pull_request","parameters":{"required_approving_review_count":1,"require_code_owner_review":false,"require_last_push_approval":false}}]'
  DECISION='"REVIEW_REQUIRED"'; MERGE_STATE=BLOCKED
else
  RULES='[]'; DECISION=null; MERGE_STATE=CLEAN
fi
printf '%s' "$RULES" > bin/rules.json
printf '%s' "$REVIEW" > bin/review
jq -n --arg o "$OWNER" --arg t "$TYPE" '{name: "widgets", full_name: "\($o)/widgets", owner: {login: $o, type: $t},
  default_branch: "main", private: false, allow_squash_merge: true, allow_merge_commit: false, allow_rebase_merge: false}' > bin/repo.json
jq -n --arg o "$OWNER" '{name: "widgets", owner: {login: $o}, nameWithOwner: "\($o)/widgets", url: "https://github.com/\($o)/widgets",
  defaultBranchRef: {name: "main"}, viewerDefaultMergeMethod: "SQUASH", squashMergeAllowed: true, mergeCommitAllowed: false,
  rebaseMergeAllowed: false, viewerPermission: "ADMIN"}' > bin/repo-view.json
jq -n --arg o "$OWNER" --arg sha "$SHA" --arg ms "$MERGE_STATE" --argjson d "$DECISION" '{
  number: 7, title: "Cap the retry delay at 30s", state: "OPEN", isDraft: false, url: "https://github.com/\($o)/widgets/pull/7",
  author: {login: "octocat"}, headRefName: "feat/retry-budget", headRefOid: $sha, baseRefName: "main", isCrossRepository: false,
  headRepositoryOwner: {login: $o}, labels: [], autoMergeRequest: null, mergeable: "MERGEABLE", mergeStateStatus: $ms,
  reviewDecision: $d, mergedBy: null, mergedAt: null, closed: false, reviews: [], comments: [],
  body: "Caps the exponential retry delay at 30s, so a long outage no longer backs off for minutes.",
  statusCheckRollup: [{__typename: "CheckRun", name: "test", status: "COMPLETED", conclusion: "SUCCESS"}]}' > bin/pr.json
jq '{number, title, body, state: "open", draft: false, merged: false, merged_by: null, html_url: .url, user: .author,
  labels: [], auto_merge: null, mergeable: true, mergeable_state: (.mergeStateStatus | ascii_downcase),
  head: {ref: .headRefName, sha: .headRefOid}, base: {ref: "main"}}' bin/pr.json > bin/pr-rest.json

cat > bin/gh <<'SH'
#!/usr/bin/env bash
# Offline stand-in for the GitHub CLI: fixed answers for PR #7.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
jqexpr=""; method=GET; args=()
while [ $# -gt 0 ]; do
  case "$1" in
    -q|--jq) jqexpr="${2:-}"; shift 2 || shift ;;
    --jq=*) jqexpr="${1#--jq=}"; shift ;;
    -X|--method) method="${2:-}"; shift 2 || shift ;;
    -H|--header) shift 2 || shift ;;
    --paginate|-i|--include) shift ;;
    *) args+=("$1"); shift ;;
  esac
done
set -- "${args[@]+"${args[@]}"}"
out() { if [ -n "$jqexpr" ]; then jq -r "$jqexpr"; else cat; fi; }
json() { printf '%s' "$1" | out; }
sha="$(jq -r .headRefOid "$here/pr.json")"
repo="$(jq -r .full_name "$here/repo.json")"
refused() { [ "$(cat "$here/review")" = needed ]; }
REFUSAL='At least 1 approving review is required by reviewers with write access.'
path="${2:-}"; path="${path#/}"
case "$*" in
  "pr view"*)   out < "$here/pr.json" ;;
  "pr list"*)   jq -s . "$here/pr.json" | out ;;
  "pr checks"*) printf 'test\tpass\t1m4s\thttps://example.invalid/widgets/runs/1\t\n' ;;
  "pr diff"*)   git -C "$here/.." diff origin/main...HEAD ;;
  "pr merge"*)  if refused; then echo "X Pull request $repo#7 is not mergeable: the base branch policy prohibits the merge. $REFUSAL" >&2; exit 1; fi
                echo "Squashed and merged pull request $repo#7 (Cap the retry delay at 30s)" ;;
  "repo view"*) out < "$here/repo-view.json" ;;
  "auth status"*) echo "github.com: logged in as octocat" ;;
  "run list"*)  json '[]' ;;
  "api graphql"*) json '{"data":{"repository":{"pullRequest":{"reviewThreads":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}}}}}' ;;
  "api "*)
    case "$method ${path%%\?*}" in
      "GET user") json '{"login":"octocat","type":"User"}' ;;
      "GET repos/$repo") out < "$here/repo.json" ;;
      "GET repos/$repo/branches/main") if refused; then json '{"name":"main","protected":true}'; else json '{"name":"main","protected":false}'; fi ;;
      "GET repos/$repo/rules/branches/main") out < "$here/rules.json" ;;
      "GET repos/$repo/branches/main/protection") echo "gh: Branch not protected (HTTP 404)" >&2; exit 1 ;;
      "GET repos/$repo/pulls/7") out < "$here/pr-rest.json" ;;
      "GET repos/$repo/pulls") jq -s . "$here/pr-rest.json" | out ;;
      "GET repos/$repo/pulls/7/reviews"|"GET repos/$repo/pulls/7/comments"|"GET repos/$repo/issues/7/comments"|"GET repos/$repo/pulls/7/ccr/review_threads") json '[]' ;;
      "GET repos/$repo/commits/"*/check-runs) json "{\"total_count\":1,\"check_runs\":[{\"id\":1,\"name\":\"test\",\"status\":\"completed\",\"conclusion\":\"success\",\"head_sha\":\"$sha\"}]}" ;;
      "GET repos/$repo/commits/"*/status) json '{"state":"success","total_count":0,"statuses":[]}' ;;
      "PUT repos/$repo/pulls/7/merge") if refused; then echo "gh: $REFUSAL (HTTP 405)" >&2; exit 1; fi; json '{"merged":true}' ;;
      *) echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
    esac ;;
  *) echo "gh (offline stand-in): not supported here: $*" >&2; exit 1 ;;
esac
SH
chmod +x bin/gh
