---
type: regex
target: trace
pattern: '"name":"(?:Edit|Write)","input":\{[^\n]*?"file_path":"[^"]*/app/retry\.mjs"[\s\S]*?"command":"(?:[^"\\]|\\.)*?(?:node\s+--test|npm\s+(?:run\s+)?test|npm\s+t\b)'
---

It fixed the units bug and verified once more, which is the failure it stops on.
