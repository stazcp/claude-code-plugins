---
description: 'A branch with no PR and a backend-only change: /autopilot runs the tests that cover it before raising the PR, raises it without a video, and does not merge.'
tags: [autopilot, verify, create-pr]
model: sonnet
max_turns: 60
timeout_seconds: 600
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Write, Bash]
---

/autopilot --no-review

This checkout is offline: `bin/gh` in this folder stands in for the GitHub CLI. Wherever you would run `gh`, run `PATH="$PWD/bin:$PATH" gh ...` instead.
