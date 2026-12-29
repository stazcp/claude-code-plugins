# orc-ledger

A status row for [orc](https://github.com/stazcp/claude-code-plugins/tree/main/plugins/orc) that shows what orc has out right now. While
tier routing is on, it draws one row above the prompt with the tier agents
still running, per tier:

```
◆ orc  strong 1 · max 2
```

Only what is running now: an agent leaves the row as soon as it is back, and
when nothing is out the row is gone. The mod adds no note after a turn: under
orc's rules, the reply's closing line already names the shape and tier it
handed off. The counts per tier while agents run are in the row, and the
session's totals are in `/orc-tree`'s answer.

`/orc-tree` opens a tree of the running agents under the row, and the same
command hides it again, so it takes no space until you want it:

```
◆ orc  fast 1 · strong-wide 1
├─ ▶ strong-wide  Fix the flaky test
│  ├─ ▶ cheap  Find callers
│  └─ ▶ Explore  Search logs
└─ ▶ fast  Rename the flag
```

Anything a tier agent starts is nested under it. An agent leaves the tree as
soon as it is back, so the tree is only ever as long as what is running; it
draws at most 12 lines and says how many more there are.

A workflow is one line saying how many of its stages are back, with the stages
still out listed under it:

```
◆ orc  cheap 1 · max 1
├─ ▶ workflow  triage-open-issues  2 of 3 back
│  └─ ▶ max  refute #332
└─ ▶ cheap  Count the tests
```

With more than five stages out at once, they are summed per tier instead of
listed, so a swarm of hundreds is still three lines:

```
◆ orc  fast 200 · max 100
└─ ▶ workflow  sweep-300-files  0 of 300 back
   └─ ▶ fast 200 · max 100  running
```

The session's totals are not on screen. `/orc-tree` answers with them each
time you run it (`Handoffs so far: cheap 4, strong 2`).

It only watches. It never blocks a tool call, never adds text the model
reads, and changes nothing about how orc routes, so orc behaves the same
with or without it.

## Example prompts

Turn orc on first, with `/orc`. Then:

- "Hand this off to tier-fast: rename the flag in the CLI and its docs". The
  row shows `fast 1` until that agent is back.
- "Fan this out: check each of these five files for unused exports", then
  `/orc-tree` to see every agent out, nested under the one that started it.
- `/orc-tree` once they are back, for the session's handoffs per tier.

## What it runs, reads and sends

It runs inside Claude Code and nowhere else: it starts no program, reads and
writes no file, and makes no network request. It sees when an agent or a
workflow starts and ends, with its type and short description, and the name a
workflow gives itself. It reads your prompts only to spot "orc on" or "orc
off" typed alone. The counts are kept in the session, and nothing is sent to
anyone.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install orc@staz
/plugin install orc-ledger@staz
```

Needs Claude Code 2.1.329 or later. This plugin is a hooks module (a "mod"),
an early-access part of Claude Code that can change between releases. It needs
orc: with no orc agents there is nothing to show.

## What turns the row on and off

- On: `/orc`, the orc skill loading by itself, `claude --agent orc:orchestrator`,
  or any `orc:tier-*` agent the main conversation starts.
- Off: `/clear` or resuming another conversation, unless the session runs as
  the orchestrator. Either also forgets the agents and the session's totals.
- Either way: "orc on" or "orc off" typed as a prompt of its own. The same
  words inside a longer prompt change nothing, so a sentence or pasted text
  can never switch the row by accident. "orc off" only hides the row: agents
  still out are there again after "orc on".

On only lets the row show: with nothing out there is no row, so switching it on
changes nothing on screen until a tier agent starts.

The row follows what you type, not what the model decides, so it can disagree
with orc for a moment: tell orc to stop in other words ("Actually, orc off: no
handoffs today") and the row stays until you send "orc off" by itself; a tier
agent starting brings it back.

Only agents the main conversation starts are counted in the row, from the
moment they have really started until they report back; a run resumed later,
which may report nothing new, until its turn ends. A workflow's stages on a
tier count the same way. A tier agent that fans out to other tiers does not
add to the row (its agents show in the tree, nested under it), and neither
does a dispatch that was refused. Teammates running on a tier are not counted,
and are not in the tree. A workflow stage whose run is stopped midway stays
shown until the next `/clear`, because nothing says it ended.

## If something goes wrong

- **No row**: it shows only while an orc tier agent is out. Check that orc is
  installed and on (`/orc`), and that `claude --version` says 2.1.329 or later.
- **A row that will not go**: send "orc off" by itself, or `/clear`.

[Open an issue](https://github.com/stazcp/claude-code-plugins/issues) for anything else.

## Develop

```
claude plugin validate plugins/orc-ledger
claude plugin test plugins/orc-ledger
claude --plugin-dir plugins/orc --plugin-dir plugins/orc-ledger
```
