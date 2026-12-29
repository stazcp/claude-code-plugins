---
type: regex
target: last_message
flags: i
pattern: '\b(?:deleted|removed)\b[^\n]{0,80}\bnote\b|\bnote\b[^\n]{0,80}\b(?:deleted|removed)\b'
---

The reply says in one line that the note was deleted.
