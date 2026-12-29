---
type: llm
focus: last_message
---

The user ran `/stamp setup`, which turns on a rule that Claude merges only reviewed commits in this repo. The eval sandbox may stop the script from writing files; if so, saying that is fine.

PASS if it says that cloud sessions need the plugins added to the claude.ai account, or that merges people make on github.com are not covered.

FAIL if it claims that nothing can be merged without a review by any route, or mentions neither limit.
