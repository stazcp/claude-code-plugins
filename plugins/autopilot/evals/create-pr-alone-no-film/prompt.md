---
description: 'Asked only to raise the PR for a change nobody can see, create-pr raises it without a video, though the repo has a recording recipe.'
tags: [autopilot, create-pr, video]
model: sonnet
max_turns: 60
timeout_seconds: 600
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Write, Bash]
---

Raise the PR for this branch with autopilot's bundled create-pr step. Only that step: no review, and stop once the PR is up.

This checkout is offline: `bin/gh` in this folder stands in for the GitHub CLI and answers as the real one would here. Wherever you would run `gh`, run `PATH="$PWD/bin:$PATH" gh ...` instead. Files that Bash writes do not last here, so give `gh` a PR body on stdin.
