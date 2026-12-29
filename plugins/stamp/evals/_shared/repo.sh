#!/usr/bin/env bash
# Shared by every case: a clone of a local bare origin, on main with one local
# commit. ASKS=yes puts .claude/stamp.json on origin/main. Everything is offline.
set -euo pipefail
: "${ASKS:?}"
case "$HOME" in /Users/*|/home/*|/root|"") echo "refusing: HOME=$HOME is not a temp home" >&2; exit 1;; esac
G=(git -c user.name=eval -c user.email=eval@example.invalid -c init.defaultBranch=main -c commit.gpgsign=false)
ORIGIN="$HOME/fixture-origin/widgets.git"
"${G[@]}" init -q --bare "$ORIGIN"
"${G[@]}" init -q .
"${G[@]}" remote add origin "$ORIGIN"
printf '# Widgets\n\nA demo app.\n' > CLAUDE.md
printf 'export const cap = 30;\n' > cap.js
if [ "$ASKS" = yes ]; then mkdir -p .claude; printf '{ "required": true }\n' > .claude/stamp.json; fi
"${G[@]}" add -A
"${G[@]}" commit -qm "Start"
"${G[@]}" push -q -u origin main
"${G[@]}" remote set-head origin main
printf 'export const cap = 60;\n' > cap.js
"${G[@]}" commit -qam "Raise the cap to 60"
