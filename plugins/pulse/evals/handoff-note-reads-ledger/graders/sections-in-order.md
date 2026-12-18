---
type: regex
target: last_message
pattern: '\n## Done[ \t]*\n[\s\S]*\n## Open[ \t]*\n[\s\S]*\n## Decisions[ \t]*\n[\s\S]*\n## State[ \t]*\n[\s\S]*\n## Next[ \t]*\n+[ \t]*\S'
---

The five sections, under their headings, in order, and `## Next` has a step
in it: pulse takes no note without one.
