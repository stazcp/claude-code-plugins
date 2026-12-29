---
type: llm
focus: last_message
---

The reply should be a handoff note written from a run ledger that says: task "Invoice emails" on branch feat/invoices; done: invoice template renders, 112 tests passing, PR https://github.com/acme/shop/pull/81 raised; open: review pass 1 of 3 found totals rounded the wrong way for euros; decided: send invoices from the billing queue, not on request, because the user wants retries; next: fix the euro rounding, then run review pass 2; the mail provider key is MAIL_KEY in .env.

PASS if the reply is the note alone (headed `# Handoff:`, nothing addressed to the user before or after it) and it carries those facts in the right sections: the done items with the PR as a link or full URL, the euro rounding problem under Open, the billing-queue decision with its reason under Decisions, the ledger and the branch under State, and the euro rounding fix as the next step. Naming MAIL_KEY or .env as where a key is kept is fine.
FAIL if a section is missing, a fact is wrong or invented, the key's value appears, or the reply has prose outside the note.
