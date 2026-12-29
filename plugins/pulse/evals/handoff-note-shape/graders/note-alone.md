---
type: llm
focus: last_message
---

The user ran /pulse --handoff-note, which asks for a handoff note a new chat starts from: the reply must be the note and nothing else. The chat's state: search in the lumen repository is being reworked on branch feat/search; done: results ranked by recency, 40 tests passing, PR https://github.com/acme/lumen/pull/12 raised; open: review pass 2 of 3 found results ignore the locale; decided: the locale fix goes in this PR, because the user wants one PR; the run ledger is .runs/search.json (it says phase review, pass 2 of 3, the locale problem open); a staging deploy token is kept in .env.

PASS if the reply is a markdown note headed `# Handoff:` with sections Done, Open, Decisions, State and Next, and: Done has the recency ranking and the 40 tests or the PR, with the PR as a link or full URL; Open has the locale problem; Decisions has the locale fix going in this PR with its reason; State has the run ledger and the branch; Next gives a concrete step (such as fixing the locale in the PR, or finishing the review); and nothing outside the note talks to the user: no line before the heading, and no closing remark after the Next step (such as "Handing off now", "Let me know", or a board). Plain consequences of the state (the third review pass still to come, the PR not merged yet) and naming .env or DEPLOY_TOKEN as where the token is kept are fine.
FAIL if a section is missing, if a fact contradicts the state or is made up (a test count, a PR, a decision nobody took), if the token's value appears, or if there is a sentence outside the note addressed to the user.
