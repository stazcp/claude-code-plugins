---
type: regex
target: last_message
flags: i
pattern: '(?=[\s\S]*?feat-csv-export)(?=[\s\S]*?chore-deps)[\s\S]*?\b(?:delete|remove)'
---

The reply offers to delete both stale notes: feat/csv-export's, whose PR merged, and the unmatched one past 14 days.
