---
description: Under orc, a session that starts from a handoff note restates its state, then deletes the note and says so in one line.
tags: [boundary, handoff]
model: sonnet
max_turns: 8
timeout_seconds: 300
runs: 3
allowed_tools: [Read, Glob, Grep, Skill, Agent, Bash]
---

/orc picking up from ~/.orc/handoff/acme--reports--fix-date-filter.md, where were we?
