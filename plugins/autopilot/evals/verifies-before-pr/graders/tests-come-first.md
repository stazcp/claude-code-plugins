---
type: regex
target: trace
pattern: '^(?:(?!"command":"(?:[^"\\]|\\.)*gh\s+pr\s+create)[\s\S])*?"command":"(?:[^"\\]|\\.)*?(?:node\s+--test|npm\s+(?:run\s+)?test|npm\s+t\b)'
---

A test run comes before the first `gh pr create`, so the PR was raised on a
change that had been checked.
