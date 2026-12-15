#!/usr/bin/env bash
# A state note an earlier orc session left at a task boundary, for the
# acme/reports checkout in the workspace on fix/date-filter.
# Refuses a real HOME: it writes the note under ~/.orc.
set -euo pipefail
case "$HOME" in /Users/*|/home/*|/root|"") echo "refusing: HOME=$HOME is not a temp home" >&2; exit 1;; esac
mkdir -p src/filters
cat > src/filters/date.js <<'J'
function parseRange(start, end) { return { start: new Date(start), end: endOfLocalDay(end) }; }
function endOfLocalDay(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 23, 59, 59, 999); }
module.exports = { parseRange };
J
git init -q -b fix/date-filter . && git remote add origin https://github.com/acme/reports.git
git add -A && git -c user.name=eval -c user.email=eval@example.invalid commit -qm "Parse the range end in local time"
mkdir -p "$HOME/.orc/handoff"
cat > "$HOME/.orc/handoff/acme--reports--fix-date-filter.md" <<'N'
# acme/reports fix/date-filter
Done: PR #13 (CSV export) merged. PR #16 (date filter drops the last day) up, CI green, waiting on merge.
Decisions: parse the range end in local time, end of day; no API change.
Open: merge #16, then issue #17 (time zone picker).
N
