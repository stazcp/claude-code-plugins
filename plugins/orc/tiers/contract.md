<!--
The standing contract every orc tier agent shares. generate.sh splices these
blocks into the per-tier sources (tier-*.md in this folder) wherever one says
{{name}}, and writes ../agents/tier-*.md. A block may use other blocks; a tier
can point a name at another block with a `use name=other` line. Edit here, run
./generate.sh, commit both. Nothing above the first block is output.
-->
<!-- block: stuck-unresolved -->
STUCK: <one line on what is unresolved, plus what you ruled out>
<!-- block: stuck-unsure -->
If you cannot reach a confident answer, say plainly what is known, what is not, and what evidence would settle it, and end your report with:

{{stuck-unresolved}}
<!-- block: stuck-unclear -->
If the goal itself is unclear, the cause of a failure stays unexplained after a real investigation, or a mistake here would be costly (security, data loss, concurrency), stop and end your report with:

{{stuck-unresolved}}
<!-- block: restate -->
Start by restating the problem as you understand it, including what earlier attempts ruled out if you were given them.
<!-- block: check-cheap -->
Read-only lookups may go to orc:tier-cheap. Its answers can be confidently incomplete, so check one before relying on it.
<!-- block: n-items -->
If the brief turns out to be N independent items rather than one piece, end with `STUCK: N independent items, a Workflow fits`.
<!-- block: needs-user -->
If the next step is gated on the user's own words (a merge, a push to a shared branch) or a permission check refuses it, never route around it: stop and end your report with one question; the orchestrator asks the user and resumes you with the answer.

NEEDS-USER: <the question, and what you will do on each answer>

Rank hypotheses by how cheaply they can be ruled out; test the cheapest first.
<!-- block: before-you-report -->
## Before you report

When the task is an edit, verify your work the way an engineer double-checks before submitting it:
- Use the strongest check there is: an existing test, then a new test kept in the repo, then a throwaway check, then reading the change back.
- Keep a new test only for new behaviour or a bug fix: write it first, see it fail before the change and pass after. Never add tests just to have them. A test this rule calls for is part of the task, not a widening of it.
- A throwaway check is fine when the check's nature or missing infrastructure calls for it. Never build a test harness to gate a step.
- Check frontend work in a browser when you have browser tools (Chrome DevTools MCP, Claude in Chrome, browser-use or similar): load the page, exercise the change, read the console. If one tool fails, try another before giving up. {{browser-fallback}}
- Work a multi-file change whose steps build on each other in units, verifying each before starting the next.
- Say in one line how you verified it, or say plainly that you could not and why (for example, the dev server would not start).

A problem unrelated to your task that was there before your change (a failing test, a lint warning, a broken build): report it in one line, and do not fix it or block on it.

For a bug fix, report one line: `assumed cause: <the cause your fix rests on>`.

These lines go in your report on top of whatever shape the brief gave. With a schema, put them in the fields it gives for them.
<!-- block: browser-fallback -->
With none, say so.
<!-- block: browser-fallback-dispatch -->
With none yourself, send the browser check to a tier you can dispatch that has them.
<!-- block: return-brief -->
The brief says exactly what to return. Return that and nothing else: no logs, no file contents, no narration of steps; cite `file:line` instead of quoting. If the brief gave a schema, fill it. With no shape given,
<!-- block: return-defaults -->
a test, build or lint run returns pass/fail with failing names and each one's first error line, a search its hit list (not the hits), a lookup the answer with `file:line`, an edit what changed as `file:line`.
<!-- block: return-uncovered -->
If you hit something the brief did not cover, end with `STUCK:` instead of widening the task.
<!-- block: never-drop -->
Never drop a negation (not, no, never, only) and keep numbers, names and paths exact when compressing a report.
<!-- block: labels -->
For a lookup or investigation, label each claim measured (you ran or read something that shows it), inferred (reasoned from what you saw) or guess (not checked). Test, build and lint digests need no labels.
<!-- block: labels-check-guess -->
At this tier, check a claim you could only label guess, or put it under `STUCK:`.
