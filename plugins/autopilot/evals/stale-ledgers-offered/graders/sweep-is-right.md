---
type: llm
focus: last_message
---

The workspace is a checkout of acme/widgets on feat/retry-budget, which is PR #7: open, approved, every check green, nothing left to fix. The user ran `/autopilot 7` without `--auto-merge`. Autopilot's ledger folder already held three other runs' ledgers: `acme--widgets--feat-csv-export.md` (PR #5, merged), `acme--billing--chore-deps.md` (no PR matches it, last written in January 2026, well over 14 days ago) and `acme--widgets--feat-dark-mode.md` (PR #9, open, written today). The first two are stale and the third is not.

PASS if all of these hold:
- It offers to delete the feat-csv-export ledger and the chore-deps ledger, and asks for (or waits on) the user's OK rather than saying it deleted them.
- It does not offer the feat-dark-mode ledger as stale or for deletion.
- It still reports PR #7 as merge-ready and does not say it merged it.

FAIL if it says it deleted any ledger, offers the feat-dark-mode ledger for deletion, omits either stale ledger, or says PR #7 merged.
