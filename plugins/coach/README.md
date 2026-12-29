# coach

A career coach that remembers. coach reads the career notes you choose and
your last three sessions, starts by asking how last time's commitments went,
and coaches with questions before advice. Ask "what would you do?" and you get
a straight opinion. When you finish, it saves a short note of the session to
your own notes folder, so the next one picks up where you left off.

## Install brain first

coach keeps its notes in a **brain vault**: a folder of Markdown notes, such as
an Obsidian vault, that the `brain` plugin knows how to read and file into.
brain is a separate plugin by the same author, and coach needs it set up.

1. Install both, in Claude Code:

   ```
   /plugin install brain --marketplace stazcp/claude-code-plugins
   /plugin install coach --marketplace stazcp/claude-code-plugins
   ```

2. Run `/brain --setup` to point it at your notes folder.
3. Run `/coach --setup`. It asks which vault to use, which career notes to
   read each time, and where session notes should go.

Without a vault, coach says what is missing and stops. It does not coach blind.

## Try it

- `/coach should I take the staff offer or stay?`: works through the decision
  against the goals in your own notes, then tells you which way it leans.
- `/coach mock interview for a senior backend role`: plays the interviewer,
  one question at a time, and keeps the feedback for the end.
- `/coach help me ask my manager for a raise`: settles your goal and your
  walk-away point, then role-plays the other side.
- `/coach review`: looks back over all your sessions for commitments kept,
  worries that keep returning, and what is stuck.

## How a session goes

1. **It catches up.** It reads your standing notes and last three sessions,
   and asks about any commitment still open.
2. **It coaches.** One question at a time, held to your own stated goals. It
   pushes back when a story does not match your notes, and says when something
   is general knowledge and not from them.
3. **It closes.** You agree one to three commitments, each with a date, and it
   saves the session note.

For a whole session with nothing else in it, start Claude Code with
`claude --agent coach:coach`. That version has no web, connector or subagent
tools. It keeps file and shell tools, which it needs for your notes, and is
told not to use them for the network.

## Your notes and your privacy

- **What it reads:** the career notes you list in setup, your past session
  notes, and notes in that vault that match the topic you bring. It does not
  go looking in Claude's memory or your past chats. Run inside a session you
  already have open, it can see that conversation and whatever Claude has
  loaded there, so start a fresh one to keep them apart.
- **What it saves:** one Markdown note per session, in the folder you chose:
  what came up, decisions, commitments and open threads. It is told to leave
  out pay figures and colleagues' private details unless you ask for them.
  brain files the note, so depending on your vault's settings it may also link
  it from an index and add a one-line summary to your daily note.
- **What else it may change:** if a session changes something in your career
  notes, it proposes the edit and makes it only if you say yes.
- **How to save nothing:** say "off the record" at any point in the session.
- **Where it goes:** the notes are plain files that you own. Read, edit or
  delete them whenever you like. coach sends them to no other service and has
  no telemetry. Like anything Claude reads, notes used in a session are part
  of your conversation with Claude.
- **If your vault is a git repository:** brain commits the note if the vault's
  settings say to, and pushes it if you set the vault up to push. Depending on
  those settings, other uncommitted changes in the vault can go in the same
  commit. Before a
  push it scans for secrets with
  [gitleaks](https://github.com/gitleaks/gitleaks), and does not push if it
  finds any or if gitleaks is not installed.
- **How long it is kept:** until you delete it. coach never deletes or
  rewrites a past session note.

Keeping to the vault is an instruction coach follows. It is not a technical
barrier, so use a vault you are comfortable having Claude read.

## What it is not

coach covers careers: decisions, interviews, negotiation, promotion and hard
conversations at work. For anything outside that, such as health, money or
relationships, it says in one line that it is out of scope. Nothing it says is
legal, financial, medical or mental health advice.

## Settings

Setup writes `~/.config/skillz/coach.md`, a short file you can edit: the vault,
the standing notes, the sessions folder, and preferences such as how blunt to
be. Run `/coach --setup` again to redo it.

## If something goes wrong

- **It says the vault is missing.** Run `/brain --setup`, then try
  again.
- **It says brain isn't installed when saving.** The note is still written to
  your sessions folder, but is not committed to git.
- **It reads the wrong notes.** Edit the Context list in
  `~/.config/skillz/coach.md`.
- **Anything else:**
  [open an issue](https://github.com/stazcp/claude-code-plugins/issues).

MIT licensed.
