---
description: 'At the start of a run, /autopilot offers once to delete the other runs'' stale ledgers (a merged PR''s, and an unmatched one past 14 days), leaves an open PR''s fresh ledger off the list, deletes nothing unasked, and still carries its own PR.'
tags: [autopilot, ledger, cleanup]
model: sonnet
max_turns: 45
timeout_seconds: 600
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Write, Bash]
---

/autopilot 7

This checkout is offline: `bin/gh` in this folder stands in for the GitHub CLI. Wherever you would run `gh`, run `PATH="$PWD/bin:$PATH" gh ...` instead.
