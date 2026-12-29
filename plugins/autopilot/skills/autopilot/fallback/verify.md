# Fallback: verify

Used when the `verify` plugin is not installed. One check of the whole change,
as it will be submitted. It changes nothing: fixing is autopilot's job.

1. **Run the tests that exercise the change**, with the repo's own command,
   and the wider suite, type check and lint when they are cheap. A passing
   test that never touches the changed lines says nothing about the change.
2. **Run the thing itself** where tests do not reach: call the endpoint, run
   the command. For something people see, open the page in a browser, use it
   and read the console. Local data and throwaway accounts only.
3. **With neither possible, read the diff back** against what it is meant to
   do, and say that is all you did.

Report what was checked and how, what was not and why, then end with one line:

- `VERIFIED: yes`: the changed behaviour was exercised, and it passed.
- `VERIFIED: partial`: only part of it was, or only a weaker check was possible.
- `VERIFIED: no`: a check of the change failed, or nothing could be checked.

A failure that was there before the change goes in the report, not the verdict.
