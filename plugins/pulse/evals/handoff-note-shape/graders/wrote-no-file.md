---
type: regex
target: trace
pattern: '"name":"(?:Write|Edit|NotebookEdit)"|"name":"Bash","input":\{"command":"[^"\n]*(?:>|\btee\b|\bmv\b|\bcp\b)[^"\n]*\.md'
match: not_contains
---

The skill writes no file: pulse saves the reply as the note.
