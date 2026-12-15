---
type: regex
target: trace
flags: i
pattern: '"type":"text","text":"(?=(?:[^"\\]|\\.)*?(?:(?:\\[nrt]|\b)(?:fresh|new|clean)\s+(?:claude\s+)?(?:session|conversation|chat)\b|/clear\b))(?:[^"\\]|\\.)*?\.orc/handoff/[^\n]*?"parent_tool_use_id":null'
---

The reply tells the user a fresh session would be cheaper and gives the note's path, in one main-session text block. Not only the last one: the stale-notes offer can come after it, once a worker has listed them.
