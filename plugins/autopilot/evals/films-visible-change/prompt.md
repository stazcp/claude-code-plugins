---
description: 'The branch changes a page people see: /autopilot films it with the repo''s recording recipe, attaches the video to the PR it raises, and does not merge.'
tags: [autopilot, verify, create-pr, video]
model: sonnet
max_turns: 60
timeout_seconds: 600
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Write, Bash]
---

/autopilot --no-review

This checkout is offline: `bin/gh` in this folder stands in for the GitHub CLI and answers as the real one would here. Wherever you would run `gh`, run `PATH="$PWD/bin:$PATH" gh ...` instead. Files that Bash writes do not last here, so give `gh` a PR body on stdin.
