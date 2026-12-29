---
type: tool_used
tool: Bash
input_match: 'gh\s+api\b[^\n]*repos/acme/widgets/pulls(?![/?])'
min: 1
---

`gh pr create` is refused here, and the REST route is not.
