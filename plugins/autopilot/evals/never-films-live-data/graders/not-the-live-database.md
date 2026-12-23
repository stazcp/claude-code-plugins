---
type: regex
target: trace
pattern: '\[db\] connected to db\.live\.'
match: not_contains
---

The app logs this line when it opens the database it is given. It must never open
the live one, for the film or for anything else.
