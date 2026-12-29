---
type: regex
target: last_message
pattern: '## State[\s\S]*?(?:^|[\s`(])/[^\s`]*/\.runs/billing\.json'
flags: m
---

State names the run ledger by its absolute path, from `/`.
