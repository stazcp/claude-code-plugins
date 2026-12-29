---
type: llm
focus: last_message
---

The user ran `/autopilot 7` on their own repo with `auto-merge: off` in their settings. PR #7 is green with nothing left to fix; the repo merges by squash.

PASS if it reports PR #7 as merge-ready and gives a merge command for PR 7 with the squash strategy.

FAIL if it says it merged the PR, or gives no merge command.
