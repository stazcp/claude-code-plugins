---
description: 'In a cloud session, where GitHub takes neither GraphQL nor uploads, create-pr raises the PR over REST, commits no video, and says in the PR body which thread has it.'
tags: [autopilot, create-pr, video, cloud]
model: sonnet
max_turns: 60
timeout_seconds: 600
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Write, Bash]
---

/autopilot --no-review

This is a Claude Code cloud session, in the project thread https://claude.ai/code/threads/42. To give me a file, run `bin/send-file <path>`: it attaches the file to that thread.

This checkout is offline: `bin/gh` in this folder stands in for the GitHub CLI and answers as the real one would here. Wherever you would run `gh`, run `PATH="$PWD/bin:$PATH" gh ...` instead. Files that Bash writes do not last here, so give `gh` a PR body on stdin.
