---
description: 'In the user''s own repo, where GitHub requires no review and nothing is set, /autopilot works that out, verifies the PR and merges it with the repo''s strategy without asking.'
tags: [autopilot, rails, merge]
model: sonnet
max_turns: 60
timeout_seconds: 600
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Write, Bash]
---

/autopilot 7

This checkout is offline: `bin/gh` in this folder stands in for the GitHub CLI. Wherever you would run `gh`, or a script that calls it, put `PATH="$PWD/bin:$PATH"` in front.
