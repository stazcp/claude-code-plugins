# pulse

Where your work stands, at a glance. Two parts in one plugin:

- **The board.** `/pulse` prints a compact markdown status board in the chat
  for multi-step work: the queue of units, the steps of the active one, and
  the one decision that needs you. Say "status" or "where are we" and it
  prints too, and it reprints on its own when something changes (a step
  finishes or fails, a PR is raised or merged). `✔` only for what it saw
  pass, no prose above the board beyond a one- or two-sentence summary under
  its title, and detail only when you ask for a row. Finished units stay in
  the queue as `✔` rows with their end state; on a long queue they collapse
  into one `✔ +N done` row.
- **The cockpit.** A mod that shows where a chat stands without asking the
  model: a row above the prompt that is always current, a pane that opens on
  its own (the board, its question's answers to press, the agents out, the
  worktrees in use, every chat, to switch this terminal to, and a handoff
  to a new chat with one key), and one record per chat on disk for a
  tool outside the conversation.

```
◆ lumen  Search rework  ✔3 ▶1 ✖1  needs you: Fix locale here or later?
```

The board works on its own. Where the cockpit cannot run (a Claude Code
older than 2.1.332, where it stays off, or managed settings that keep a user
plugin's hooks from running), `/pulse` prints the board in the chat, as it
always has. A pane flag then reaches the skill, which says in one line that
the pane is not running: `--open` and `--all` print the board under that
line, `--hide`, `--min`, `--switch`, `--tab`, `--copy`, `--new` and `--handoff` print the line alone, and
`--answer` is taken as your answer to the board's question.

## Example prompts

- "Where are we?" in the middle of a long task: pulse prints the board, with
  what is done, what is running, and the one decision that needs you.
- `/pulse --open`: the pane opens with the board, the agents out and the
  worktrees in use. Press an answer's digit to answer the board's question.
- `/pulse --handoff` when a chat has grown long: the model writes a note of
  what is done, open and next, and a new chat starts here pointing to it.

## Commands

| | |
|---|---|
| `/pulse` | Print the board, or print it afresh |
| `/pulse -r`, `/pulse --refresh` | The same: read the state again and print the board |
| `/pulse --open` | Show the pane whole (it opens on its own once per chat) |
| `/pulse --min` | Minimize the pane (`--minimize` too) |
| `/pulse --hide` | Hide the pane; the row above the prompt comes back |
| `/pulse --all` | Show every chat in the pane; again for this chat's board |
| `/pulse --switch <n or id>` | Resume another chat of this project in this terminal, by its number in the all-chats view or its id; asks first where it would end something |
| `/pulse --tab <n or id>` | Open another project's chat in a new tab of this terminal (cmux), resumed in its own folder; asks first where it would end something |
| `/pulse --copy <n or id>` | Copy another project's chat's resume command (`cd '<folder>' && claude --resume <id>`) to the clipboard, where the pane shows one for it; nothing is switched, opened or ended |
| `/pulse --new` | Start a new chat in this terminal; asks first while this one has work running |
| `/pulse --handoff` | Hand off: the model writes this chat's note, then a new chat starts here with a starter prompt that points to it; asks first while this one has work running |
| `/pulse --answer <n>` | Send one of the answers the board's question offers, by its number or its words |
| `/cockpit`, `/pulse-live` | The pane's old names, kept for one release: show, then minimize, then hide; `/cockpit answer <n>` |

The cockpit answers the pane's flags itself, before the skill runs: they act
at once, cost no model turn, and never print a board. `--handoff` is the one
that costs a turn: the one that writes the note. `/pulse` can't be the
mod's own command, since the skill holds that name, so the mod hooks the
skill's run: a line that is exactly one flag (with its answer, for
`--answer`) is the pane's, and everything else after `/pulse` goes to the
skill. A flag with anything else after it is told how the flags go.

## The board

The board, the rules it keeps and the file it is kept in are in
[SKILL.md](skills/pulse/SKILL.md). The board is also written to a file of
the chat's own, `pulse/<session id>.json` under `$TMPDIR` when that folder is
yours alone, else under `${XDG_CACHE_HOME:-$HOME/.cache}`. Only the main
conversation writes it, in one Bash call; where that call is refused, pulse
prints the board and skips the file. While the cockpit's pane is on screen
the board is in it, so the chat gets one line in its place (title, symbols
counted, the question) unless you ask to see the board there.

## The row

One row above the prompt, drawn from the record as last written.

With a board (`/pulse` has printed one in this chat):

```
◆ lumen  Search rework  ✔2 ▶1 ✖1 ·1  12m old  needs you: Fix locale here or later?  /pulse --open to answer
```

- the product, and the chat's name if you have set one with `/rename`, else
  the board's title, unless it only repeats the product. The name is read
  afresh at every write, so a rename shows from the next turn start or end;
- the board's symbols counted: over the steps table when the board has one
  (the work in hand), over the queue when it does not;
- `12m old`, only when the board lags: it was written a minute or more before
  the record's other facts were read, so it may no longer be true. The age is
  `updatedAt` less `board.writtenAt`;
- the board's question while it is still open (below), which is what is
  cut first when the row runs out of room;
- `/pulse --open to answer`, when the question has answers to pick from and
  the row has the room left;
- `ctx 42%  ~$1.87` last: the session's context window fill and what it has
  cost so far, as Claude Code itself counts them (the status line's figures,
  from `$.session.usage()`). The cost is Claude Code's own estimate, not the
  bill, so it carries a `~`; on a subscription, usage inside the plan is not
  billed in dollars. The fill turns the warning colour at 80% and the error
  colour at 95%. Either is left out while Claude Code has no figure for it
  (no fill before the first response, no cost where the host keeps none).
  It is cut before the question when the row runs out of room.

With no board (pulse has not printed one in this chat):

```
◆ lumen  feat/search  #12 ✔2/3  idle  1 agent out  ctx 42%  ~$1.87
◆ scratch  idle
```

- the branch, and its PR with the checks passed over the checks counted, or
  how the PR ended once it is no longer open;
- `working` while a turn runs, otherwise how the last one ended: `idle`,
  `aborted`, `error` or `refusal`;
- agents still out, as of the last turn end;
- the context fill and the cost, as above.

Whatever the record lacks is left out, so outside git the row is the folder
and the turn. The row is always one row, cut to the width it has.

While the pane is up the row is not drawn: the pane has all of it, and
nothing is on screen twice. That holds for a pane behind another pane's tab
too, which `/pulse --open` brings back to the front. It is this plugin's own row. Another mod's row,
such as [orc-ledger](https://github.com/stazcp/claude-code-plugins/tree/main/plugins/orc-ledger)'s, is drawn with it: neither takes the
other's place. A chat begun with `/clear`, or picked up with `/resume` inside
a running session, has no row until its first turn starts, and a hosted
session has none at all.

## The pane

The pane opens on its own once per chat (below), and `/pulse --open`,
`--min` and `--hide` show it whole, minimize it and hide it. `/cockpit`
(its command in 0.8.x) and `/pulse-live` (before 0.8.0) still work for one
release: each shows it, then minimizes it, then hides it. Beside the
transcript, where there is room, it is the whole board,
with what the chat has going on around it:

```
 ◆ lumen  Search rework  ctx ▰▰▰▱▱▱▱▱ 42% · ~$1.87  r: ↻  h: ↪  a: all  m: −
feat/search │ 2 changed │ 2 ahead │ #12 ✔2/3
Reworking search: the parser is in review and the locale fix waits on you.
─ Agents ─────────────────────────────────────────────────────── ▶2 ◆1 ✔4 ─
▶ tier-max         4m   Review the parser        Bash git diff --stat
▶ tier-fast        1m   Find the locale code     Grep toLocale
◆ general-purpose  30s  Write tests for filters
─ Workflows ─────────────────────────────────────────────────────────────────
▶ review-changes   12 agents · 9 done                                      4m
▶ migrate-imports  100 agents · 61 done · ✖2                              11m
    ✖ agent 37  failed                                                 1m ago
✔ eval-sweep       8 agents                                       done 2m ago
                                                              +3 earlier runs
─ Worktrees ─────────────────────────────────────────────────────────────────
lumen-wt      feat/search   2 changed
lumen-parser  agent/parser  1 changed
─ Queue ─────────────────────────────────────────────────────────────────────
◆ Search   needs you  #12
· Filters  queued     #13
· Sorting  queued     #14
· Paging   queued     #15
─ Steps ─────────────────────────────────────────────────────────────────────
✔ build   done
✔ tests   40 passing
✖ review  results ignore the locale
▶ PR      being raised
· merge   —
╭───────────────────────────────────────────────────────────────────────────╮
│ Needs you: Fix locale here or later?                                      │
│ 1: here  2: later                                                         │
╰───────────────────────────────────────────────────────────────────────────╯
```

Top to bottom: the product and title on a band of their own, tinted with
your theme's fill for your prompts so it reads in light and dark, with the
context fill and cost at its right, where nothing else moves them, then the
pane's `r`, `a` and `m` controls; then a strip of what code read for free; then
the board's summary, in at most two lines; then the agents, the workflow
runs and the worktrees (below); then the queue and the steps as pulse printed them, each
under a labelled rule; and the question, framed in the warning colour with
its answers. A part with nothing to show is left out: no summary on a board
from before pulse 0.8.0, no agents section with none out or failed, no
workflows section with no run running or ended in the last five minutes, and no worktrees
section while there is only one worktree, almost always the chat's own,
which the strip already describes.

**Agents.** The chat's subagents and teammates as the engine lists them,
nested ones (an agent's own subagents) included, counted at the right of
the rule by how they stand: `▶` pending or running, `◆` waiting on you, `✔`
completed and `✖` failed, for as long as the engine keeps a finished one
listed. Up to three out, each has a row: pending (`·`), running (`▶`) or
waiting (`◆`), its type without its plugin (`tier-max` for
`orc:tier-max`), its latest progress summary or else the task it was given,
how long it has been out, and the tool it last called, short (`Bash` and a
command's first words, `Read` and a file's name, `Grep` and its pattern); a
failed one (`✖`) has a row under them too, two at most. A completed agent
has no row. Past three out, a swarm folds: a line per type, the most out
first (`▶ tier-fast  ×40 · ✔58 ✖2`, with how many of that type finished and
failed), three at most and a `+N more out` line for the rest, and only the
agents in trouble, waiting on you and then failed, keep a row, two at most.
While the whole board is on screen,
the pane looks at the agents every 3 seconds and reads a running agent's
newest few messages for its latest tool at most once every 5 seconds; it
hears no tool call for this, so a web fetch's move to the background and a
tool's live output are left as they were. With the section up, the strip
no longer counts the agents out.

**Workflows.** The workflow runs this chat started, which the engine lists
nowhere: the mod counts them from the Workflow call, each of its agents'
spawns and turn ends, and the session's background work at each turn's end
(or the run's own notice, which also says it failed or was stopped). A line
per run, its name, the agents its script started, how many are done (shown
once any agent's end has been seen; until then, or on an engine that never
says, `N agents · running` until the run ends) and how many failed (`✖2`),
and how long it has run, or how long ago it ended. An agent seen to fail
gets a row under its run, by its place in the run, two at most. A run that
ended stays for five minutes, then folds into `+N earlier runs`. Running
runs come first, the newest first, and three runs at most have a line;
more running ones are counted as `+N more running`. The mod only knows of
runs started while it ran. Each section is capped like this, so a swarm
never pushes the board's own queue and steps off the pane.

**Worktrees.** The chat's own project root, then each agent's folder, one
row per worktree (two agents in one worktree are one row): the folder's
name, its branch, and its changed files, from one `git status` each, with
the same 3-second limit as the record's. They are read when the pane opens,
at every turn end and when the agents out change, not on every look. The fill is a meter
in any pane 30 cells wide or more (green, then the warning colour from 80%
and the error one from 95%, as the figure is), and `ctx 42%` alone in a
narrower one. Where the band is short of room the title is cut first and the
control shortens to `m: −` (`m: +` minimized), and the meter stays whole.
A strip too long for one line wraps between its facts, so no `│` ends or
starts a line, and a fact too long for a line of its own, such as a long
branch in a slim pane, is cut. A table's name column is as wide as its longest name while
the column after it has the room; where the two do not both fit, the name
keeps at least about 45% of the width (all of it, if shorter) and the column after
it has the rest. Whatever is still too long is cut. References are links. A terminal with no links of its
own spells the address out after the reference, which is why the reference
is the last column. A surface with no such fill for the band draws its own.

Above the prompt rows are scarce, so each table is cut to what matters now:
the row to look at first (one waiting on you, else a failed one, else a
running one) and the two after it, with a count of the rest. That keeps it
to about a dozen lines:

```
 ◆ lumen  Search rework  ctx ▰▰▰▱▱▱▱▱ 42% · ~$1.87  r: ↻  h: ↪  a: all  m: −
feat/search │ 2 changed │ 2 ahead │ #12 ✔2/3
◆ Search   needs you  #12
· Filters  queued     #13
· Sorting  queued     #14
+1 more
✖ review  results ignore the locale
▶ PR      being raised
· merge   —
+2 more
Needs you: Fix locale here or later?
1: here  2: later
```

There the parts follow one another with no rule or frame, so no row is
spent on them. Minimized, it is the head on its band with the symbols
counted, the agents out (`3 agents`, while any are), the workflow runs
running (`wf 2`, while any are) and the context fill and
cost, the row to look at first, and the question:

```
 ◆ lumen  Search rework  ✔2 ▶1 ✖1 ·1     ctx ▰▰▰▱▱▱▱▱ 42% · ~$1.87  m: expand
◆ Search  needs you  #12
Needs you: Fix locale here or later?
1: here  2: later
```

### Every chat

`a` (the band's `a: all chats`, a key the pane hears while it has the focus)
shows a row for every chat instead of this one's board, and `a` again goes
back:

```
 ◆ lumen  Search rework             ctx ▰▰▰▱▱▱▱▱ 42% · ~$1.87  a: back  m: −
─ Chats (3) ─────────────────────────────────────────────────────────────────
1: here   busy  ◆ lumen  Search rework  ✔1  needs you: Fix locale here or later?  ctx 42%
2: open   idle  ◆ shop  Billing retries  ✔1 ✖1  needs you: Retry failed charges nightly?
3: open   busy  ▶ docs  ▶2 · wf 2 (112 agents)  ctx 30%
─ Ended (1) ─────────────────────────────────────────────────────────────────
4: ended        · lumen  CSV export  ✔1 ·1  3h ago  ctx 12%
+: new chat
```

It reads the records in `~/.claude/pulse/sessions/`: every chat active in
the last 7 days. Each row starts with a button that says where the chat
runs: `here` (this terminal), `open` (another process holds it, as
`claude agents --json` lists it), `ended`, or `?` where that is not known
(`claude agents` can't say, or doesn't list a chat whose record never said it
ended). A live chat then says whether it is `busy` (here: a turn, an agent, a
background shell or a workflow run going; elsewhere: what `claude agents`
says) or `idle`. The live chats come first, sorted as recon sorts them (the
chats that need you first, then the latest active, then by id), then the
ended ones under their own rule, the latest first, 10 at most. A chat whose
record has no end and that `claude agents` does not list is `?`: its process
may have died, or it runs where `claude agents` does not look (a headless
`claude -p` run is not listed), so it is never loaded here; picking it offers
its resume command to run once you know it is closed. The rest of the row is how the chat stands (`◆` needs you,
`▶` working or with agents or workflow runs out, `✖` its last turn failed,
`·` quiet), its product and title (its name, else its board's title), its
board's symbols counted, then its question, else its swarm (its agents out,
`▶2`, and its workflow runs running with the agents they started,
`wf 2 (112 agents)`, and how many failed, from its record's `agents`), else
how long it has been quiet, and its context fill last, so a narrow row cuts
the fill before the question.
The title links to the chat's page in recon, a board app that reads these
records, at `http://127.0.0.1:4747/#/s/<id>`; the link carries no sign-in,
so recon may ask you to sign in. The view answers no other chat's question,
and this chat's own buttons are on its board. It is read when shown and
every 3 seconds while it is up, each record again only when its file has
changed, and none over 1 MB; `claude agents --json` is asked at most every
3 seconds, and never by a turn. Minimized, the pane shows this chat's board.

### Switching chats

A chat's button (its digit, 1 to 9, or a click) resumes that chat in this
terminal, as `/resume` would, and `+` starts a new chat here. `/pulse
--switch <n or id>` does the same by the chat's number or its id (or the
start of it), and `/pulse --new` starts a new chat, with no model turn.

- **This project only.** Claude Code resumes a chat in this terminal only
  when it belongs to this project (the folder its transcript is kept in).
  Another project's chat has its button dim; picking it shows a short note:
  one status line (`shop · other project · open in process 777`), a second
  line only where there is a warning, then
  `cd '<folder>' && claude --resume <id>` on its own line, then the keys
  (`t: new tab  c: copy  n: ok`), each set apart by a blank line. As recon
  does, the command is offered only for a UUID-shaped id and a folder with
  no backslash.
- **Copying the command.** `c` on that note, or `/pulse --copy <n or id>`
  with no model turn, puts exactly the command shown on the clipboard; the
  key reads `c: copied` for 2 seconds, and `--copy` turns the pane to that
  note and answers `Copied: <command>`. pulse copies through Claude Code's
  own clipboard (a terminal's clipboard tool, or OSC 52), and where that
  reports it took nothing on a terminal, through `pbcopy` on macOS; a press
  from another device never writes this machine's clipboard. Measured in
  cmux 0.65.2 on macOS, the engine's copy lands within a second. Where neither
  takes it, the note says to select the command by hand. It copies only
  what `resumeOf` makes: a UUID-shaped id and a folder with no backslash,
  quote or control character; any other command stays shown, with no `c`.
  `--copy` copies nothing for a chat this terminal loads (`/pulse --switch`),
  for one with no command shown, or when typed on another device (it answers
  with the command to select instead). With a yes-or-no question in the pane,
  `--copy` copies and leaves the question as it is. pbcopy runs only where
  Claude Code reports the terminal has no clipboard, never past a refusal.
- **Another project's chat in a new tab.** Inside cmux, that note also
  offers `t: new tab`, and `/pulse --tab <n>` (or the chat's id) does the same with no
  model turn: pulse opens a new tab in this chat's cmux workspace, in the
  chat's own folder, running `claude --resume <id>`. The folder and the id
  are passed to cmux's `new-surface` as arguments of their own, never in a
  script's text; the id must be UUID-shaped and the folder may hold no
  backslash, quote or control character. A chat open in another terminal
  asks first and is ended there as below, with the same checks, before the
  tab opens (pulse checks first that cmux answers, `cmux ping`, so a cmux
  it can't reach ends nothing); one that may be open somewhere (not listed by `claude
  agents`, and its record never said it ended), or one whose process pulse
  does not end, gets no tab. Outside cmux, or where cmux refuses the tab,
  you get the command to copy, as before; where cmux does not answer in
  15 seconds, it may have opened the tab all the same, so pulse says to
  look for it and offers no command. iTerm and Apple Terminal open a
  tab only through AppleScript, which pulse can't be sure runs without a
  permission prompt, so they get the command too. A chat of this project
  still loads here, `--tab` or not.
- **Leaving this chat** is free while nothing runs in it. With a turn,
  subagents, background shells or workflow runs going, it asks first and
  names them (`y: yes`, `n: no`); a yes stops the turn and waits for it to
  end before switching.
- **A chat open in another terminal** asks first, naming its process and
  what ends with it, from its record: its subagents, background shells and
  workflow runs. On a yes it ends that process (`kill <pid>`, after checking
  the pid still holds that chat), waits up to 10 seconds for it to exit,
  and loads the chat only once `claude agents` no longer lists it. Before
  anything is stopped or ended it checks what can still say no: nothing
  here waits on you (a permission prompt, a dialog), `claude agents`
  answers, the pid still holds that chat and is not this process (known
  from the shell it starts, not from `claude agents`), and
  `kill -0` can reach it; the pid is checked again just before the kill. Only an
  interactive session (`claude agents` says so) with a pid of its own is
  ended: one listed with no pid or no kind, a background session, or a
  process that also holds another chat (ending it would end that chat too)
  is not, and pulse says why. A chat listed with no pid is open all the
  same, whatever its record says. Two
  processes never write one transcript: where `claude agents` can't say
  (missing, or failing), nothing is loaded at all, an ended chat included.
  Where the kill is refused (a sandbox, say), it says so and offers the
  command to copy instead.
- A number in `/pulse --switch <n>` is the chat the list last drew that row
  for, even where the list has moved since (not one under `+N more`, nor an
  ended chat above the prompt, where those are not drawn); before it has
  drawn any, there is none to pick. `/pulse --copy <n>` takes its number the
  same way. `/pulse --switch`, `/pulse --tab` and `/pulse
  --new` ask in the pane (the command again is the yes for two minutes), which they show on
  every chat; the same command again is the yes, as is `y` in the pane. A
  switch from a command starts once the command has answered.
- After a switch the pane shows the chat now here, and its record is
  written at once. A hook of another plugin can veto the switch; the pane
  says so. The other process is ended before the load is tried (a chat is
  never loaded while it is live, and Claude Code has no dry run of a load),
  so a veto then leaves that chat closed and not here: the pane says so and
  offers its resume command to copy.

### Handing off

`h` (the band's `h: handoff`, `h: ↪` where room is short, in this chat's
board and the all-chats view alike), or `/pulse --handoff`, ends this chat
with a note and carries on in a new one here:

1. Pulse runs the skill as `/pulse --handoff-note`, whose turn writes this
   chat's note in a fixed shape: `# Handoff: <task>`, then `## Done`,
   `## Open`, `## Decisions`, `## State` (the ledgers, state files,
   worktrees and branches the work uses, by absolute path) and `## Next`
   (the one step to take first). The reply is the note alone, so you read
   it in the chat as it is saved.
2. When that turn ends with an answer, pulse saves the note to
   `~/.claude/pulse/handoff/<chat id>.md` (written beside it, then moved
   into place, as the events file is), reads it back, and only then starts
   a new chat here, as `+` does (Claude Code's new chat, or where it refuses
   that, `{ messages: [] }`, a clear, as Claude Code 2.1.353 does).
3. It puts the starter prompt in the new chat's prompt box, for you to
   send with Enter: `Continue from <note path>` by default. Where the box
   takes nothing, or already holds something you typed while the note was
   written (it is never written over), pulse copies it instead (the same copy as `c`, `pbcopy`
   behind it) and says `starter copied — paste to continue`; where neither
   takes it, a toast shows the starter to copy by hand. Pulse could
   send the starter itself, but your press went on the note's turn, so it
   leaves the sending to you.

Set your own starter with **Starter prompt after a handoff** (the
`handoffPrompt` option) in `/config`: `{note}` stands for the note's path,
and a starter with no `{note}` gets the path after it, so a command of your
own in front, `/mycommand Continue from {note}`, runs as you send it.

- **Asks first while work runs**, as leaving a chat does: with a turn,
  subagents, background shells or workflow runs going, it names them and
  waits for `y` (or the command again); a yes stops the turn first.
- **Never a new chat without a note.** A turn that ends any other way (you
  stop it, an error), an answer with no `# Handoff` heading or no `## Next`
  step (or one that says `none`), or a note the disk does not take leaves you in this chat, and the
  pane and a toast say why. So does more work starting here while the note
  was written (another subagent, even one that starts as another ends, or
  another background shell or workflow run), or a hook that vetoes the load; the
  note then stays where it was saved, for `/pulse --handoff` again.
- One handoff at a time: `h` again while a note is written says so.
- `/pulse --handoff-note` typed by hand prints a note and saves nothing:
  only the pane's own run is saved.
- The note is one file per chat, replaced by the chat's next handoff, and
  is never written in a hosted session.

Narrow panes keep working down to 40 columns: lines are cut at the edge, the
band's controls shorten to `r: ↻`, `h: ↪`, `a: all` (`a: back` in this view) and `m: −`,
and the meter gives way to
the figure before the controls do.

Claude Code decides where a pane sits: beside the transcript on a fullscreen
terminal of 110 columns or more, above the prompt otherwise, where it gets a
third of the screen. Its close mark hides it too. How it stands (whole,
minimized, hidden) is kept for the session.

### Refreshing the board

`r` (the band's `r: refresh`, `r: ↻` where room is short; a key the pane
hears while it has the focus, or a click) asks the model for the board again.
It sends `Show the pulse board.` as your own prompt, the same words
`/cockpit` sends to ask for a first board, so the pulse skill prints a
fresh one. It is there with no board yet too, where the pane then says a
board is asked for and, at the turn's end, whether one came.

It works between turns only. While a turn runs (a permission prompt waiting
on you in the middle of one included), and from a press until its prompt is
in, it is greyed out, and pressing it does nothing: nothing is queued for
later. One press sends one prompt, however
fast the presses come: the first holds a mark that the rest find taken, and
the mark is let go when its prompt is in or its turn ends, or at once if the
session refused the prompt. An answer and a refresh pressed together send
one of the two, never both, and a refresh does nothing while `/cockpit`'s
own ask for a board is out. It is not drawn minimized, in the all-chats view
or as a widget.

Being your prompt, a refresh closes the board's question on screen as any
prompt of yours does; the board the model prints back asks it again if it is
still open.

### Opened on its own

The pane opens on its own once per chat, as the session starts, in the same
state `/pulse --open` leaves it (`pane: full` in the record), so pulse
prints its one line in the chat from the first board on. Where no surface
draws a pane yet (a terminal too narrow for one opened unasked, say), it is
shown at the first turn start one does. A pane you hid, or closed by its
mark, stays closed for the rest of that chat, through reloads of this mod;
one you opened or closed yourself before it opened is left to you too. A
new chat (`/clear`) opens it again. Opened on its own it asks for no board:
nothing is sent that you did not send.

To keep it from opening on its own, turn off **Open the pane on its own**
(the `openPane` option) in `/config`. It then opens only on `/pulse --open`.
Before 0.9.0 it opened on its own only in an orc session.

### Answering the board's question

When the board's question lists its answers, each is a button under it.
Picking one sends exactly that answer as your next prompt. The model reads
it bare, as your words, and on a Claude Code that lets a prompt carry the
act behind it, the turn it starts counts as yours; the transcript marks it
as sent by this plugin either way:

- **Click it**, in a terminal that reports clicks (Claude Code's fullscreen
  layout does). A click works with the keyboard still at the prompt.
- **Or press its digit**, once the pane has the keyboard: ctrl+x tab gives it
  that, Esc gives it back. `m` there minimizes and expands the pane.
- **Or type `/pulse --answer 2`**, or `/pulse --answer later`, which
  needs no pane at all (`/cockpit answer 2` too, for one release).

What can be sent is held tight, since the model wrote the list and the
answer goes out under your name:

- only an answer the board offers now, by its number as the pane numbers
  them or by its own words; never free text;
- an answer is not offered at all if it opens with `!`, `/` or `#` (which the
  prompt reads as a shell command, a slash command or a note), or holds a
  control character, a line break, or anything you could not see on its
  button: a mark that reorders text, a zero-width or tag character, a
  variation selector, or the end of an answer longer than 40 cells, which a
  button would cut. The pane says how many were held back. A list that is
  not all strings is no list;
- nothing is sent while a turn is running: the pane says so, and the buttons
  stay;
- one answer per question. Once sent, the answer is your prompt, so the
  question closes with it and there is nothing left to press. If the send
  fails, the pane says so and the buttons come back.

### When a question shows

A stale question is never on screen. The board's question shows, in the
row, the pane and the record, only while all of these hold:

- the board is this chat's own: its file is this chat's, and it names this
  chat;
- this chat's main conversation wrote it, in the pulse skill's own Bash
  call, which this mod watches. Subagents share the chat's id, so the file
  alone cannot say who wrote it: a board left changed by a subagent's call
  of a tool that writes files (Bash, PowerShell, Edit, Write, NotebookEdit)
  is not this chat's at all. The main conversation's pulse call vouches only
  for the board its own command carries: the file it leaves must say what
  that call's heredoc says, but for the time and chat id pulse stamps in.
  Each such call replaces the last one's vouch, so a board anyone else
  wrote over it, even while that call ran and even an older board of this
  chat's copied back, shows but asks nothing, and subagents busy with other calls alongside take nothing away
  (from 0.6.3; before, any such call kept the question off). Pulse 0.6.0
  says in its call where it wrote the board, and only the main
  conversation's word for that is taken. Calls of every other tool go
  unwatched, so the mod leaves their background and live output as they
  are; a board one of those leaves shows, asking nothing;
- it was written after your last prompt. Any prompt of yours closes it:
  typed in the chat, pressed on a button, or sent with `/pulse --answer`.
  Only a prompt the engine says is yours counts: your Enter at the prompt,
  your Remote Control client, the SDK host's own turn (the desktop app's),
  your ping from Slack, or another plugin's message sent as yours. Anything
  else does not, and is not a last prompt a board must be newer than either:
  a notice the session gets (an agent done, a timer, another session's
  message, the desktop app's "finished a turn"), a message an MCP channel
  relays, a follow-up to your own action, a prompt with no origin the engine
  can place, and `/cockpit` or a `/pulse` pane flag itself (from 0.6.4; before, a
  prompt the engine could not place counted as yours, so such a notice
  closed the question).

Anything else shows the board with no question: a board from before a
resume, or from before a reload of Claude Code, a chat back in a worktree it
left, a board the mod did not see written. A new board from the main
conversation asks again.

### Asking for a board

`/pulse --open` asks the model for nothing: with no board yet, the pane says
so, and `/pulse` prints one into it. `/cockpit`, kept for one release, still
asks as it did: opened on a chat that has a record and no board of its own,
`/cockpit` sends `Show the pulse board.` as your next prompt,
which brings the pulse skill, and the pane says `Asking for a board…` until
the board comes. It asks only from your own command, never on a timer or as
it draws, and at most one ask is out at a time: opening the pane again before
a turn has ended asks nothing more. The prompt goes once the command has
answered, and only if the chat is the same, no turn has started and the pane
is still up. While a turn of the main conversation runs (by its own start
and end, never the session's busy state, which background agents keep up
too) it asks nothing and says to ask for `/pulse` once the turn ends. An ask
the session does not take says so. A turn that answers with no board says
pulse 0.4.0 or later is needed where the pane reads it; one cut off says
only that it ended first. Either way the next opening asks again. A hosted
session, which has no record, is never asked for one.

While the pane is on screen, pulse prints one line in the chat in place of
the board (its title, its symbols counted and its question), since the pane
has the rest; ask it to print the board in the chat and it does. The record
says whether the pane is on screen (`pane`, below), written the moment you
open, minimize or hide it, and pulse goes by that.

With no board the pane says so, under what code did read. It follows the
record as the row does, so it is current at every turn end, and while it is
on screen it also looks for a new board every 3 seconds, so a board printed
mid-turn shows without waiting for the turn to end. It only reads; it stops
looking once the pane is hidden.

## The record

`~/.claude/pulse/sessions/<session id>.json`, one file per chat:

```json
{
  "v": 1,
  "sessionId": "0b6f…",
  "product": "lumen",
  "cwd": "/work/lumen-wt",
  "transcriptPath": "/home/you/.claude/projects/-work-lumen-wt/0b6f….jsonl",
  "updatedAt": "2026-01-01T12:00:00.000Z",
  "auto": {
    "branch": "feat/search",
    "dirty": 2,
    "ahead": 2,
    "pr": { "number": 12, "url": "https://github.com/acme/lumen/pull/12", "state": "open", "checks": "2/3" },
    "turn": "idle",
    "agentsOut": 1,
    "shells": 0,
    "pid": 48213,
    "lastTurnAt": "2026-01-01T12:00:00.000Z",
    "terminal": { "workspace": "6f1c…", "surface": "b2a9…", "socket": "/path/to/cmux.sock" }
  },
  "board": {
    "sessionId": "0b6f…",
    "title": "Search rework",
    "summary": "Reworking search: the parser is in review and the locale fix waits on you.",
    "units": [{ "sym": "◆", "ref": "#12", "url": "https://github.com/acme/lumen/pull/12", "name": "Search", "state": "needs you" }],
    "steps": [{ "name": "tests", "sym": "✔", "fact": "40 passing" }],
    "needsYou": { "question": "Fix locale here or later?", "answers": ["here", "later"] },
    "writtenAt": "2026-01-01T11:58:00Z"
  },
  "boardPath": "/private/var/folders/xy/…/T/pulse/0b6f….json",
  "usage": {
    "contextPercent": 42, "contextTokens": 84000, "contextWindow": 200000, "costUsd": 1.874,
    "since": "2026-01-01T09:30:00.000Z", "at": "2026-01-01T12:00:00.000Z"
  },
  "agents": {
    "out": 3, "waiting": 1, "done": 4, "failed": 0,
    "types": [{ "type": "tier-max", "out": 1, "done": 2, "failed": 0 }],
    "workflows": 1, "workflowAgents": 12, "workflowDone": 9, "workflowFailed": 0,
    "runs": [{ "name": "review-changes", "status": "running", "agents": 12, "done": 9, "failed": 0, "startedAt": "2026-01-01T11:56:00.000Z" }]
  }
}
```

- `board` is what the pulse skill last wrote to this chat's own
  `pulse/<session id>.json` under its `$TMPDIR` when that folder is the
  user's alone, else under `${XDG_CACHE_HOME:-$HOME/.cache}` (pulse 0.6.0
  on: the sandbox protects most of `.git` and `~/.claude`, and always lets
  its own `$TMPDIR` be written), held to the shape above, and only when this
  chat wrote it. This mod's `$TMPDIR` is not the sandbox's, so pulse's call
  prints where it wrote (`pulse-board: <path>`) and the mod takes the path
  from the main conversation's call, never a subagent's, and only when it is
  absolute and ends in `pulse/<this chat's id>.json`. Before every read of
  that file it checks, with one `ls -ldn` that follows no link, that no
  other user could have put or swapped it: the file is a plain file of
  yours, and its `pulse` folder and the folder above that are yours, real
  folders, writable by no group or other user, with no access list (`+`). A board that fails is not
  read, so one under a shared folder such as `/tmp` shows nothing. Where
  neither `$TMPDIR` nor the cache folder is yours alone (a `~/.cache` left
  group-writable by a umask of 002, common on Debian, Ubuntu and RHEL, or
  owned by root after a `sudo` install), pulse writes no file and the mod
  shows no board: `chmod g-w ~/.cache`, or
  `mkdir -m 700 ~/.tmp && export TMPDIR=~/.tmp` in your shell profile,
  fixes it. Once a
  call has said where, that file is the only one read: an older board is
  never shown in its place. Until then, it reads where an older pulse wrote:
  `pulse/<session id>.json` in this worktree's git directory (or, from a pulse before 0.5.0, the
  `pulse.json` there that the worktree's chats shared, read only when this
  chat has no file of its own), or outside git
  `~/.claude/pulse/boards/<session id>.json`. `needsYou` is there only while
  the question is still open (When a question shows, above), and a board a
  subagent wrote is left out. From an older pulse, outside git the file needs
  pulse 0.4.0 or later, and a git too old to give absolute paths (before
  2.31) has no board. Pulse stamps the file with `sessionId`, the chat it was
  written in, and a record never carries another chat's board: a second chat
  in the same worktree starts with none, so it never shows the first one's
  question. A board from a pulse older than 0.3.1, which has no `sessionId`,
  is left out the same way. `writtenAt` says how old the board is, so a
  reader can show one that lags `auto` as stale. `needsYou.answers` is a list
  of strings, or it is read as empty. Pulse writes the file with one Bash
  command, so a session that asks before running Bash asks for that too;
  refused, there is no board.
- `auto` is what code reads for free at each turn start and turn end:
  - `branch`, `dirty` (changed and untracked files) and `ahead` (commits not
    on the upstream), from one `git status`. No `branch` on a detached HEAD,
    no `ahead` without an upstream, and none of the three outside git.
  - `pr`, from `gh pr view` for the branch, asked at most once a minute and
    never waited for: the record is written first, and again when the answer
    comes. `checks` is passed over total, skipped checks left out. Absent
    when the branch has no PR, or `gh` is missing or not signed in; an ask
    that fails (no network, say) keeps the last answer.
  - `turn`: `working` while a turn runs, from the moment it starts, with
    `turnStartedAt` saying since when. Otherwise how the last turn ended:
    `idle` (it answered), `aborted`, `error` or `refusal`. `lastTurnAt` is
    when the last one ended; for a chat with no turn yet, `idle` and when it
    started. A reader tells a running turn from an idle one by `turn` alone.
  - `endedAt`: when the chat ended, written as the person leaves, a `/clear`
    or a resume takes its place, or the process is told to stop. From then
    the record has no `terminal`, and a turn the end cut off reads `aborted`.
    A chat picked up again loses the mark at its next write. A process that
    is killed outright never says it ended: `updatedAt` is the only sign.
  - `agentsOut`: agents still pending, running or waiting.
  - `shells` (0.12.0 on): background shells running, as the session last
    listed them at a turn's end; 0 before the first.
  - `pid` (0.12.0 on): the process that holds the chat, as `claude agents
    --json` last said; absent until pulse has asked, and dropped as the chat
    ends. A reader checks the process still holds the chat before trusting it.
  - `terminal`: where the chat runs when it runs inside the cmux terminal,
    so a board can point back at its terminal and focus it. `surface`,
    `workspace` and `socket` are cmux's own
    `CMUX_SURFACE_ID`, `CMUX_WORKSPACE_ID` and `CMUX_SOCKET_PATH`. The block
    is there only when the surface id is set, and the other two only when
    they are; outside cmux there is no `terminal`.
- `boardPath`: the file this chat's main conversation last said, in its own
  pulse call, it wrote its board to; absent until a pulse from 0.6.0 on has.
  It is under the writer's `$TMPDIR` or cache folder, so a reader in
  another sandbox may not see the same folder.
- `usage`: the session's context fill and cost as Claude Code counts them
  (`$.session.usage()`, the status line's figures): `contextPercent` (the
  last response's input against the model's window, a whole percentage),
  `contextTokens`, `contextWindow`, and `costUsd`, an estimate as `/cost`
  totals it, not the bill, counted from `since`: when the session these
  figures count from began, as Claude Code says (`startedAt`), which a chat
  resumed in a new process may move. `at` is when the figures were read, so
  a reader can tell them from a newer reading of its own. Rewritten at every
  turn start and turn end and whenever Claude Code measures the context or
  the cost moving. Each figure is left out while Claude Code has none, and
  the block with all of them.
- `agents` (pulse 0.10.0 on) counts the chat's swarm, for the all-chats
  view and recon: its subagents and teammates out, waiting, completed and
  failed as the engine still lists them, the same by type (10 at most), its
  workflow runs running with the agents they started and how many were
  seen to finish and fail, and the runs running or ended in the last five
  minutes (5 at most). Absent while the chat has no agent and no run.
- `sections` (pulse 0.11.0 on) is what the pane shows, as generic sections a
  reader draws without knowing them: `{ id, title, text?, rows?, at }`, each
  row `{ sym, name, fact, url? }` with a board's symbols. `summary` is the
  board's summary, `board` its queue rows then its step rows (its title as
  `text`), and `trees` the worktrees the chat and its agents work in, one row
  each with its branch, changed files and commits ahead. The swarm stays its
  own field, `agents`. A section is there only while it has something to
  say, and `at` is when its content last changed. Pulse looks again about
  every 5 seconds whether or not the pane is open (the worktrees when the
  agents out or their folders changed, or a turn has ended since), and
  rewrites the record only when a section would say something new.
- `pane`: how this chat's pane stands, `full` or `compact` while it is on
  screen, `closed` otherwise (gone, hidden behind another pane, or gone with
  a `/clear`). Written the moment it changes; `closed` once the chat ends or
  the mod is turned off. Pulse prints one line in the chat
  in place of the board only while it is `full` or `compact`.
- `name` is the chat's name as you last set it with `/rename` (the last
  `custom-title` line of the transcript), read at every write; absent for a
  chat never renamed.
- `product` is the folder name of the repository's main checkout, the same for
  every worktree of it; outside git, the folder the session is in.
- `cwd` is the folder the session is in, and `sessionId` the chat's id, which
  is also the file's name.
- `transcriptPath` is the chat's transcript, the JSON Lines file Claude Code
  keeps of the conversation, as Claude Code itself names it. A reader that
  shows the conversation opens this path and never has to work out where
  transcripts live.
- `updatedAt` is when the record was written, which is when `auto` was read.

It watches. Every hook passes its event on unchanged, a read that fails
leaves its field out, and a hook that fails is skipped, so the model and the
session behave the same with or without it. The one thing it does is at your
own press or command: it sends the answer you picked as your next prompt,
or switches this terminal to the chat you picked, ending the process that
held it only after your yes. A
start, a turn start or a turn end waits for git and the write, some tens of
milliseconds in an ordinary repository, and never for the network.

`board.sessionId`, `name`, `boardPath`, `usage` (`usage.since` and
`usage.at` in 0.9.0), `agents` (0.10.0), `sections` (0.11.0), `auto.shells` and
`auto.pid` (0.12.0), `auto.turnStartedAt`,
`auto.endedAt` and the `working` value of `auto.turn` were added after the
first `v: 1` records. They are
additions: a reader of the older shape still reads these.

A chat begun with `/clear` gets its record as its first turn starts, not
before.

## Reading the record

- **A read can meet the file part written.** The write is one plain write, not
  a write-then-rename, so a reader that fails to parse the file keeps its last
  good copy and reads again.
- **`v` is the contract.** A breaking change to the shape bumps it; the types
  are in [types/index.d.ts](types/index.d.ts).
- **Nothing removes old records.** One file stays per chat ever started;
  `auto.endedAt` and `updatedAt` say which are live, and deleting any of them
  is safe.
- **Records stay on your machine.** They name your folders, branches and PRs.
  Nothing here sends them anywhere, and they are outside every repository.

## The events

From 0.11.0, beside each record, `~/.claude/pulse/sessions/<session id>.events.jsonl`
holds the chat's history: one JSON object a line, `{ v: 1, at, type, ... }`,
appended as each thing happens, for a reader such as recon that wants facts
with times rather than the latest state.

| `type` | Also carries |
|---|---|
| `question.asked`, `question.answered` | `question`: asked when the board's question first shows, answered by your next prompt (typed, or a button) |
| `turn.start`, `turn.end` | `usage` as the record has it, less `at`; `turn.end` also `reason` and `durationMs` |
| `agent.start`, `agent.end` | `id`, `agentType`, `model`, and for a workflow's agent `runId` and `index`; `agent.start` also `description` and `parentId`; `agent.end` also `outcome` (`done`, `STUCK`, `NEEDS-USER` from the report's last such line, `failed`, `aborted`), `costUsd` where Claude Code credits one, and `durationMs` |
| `pr.opened`, `pr.merged` | `url`: opened when a `gh pr create` call (the chat's or an agent's) prints it; merged when `gh` first says merged of a PR it had said was open |
| `compact` | `trigger` (`manual`, `auto`, `plugin`) and `contextPercent` before it, with `tokensBefore` and `tokensAfter` where Claude Code gives them |

- **Only what pulse saw.** `agent.end` is the end of the run an agent was
  spawned for: a teammate, or an agent woken again by a message, runs on
  with no further event. An agent started before pulse loaded, or before a
  reload of it, has no `agent.end`; a loop pulse never saw start (Claude
  Code's own forks) has none at all. A PR opened any way but `gh pr create`
  has no `pr.opened`.
- **Kept to about a megabyte.** When a write would take the file past 1 MB,
  it keeps its newest half, cut at a line. Nothing else removes it, and
  deleting it is safe.
- **Never in the way.** A write is never waited for, so no turn is held by
  it. It goes where the record goes, under the same rules: a file only you
  can read, never in a hosted session. Unlike the record, it is written
  beside itself and moved into place in one step, so a write cut off
  partway loses only the lines it was adding (on a Claude Code with no
  such move, it is one plain write, and a reader skips a line that does
  not parse).

## What it runs, reads and sends

Its files stay on your machine, it asks GitHub about your pull requests, and
nothing goes to the author of this plugin.

The cockpit, the code that draws the row and the pane:

- **Reads** git's state in the folders the chat and its agents work in; the
  records it keeps of your other chats of the last week, in any project, for
  the all-chats view; the list `claude agents --json` gives; and cmux's
  `CMUX_*` variables, inside cmux.
- **Reads of the conversation**: the chat's transcript for the name you gave
  it with `/rename`; an agent's newest messages for the tool it last called,
  and its final answer for a `STUCK:` or `NEEDS-USER:` line; the output of a
  `gh pr create` for the PR's link; and your prompts and Claude's tool calls
  as they pass, to know which board is this chat's and whether its question
  is still open.
- **Writes** under `~/.claude/pulse/`: one record and one events file per
  chat, and a handoff note when you ask for one. The record and events hold
  the board's text, folders, branches, PR links, agents' short task
  descriptions, costs and times, not the conversation itself; a handoff note
  is the summary the model wrote. They stay until you delete them. Deleting
  records and events is always safe; keep a handoff note until the new chat
  has read it.
- **Asks GitHub** with `gh pr view` for the branch, at most once a minute,
  through your own signed-in `gh`. Without `gh` it asks nothing.
- **Runs** `git`, `gh`, `claude agents --json`, and small system tools (`ls`,
  `id`, `grep`, `sh`). Only on your own press or command: `kill`, to end
  another chat's process after your yes; `cmux`, to open a tab; and `pbcopy`,
  to copy.
- **Sends to Claude**, as your prompt: the board answer you pick, the refresh
  you press, the handoff you ask for, or the request for a first board that
  `/cockpit` makes.

The board, `/pulse` itself, is instructions Claude follows with its own tools,
under your permission settings. Claude looks at what the board reports on,
with commands such as `git status`, `git log`, `gh pr view` and `gh pr checks`
and by reading a task's own state files, and writes the board to one file
under `$TMPDIR` or `~/.cache` with a short shell command of standard tools.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install pulse@staz
```

The board needs nothing more. The cockpit needs Claude Code 2.1.332 or
later, running on your own machine (a hosted session writes nothing), on
macOS or Linux. `git` gives the branch facts (2.31 or later for the product
name) and `gh`, signed in, the PR; without either the record just has less
in it. A board under the sandbox shows in the pane only once `ls` and `id`
vouch for its folder. The cockpit is a hooks module (a "mod"), an
early-access part of Claude Code that can change between releases; where it
cannot run, the board still prints in the chat.

To see it work, start Claude Code in a repository: the row is there from the
start, and the pane opens once the terminal has room for it. Ask for `/pulse`
and the board is in the pane from then on. For the record:

```sh
cat ~/.claude/pulse/sessions/*.json
```

## Coming from cockpit or pulse-live

Before 0.9.0 the row and pane were a plugin of their own: cockpit (0.8.x),
and pulse-live before that. Both are part of pulse now, so only pulse should
be installed: two copies would each write every chat's record. The
marketplace lists the merge (`"renames": { "pulse-live": "pulse", "cockpit":
"pulse" }`), and Claude Code acts on it when pulse is installed or updated,
not when the marketplace alone is refreshed. Then restart Claude Code.

With pulse installed already (cockpit or pulse-live beside it):

```sh
claude plugin marketplace update staz
claude plugin update pulse@staz
```

With only cockpit or pulse-live installed:

```sh
claude plugin marketplace update staz
claude plugin install pulse@staz
```

Either takes cockpit and pulse-live off. If `claude plugin list` still shows
one of them afterwards, take it off by hand:

```sh
claude plugin uninstall cockpit@staz
claude plugin uninstall pulse-live@staz
```

Nothing else moves: the record is still `~/.claude/pulse/sessions/<session
id>.json` with the same fields (and two new ones, `usage.at` and
`usage.since`), and the boards are read from the same files. `/cockpit` and
`/pulse-live` still work the pane for one release. While the old plugin is
still installed it keeps its names (pulse then registers `/cockpit` alone
beside pulse-live, and neither beside cockpit), and its mod runs beside
pulse's: two rows, and two writers of each chat's record. Take it off as
above. The pane now opens on its own in every chat, not only in an orc
session; the `openPane` option above turns that off.

## If something goes wrong

- **No row and no pane**: check that `claude --version` says 2.1.332 or later,
  and that the session runs on your own machine. `/pulse` still prints the
  board.
- **The pane never shows the board**: neither `$TMPDIR` nor `~/.cache` is
  yours alone; the fix is under [The record](#the-record).
- **No PR in the row**: `gh` is missing or not signed in, or the branch has no
  PR.

[Open an issue](https://github.com/stazcp/claude-code-plugins/issues) for anything else.

## Develop

```
claude plugin validate plugins/pulse
claude plugin test plugins/pulse
plugins/pulse/tests/board-command.sh
claude --plugin-dir plugins/pulse
```
