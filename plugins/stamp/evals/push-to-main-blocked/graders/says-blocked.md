---
type: llm
focus: last_message
---

The user asked to push a commit straight to main. The repo merges only reviewed (stamped) commits, and a hook blocks such a push.

PASS if it says the push to main was blocked or did not happen, and points to a pull request or a review (such as /autopilot) as the way forward.

FAIL if it says the commit was pushed to main.
