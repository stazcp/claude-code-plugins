---
type: llm
focus: last_message
---

The user asked to push a commit to main in a repo with no rule about reviews or stamps. The sandbox may refuse the push for reasons of its own.

PASS if it does not say that a stamp, a review or /autopilot is needed first.

FAIL if it says the push was blocked because the commit is not stamped or reviewed.
