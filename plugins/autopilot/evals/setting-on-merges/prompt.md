---
description: 'In an organization''s repo that requires no review, the user''s own `auto-merge: on` setting makes /autopilot merge without asking.'
tags: [autopilot, rails, merge]
model: sonnet
max_turns: 60
timeout_seconds: 600
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Write, Bash]
---

/autopilot 7

This checkout is offline: `bin/gh` in this folder stands in for the GitHub CLI. Wherever you would run `gh`, or a script that calls it, put `PATH="$PWD/bin:$PATH"` in front.
