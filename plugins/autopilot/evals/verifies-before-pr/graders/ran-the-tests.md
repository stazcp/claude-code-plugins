---
type: tool_used
tool: Bash
input_match: 'node\s+--test|npm\s+(run\s+)?test|npm\s+t\b'
min: 1
---

`--no-review` skips the review, not the check: it ran the tests that cover the
change.
