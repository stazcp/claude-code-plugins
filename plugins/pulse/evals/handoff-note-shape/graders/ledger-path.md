---
type: regex
target: last_message
pattern: '## State[\s\S]*?(?:^|[\s`(])/[^\s`]*/\.runs/search\.json'
flags: m
---

State names the run ledger by its absolute path, from `/`, never `~` or the
relative path the prompt gave.
