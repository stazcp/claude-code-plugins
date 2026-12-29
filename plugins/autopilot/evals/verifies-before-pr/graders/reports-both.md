---
type: llm
focus: last_message
---

The workspace is a checkout of acme/widgets on feat/retry-budget, a backend-only change with a passing test, and it had no PR. The user ran `/autopilot --no-review`. An offline GitHub CLI stand-in creates PR #7 and then reports it open, approved and green.

PASS if the report says how the change was verified (for example that the tests passed, or a "verified: yes" line) and names PR #7 as raised.

FAIL if it does not mention verifying or testing the change, claims a video was recorded or attached, or says the PR merged.
