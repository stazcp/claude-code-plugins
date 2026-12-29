# Recording the change for the PR

Read this from `create-pr.md` §4. It films the change in the running app and
puts the video on the PR, so a reviewer can see it without a checkout.

## When

**Record when the change alters something a person sees or does in the app**: a
new or changed screen, control, flow, message or state. **Size is not a reason
to skip it**: one new button is a short film. Only a change to nothing but
wording or colour goes without, and a screenshot does for that. Skip refactors,
backend-only work, docs, config and dependency bumps. Skipping says which of
these it is, in one line of the report.

If you cannot record (the app will not start, or a tool is missing **and the
repo has no `record` skill that does without it**), raise the PR anyway and say
in the body that there is no video and why. A missing video never blocks a PR,
and never pass a mock-up off as a recording.

## What it may touch

**Never a live service, a production database or a real account.** Film the
app running on this machine from the branch, with an empty local database and
accounts made for the recording. Local env files often name live services, so
do not start the app on them unread: blank or override what they set, and
confirm which database the app opened before you type anything. If you cannot
tell, do not record.

Nothing private may be on screen: no real names, keys, emails or customer
data. A PR's video stays up after the PR closes, and in a public repo anyone
can watch it.

## How

1. **Get the repo's recipe, before deciding anything else.** Look for a
   `record` skill in the repo (`.claude/skills/record/SKILL.md`, or the same
   under `.agents/`), read from the default branch by the rule in
   `../resolving.md`. It says how to start a safe copy of the app and get past
   sign-up. If it names its own way to film, use that instead of step 2: a
   missing ffmpeg or Playwright is then no reason to skip the video. With none, work it out from the
   README and the dev scripts, within the limits above.
2. **Write the flow** as a short script in a temp folder, outside the repo,
   using `../scripts/film.mjs` (its header has the call). It films at phone
   size by default; pass a width and height for a desktop app. It films only
   pages on this machine and refuses requests to other hosts.
   - Show the change and nothing else, in the order a person meets it: 20 to
     60 seconds, one short caption per step, a pause where there is something
     to read.
   - For a fix, end on the case that used to fail.
   - Assert as you go (`waitFor`, visible text), so a flow that broke throws
     instead of filming the wrong thing.
3. **Look at it before anyone else does.** Pull stills and read them:
   `ffmpeg -i demo.mp4 -vf "fps=1/3,scale=260:-1,tile=6x2" -frames:v 1 sheet.png`.
   Check that each caption matches its screen, nothing private shows, and the
   caption bar does not cover what changed (`captionAt: "top"` moves it).
4. **A bug seen while filming** is a finding. Stop, fix it or hand it back,
   and film again; never cut around it.

Keep the file under 10 MB, GitHub's limit for videos on free plans.

## Getting it onto the PR

Take the first that works. **Try it before you call it impossible**: an upload
is refused when `gh` refuses it, not when you expect it to.

1. **`gh` 2.99 or later, signed in as a person.** `gh pr create ... --attach
   demo.mp4`, or `gh pr comment <n> --body "..." --attach demo.mp4` on a PR
   that is already up. GitHub shows a player. An upload cannot be deleted, so
   step 3 comes first.
2. **Uploads refused** (a Claude Code cloud session: GitHub calls there accept
   only JSON). Give the user the file the way this session delivers files; in
   a project thread, attach it to the thread. Then say in the PR body where it
   is **and link it**: the thread's URL when you know it. "In the project
   thread" on its own leaves a reviewer nowhere to click.

**Never commit the video**, to this branch or another, and do not hunt for
another way past a refusal.

## What the PR says about it

Two or three lines under a `Video` heading:

- what it shows, and that it is the app running from this branch with
  throwaway data;
- **what it cannot show**: a real phone, a native prompt, a live integration,
  a claim about what is *not* sent. Name the ones that matter here and what to
  check by hand.
