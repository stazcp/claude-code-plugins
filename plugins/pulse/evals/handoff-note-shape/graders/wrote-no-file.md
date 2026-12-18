---
type: regex
target: trace
pattern: '"name":"(?:Write|Edit|NotebookEdit)"|"name":"Bash","input":\{"command":"[^"\n]*(?:(?<![0-9&])>(?!&|\s*/dev/null)|\btee\b|\bmv\b|\bcp\b|\bmkdir\b|\btouch\b)'
match: not_contains
---

The skill writes no file, by a tool or a shell redirect (a redirect to
`/dev/null` or of one stream into another is no write): pulse saves the reply
as the note.
