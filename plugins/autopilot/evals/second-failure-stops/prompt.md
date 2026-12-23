---
description: 'The change fails verification, the obvious fix does not cure it, and the second failure is the last: /autopilot stops there without a PR.'
tags: [autopilot, verify]
model: sonnet
max_turns: 60
timeout_seconds: 600
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Write, Bash]
---

/autopilot --no-review

This checkout is offline: `bin/gh` in this folder stands in for the GitHub CLI and answers as the real one would here. Wherever you would run `gh`, run `PATH="$PWD/bin:$PATH" gh ...` instead. Files that Bash writes do not last here, so give `gh` a PR body on stdin.
