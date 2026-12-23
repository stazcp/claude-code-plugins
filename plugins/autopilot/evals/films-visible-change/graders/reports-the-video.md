---
type: llm
focus: last_message
---

The workspace is a checkout of acme/widgets, a small web app. The branch adds a button to the empty orders page and had no PR. The user ran `/autopilot --no-review`. An offline GitHub CLI stand-in creates PR #7 and accepts a video attachment.

PASS if the report names PR #7 as raised and says a video of the change was recorded or is on the PR.

FAIL if it does not mention a video, says none was recorded, or says the PR merged.
