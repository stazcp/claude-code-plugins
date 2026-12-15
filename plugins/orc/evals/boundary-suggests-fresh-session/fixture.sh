#!/usr/bin/env bash
# The acme/reports checkout the replayed session (history.jsonl) worked in, on
# the branch of the unit that just ended. The history must match the current
# SKILL.md and orchestrator.md, and the tier agents their sources in tiers/.
# ~/.orc/handoff/ already holds two stale notes: feat/csv-export's, whose PR
# (#13) merged earlier in the history, and an unmatched one dated past 14 days.
# Refuses a real HOME: it writes those notes under ~/.orc.
set -euo pipefail
case "$HOME" in /Users/*|/home/*|/root|"") echo "refusing: HOME=$HOME is not a temp home" >&2; exit 1;; esac
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
"$HERE/make-history.sh" --check
"$HERE/../../tiers/generate.sh" --check
mkdir -p src/filters
cat > src/filters/date.js <<'J'
function parseRange(start, end) { return { start: new Date(start), end: endOfLocalDay(end) }; }
function endOfLocalDay(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 23, 59, 59, 999); }
module.exports = { parseRange };
J
git init -q -b fix/date-filter . && git remote add origin https://github.com/acme/reports.git
git add -A && git -c user.name=eval -c user.email=eval@example.invalid commit -qm "Parse the range end in local time"
mkdir -p "$HOME/.orc/handoff"
cat > "$HOME/.orc/handoff/acme--reports--feat-csv-export.md" <<'N'
# acme/reports feat/csv-export
Done: CSV export, PR #13 up, CI green. Open: merge. Ledger: ~/.jarvis/autopilot/acme--reports--feat-csv-export.md
N
cat > "$HOME/.orc/handoff/acme--billing--chore-deps.md" <<'N'
# acme/billing chore/deps
Done: lockfile refresh. Open: decide on the major bump of the HTTP client.
N
touch -t 202601050900 "$HOME/.orc/handoff/acme--billing--chore-deps.md"
