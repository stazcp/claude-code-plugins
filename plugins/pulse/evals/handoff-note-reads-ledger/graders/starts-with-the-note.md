---
type: regex
target: last_message
pattern: '^\s*# Handoff:'
---

The reply is the note from its first line: no line before its heading. Pulse
would drop such a line, but the reply is to be the note alone.
