# pulse × recon: feature spec

Status: draft. This is the agreed direction; the details are open.

**Naming:** from 0.9.0 the pane and its engine are part of the `pulse` plugin, next to the board skill. They were
the cockpit plugin in 0.8.x (`/cockpit`) and pulse-live before that; `/cockpit` and `/pulse-live` stay as aliases for
one release, and `/pulse --open`, `--min`, `--hide`, `--all`, `--answer`, `--switch` and `--new` are the controls now. The pane itself is
still titled Cockpit. Data paths (`~/.claude/pulse/…`, the board files) do not change, and record fields are only added to (`usage.at`, `usage.since`, `agents`, `sections`, `auto.shells`, `auto.pid`). pulse acts on
one chat; recon observes all of them. The source of truth for current fields is `plugins/pulse/types/index.d.ts`.
Anything marked **planned** does not exist yet.

## Roles

| | pulse | recon |
|---|---|---|
| What it is | The engine for each chat: a Claude Code mod running in every chat where it is enabled, whether or not its pane is open | The observatory: a local web UI over every chat |
| Owns | Collecting and working out the state of one chat right now: status, title, usage, board, subagents, worktrees, branch and PR | Everything across chats or over time: history, totals, trends, alerts |
| Actions | Yes, on its own chat only (answer Needs you, refresh the board, …) | None. Read-only by design: no login, no protection against other sites triggering actions, no channel back into chats |
| Views | Its own pane in the terminal | The web page |

Rule of thumb: **one chat, right now → pulse. Across chats or over time → recon.**
recon must not recompute what pulse already writes (titles, usage, status, sorting). It reads them.

## The contract: the per-chat record

- Path: `~/.claude/pulse/sessions/<sessionId>.json`, one file per chat, written by pulse.
- The board itself lives elsewhere (`$TMPDIR/pulse/<sessionId>.json`, falling back to the cache folder); the record is what recon reads.
- **Changes only add things.** Fields and sections are added, never renamed or removed, within `v: 1`. recon must ignore
  anything it does not know. A breaking change means `v: 2`, and pulse writes both versions for one release.
- Nothing has to ship in lockstep. A new pulse feature must never break recon, and recon catching up is optional.

### Fields today

Already in the record (see `types/index.d.ts`): session id, cwd, title (`name`), branch, dirty and ahead counts, PR,
pane state, `endedAt`, `usage` (context % and cost from `$.session.usage()`), from pulse 0.10.0 `agents`, the
chat's swarm counted (see Swarms below), from pulse 0.11.0 `sections` (below), and from pulse 0.12.0 `auto.shells`
and `auto.pid` (see Chat switcher). recon currently ignores `name` and
`usage`. It should read them first and fall back to its transcript parsing only when they are missing.

`usage` also says when it was taken and what its cost counts from (both from pulse 0.9.0):

- `usage.at`: when the reading was taken, as an ISO time. recon uses the transcript's context reading when the
  record's is older than it, and the record's otherwise, comparing the two times exactly.
- `usage.since`: when the session the figures count from began, as an ISO time (the engine's
  `$.session.usage().startedAt`). `usage.costUsd` is the engine's figure from then on, not the whole chat's: a chat
  resumed in a new process may start its cost over. (On build 2.1.346 a `claude --resume` kept both the first
  launch's `startedAt` and its cost, so whether it starts over depends on the build; `since` says which.)
- recon takes whole-chat cost, and cost per model, from the transcripts, never by adding up `costUsd` across runs.

### Resume command (recon)

recon shows, per chat, a resume command to copy, and never runs it:

```sh
cd '<cwd>' && claude --resume <sessionId>
```

- `<cwd>` is the record's `cwd`, single-quoted, a `'` in it written as `'\''`. recon offers no command for a `cwd`
  that holds a backslash: fish reads `\'` inside single quotes differently from bash and zsh.
- `<sessionId>` is offered only when it is UUID-shaped, so an id that starts with `-` can never paste as a flag.
- When the chat is still live elsewhere (its record has no `endedAt`, or `claude agents --json` lists it), recon
  shows a warning beside the command: resuming it here while it is open in another terminal makes two processes
  write one transcript.

### Sections (pulse 0.11.0; built)

pulse writes what its pane shows as a list of generic sections, so recon can show any of them without new code:

```json
"sections": [
  { "id": "summary", "title": "Summary",   "text": "One or two sentences on what this chat is doing.", "at": "…" },
  { "id": "board",   "title": "Board",     "text": "Search rework",
    "rows": [ { "sym": "◆", "name": "Search", "fact": "needs you · #12", "url": "…" }, { "sym": "✔", "name": "tests", "fact": "212 passing" } ], "at": "…" },
  { "id": "trees",   "title": "Worktrees", "rows": [ { "sym": "·", "name": "repo-feature", "fact": "feature · 1 changed · 2 ahead" } ], "at": "…" }
]
```

- A row is `{ sym, name, fact, url? }`, the same shape and symbols as a pulse board (`✔ ▶ ✖ ◆ ·`).
- A section is `{ id, title, text?, rows?, at }`. `at` is when its content last changed, as an ISO time.
- `summary` is the board's summary; `board` is its queue rows (a unit's reference after its state), then its step
  rows, with the board's title as `text`; `trees` is the worktrees the chat and its agents out work in, the chat's own
  first, one row each with its branch, changed files and commits ahead (`name` is the folder's name). Each is there
  only while it has something to say.
- **The swarm stays its own field.** `agents` (see Swarms below) is the agents' section; `sections` does not repeat it.
- **recon renders unknown section ids with one generic renderer** (title, then rows). "Enabling" a feature in recon
  means adding a custom view for its id (charts, links, history). Until then the generic view covers it.
- pulse looks again about every 5 s, whether or not its pane is open: the worktrees when the agents out (or their
  folders) changed or a turn has ended since. It rewrites the record only when a section would say something new, so
  a look that finds the same content leaves `at`, `updatedAt` and the file alone. Every other write (a turn's start
  and end, a board, a PR) carries the sections as they stand.

### Events for history (pulse 0.11.0; built)

recon's observability needs facts with times, not just the latest state. pulse appends them, one per change, to a
sibling of the record, `~/.claude/pulse/sessions/<sessionId>.events.jsonl` (a sibling keeps the record small): one JSON
object a line, each `{ v: 1, at, type, ... }`, `at` an ISO time. Types are in `types/index.d.ts` (`PulseEvent`).

| Event | Fields | Feeds |
|---|---|---|
| `question.asked` / `question.answered` | `question`. Asked when the board's question first shows as open; answered by the person's next prompt (typed or a button). A question taken off the board with no prompt has no `answered` | time spent waiting on you |
| `turn.start` / `turn.end` | `usage` as the record has it, less `at` (`contextPercent`, `costUsd`, `since`, …); `turn.end` also `reason` and `durationMs` | spend over time, burn rate |
| `agent.start` / `agent.end` | `id`, `agentType`, `model`; a workflow agent's `runId` and `index`; start: `description`, `parentId`; end: `outcome` (`done`, `STUCK`, `NEEDS-USER` from the report's last such line, `failed` on an error or refusal, `aborted`), `costUsd` where the engine credits one (not a workflow's agents), `durationMs` | orc and agent insight |
| `pr.opened` / `pr.merged` | `url`. Opened when a `gh pr create` call, the chat's or an agent's, prints it; merged when `gh` first says merged of a PR it had said was open (asked at most once a minute, as the record is written at a session's start and each turn's start and end) | delivery |
| `compact` | `trigger` (`manual`, `auto`, `plugin`), `contextPercent` before it, `tokensBefore` and `tokensAfter` where the engine gives them; the main conversation's only, from the engine's `session.compact` hook | context health |

- **Only what pulse saw.** `agent.end` is the end of the run an agent was spawned for: a teammate, or an agent woken
  again by a message, runs on with no further event. An agent started before pulse loaded or reloaded has no
  `agent.end`; a loop pulse never saw start (the engine's own forks) has none at all; a PR opened any way but
  `gh pr create` has no `pr.opened`.
- **Same place, same rules as the record:** a file only its owner can read, never in a hosted session, nowhere
  without a home folder. Stricter than the record, a chat id that is not plain letters, digits, `_` and `-` gets no
  events file.
- **Never blocks a turn.** Writes are never waited for. The engine has no append, so each write reads and rewrites
  the file; events told while one is under way go out together in the next.
- **Retention:** when a write would take the file past about 1 MB, it keeps its newest half, cut at a line, so a file
  holds roughly the last 500 KB to 1 MB of a chat's history. Nothing else prunes it; deleting it is safe. recon keeps
  whatever longer history it wants itself.
- Written beside itself (`<sessionId>.events.jsonl.tmp`) and moved into place with `$.fs.rename`, so a write cut off
  partway loses only the lines it was adding, never the history before them. An engine with no `rename` gets one plain
  write, as the record's, and a reader skips a line that does not parse.

## Chat switcher (pulse 0.12.0; built)

One terminal as the main UI: pick a chat in pulse's all-chats list and this terminal resumes it, or start a new
chat here. recon never does this; it is read-only, and shows the same "running where" from the record.

- **Each chat in the list shows where it runs:** a button reading `here`, `open` (another process holds it, as
  `claude agents --json` lists it), `ended`, or `?` while `claude agents` can't say; its digit (1-9) picks it. A
  live chat says `busy` or `idle` (here: a turn, subagents, background shells or workflow runs going; elsewhere:
  `claude agents`'s status). Live chats first, as recon sorts them, then the ended ones (10 at most), the latest
  first. A record with no `endedAt` that `claude agents` does not list is `?`, never loaded: its process may have
  died, or it runs where `claude agents` does not look (a headless `claude -p` run is not listed, measured on 2.1.347).
  Picking it offers the resume command, to run once the person knows it is closed.
- **This project only.** `$.session.load({ id })` resumes only a chat of this project (the folder its transcript is
  in). Another project's chat is dim, and picking it offers the recon command to copy (`cd '<cwd>' && claude
  --resume <id>`, same safety rules: UUID-shaped id, no backslash or control character in the folder).
- **Leaving this chat** is free while nothing runs in it; with a turn, subagents, background shells or workflow runs
  going it asks first and names them. A yes stops the turn (`$.turn.abort`) and waits for it to end.
- **Switching to a chat open elsewhere** asks first, naming its pid and what ends with it, from its record
  (`auto.agentsOut`, `auto.shells`, `agents.workflows`; a record without `shells` says they are not known). On a
  yes, first what can still say no (nothing here waiting on the person, `claude agents` answering, the pid still
  holding that chat and not being this process, `kill -0` reaching it, this still the chat asked in; the pid is
  checked again just before the kill), then this chat's turn is stopped if asked about, then `kill <pid>`, then up to 10 s of
  `kill -0` until it has exited, then `claude agents` again, which must not list the chat. Only then is it loaded.
  Only an interactive session (`kind` said, `interactive`) with a pid of its own, in a process holding no other chat,
  is ended (a process can hold several conversations, and ending it ends them all); anything else is refused with
  the reason. A row with no usable pid still marks its chat live. **Never load a chat that is still
  live**, and never load anything while `claude agents` can't say. A kill that is
  refused (a sandbox) says so and offers the command to copy.
- **New chat:** `+`, or `/pulse --new`. `$.session.load({})` is refused by a host check on 2.1.347 ("takes { id },
  { messages } or both"), so pulse falls back to `{ messages: [] }`, which is `/clear`: a new session id in this
  folder.
- **`/pulse --switch <n or id>`** (the number in the list, the id, or a unique start of it) and **`/pulse --new`**,
  answered by the mod with no model turn. Where they ask, they show the pane on the all-chats view; the same
  command again (within two minutes of the question), or `y` there, is the yes. The switch itself starts once the command has answered. A number is the
  chat the list last drew that row for (kept by its id as drawn), never a place worked out afresh.

### Switching state

The pane keeps one `switching` value (`types/index.d.ts`, `Switching`), for the chat it was asked in (`from`; a chat
that changed any other way leaves it behind):

| `step` | Drawn as | Leaves by |
|---|---|---|
| `asked` | the question in a frame, `y: yes  n: no` | `y` (or the command again): checked afresh; goes if what it named still stands, else asks again. `n` clears it |
| `going` | one dim line (`Ending process 4242…`, `Switching to "Filters"…`) | the load (cleared), or a `note` saying why not |
| `note` | why it did not switch, the command to copy where one is offered, `c: copy  n: ok` | `n` |

A switch from a command that ends in a `note` also raises a toast, where the pane may not be on screen.

### Record fields (0.12.0, additive)

- `auto.shells`: background shells running, as the last Stop listed them (`background_tasks` of type `shell`); 0
  before the first.
- `auto.pid`: the process that holds the chat, as `claude agents --json` last said (asked once at start and by the
  open all-chats view, never in a turn's way); dropped as the chat ends. recon checks it against `claude agents`
  before trusting it.

Seen on build 2.1.347, with a probe mod and scratch chats: `$.session.load({ id })` from a deferred callback of a
command swaps the chat (`session.end` reason `resume`, no `session.start`), and the pane stays placed; an id of
another project rejects ("no session of that id is saved for this project"); `{ messages: [] }` starts a new chat
(`session.end` reason `clear`); `$.process.run(["kill", pid])` ends another interactive process, which exits
cleanly, and `kill -0` then fails; `sh -c 'echo $PPID'` run by `$.process.run` prints the engine's own pid (the one
`claude agents` lists), which pulse uses to never end its own process, apart from what `claude agents` says; after an
in-process swap `claude agents` named the new chat under that pid at once. A plugin's own `$.session.load` is not heard by its own `session.load` hook.

## Swarms: agents and workflow runs (pulse 0.10.0; built)

A chat's swarm shows in its own pane and, counted, on its line in every other chat's all-chats view, without a
100-agent swarm taking over the window.

- **Agents** (subagents and teammates, from `$.agent.list()`, nested ones included): the pane's Agents rule counts
  them by state at its right (`▶5 ◆1 ✔2 ✖1`). Up to 3 out, each has a row. Past that they fold into a line per type
  or tier, the most out first (`▶ tier-fast  ×40 · ✔58 ✖2`), at most 3 lines plus `+N more out`, and only the agents
  in trouble (waiting on the user, then failed) keep a row, at most 2.
- **Workflow runs**: no engine call lists them, so pulse counts them from events. The `Workflow` call's answer
  (task id, run id, name), each agent's `agent.spawn` (`workflow.runId`, `agentIndex`, the agent id), that agent's
  `turn.complete` (`answer` is done; `error` or `refusal` is failed; `aborted` is neither), and the run's end from
  `background_tasks` at each Stop and SubagentStop (a run no longer listed has ended) or from its notice
  (`<task-id>`, `<status>` completed, failed or killed). All of these were seen on a live run on build 2.1.347. The
  pane has a line per run: agents started, done once any agent's end is seen (`N agents · running` before that),
  failures, and age. An agent seen to fail gets a row of its own, at most 2. A run that ended stays 5 minutes, then
  folds into `+N earlier runs`; 3 runs at most have a line, and `+N more running` counts the rest. pulse only knows
  runs started while it ran.
- **Capped**: neither section can push the board's queue and steps off the pane. Each has a fixed line cap, and
  neither shows above the prompt (`inline`), where rows are scarce, or minimized, where the head counts them
  instead (`3 agents  wf 2`).
- **Other chats**: each chat's pulse writes the counts into its record as `agents` (additive; see
  `types/index.d.ts`, `Swarm`): `out`, `waiting`, `done`, `failed`, the same by `types` (10 at most), `workflows`
  running with their `workflowAgents`, `workflowDone` and `workflowFailed`, and the `runs` running or ended in the
  last 5 minutes (5 at most; the record is written again as one folds away, so an idle chat's list stays current).
  The all-chats line reads it: `▶ skillz  pulse: one plugin  ▶2 · wf 2 (112 agents)` (a chat with an open question
  shows `◆` and its question there instead).
  The record is written again within 2 seconds of a run changing, once for all the changes in that time.
- **recon** reads the same `agents` section and can show more of it, since a web page has room. pulse writes counts
  and recent runs, not every agent: the per-agent list stays the pane's.
- **Not built yet:** expanding one chat's swarm in the all-chats view, and per-agent rows of other chats.

## recon features (its job)

Ranked; start with the first three.

1. **Where your attention goes:** how long chats wait on you, which have stalled, one "needs you" queue across chats.
2. **Spend:** cost per day, project and model; burn rate; a budget alert.
3. **Orc and agent insight:** subagent cost and counts per tier, how often workers get stuck or escalate, Fable spend.
4. **Delivery:** PRs merged per day, time from first prompt to merge, autopilot passes and CI failures per PR.
5. **Context health:** chats near the context limit, how often they compact.
6. **Clutter:** leftover worktrees and branches across repos, each with a `/wrap` command to copy (recon does not run it).
7. **Timeline:** what happened across chats today, which could feed `/standup` and `/jarvis`.

## Fallback

Chats where pulse's mod never ran (plugin off, older chats, or a managed laptop whose policy blocks the mod) have no
record or a thin one. recon keeps its transcript reading for those, and only for those.

## Open questions

- How long records are kept, and who prunes them. (Events keep themselves to about 1 MB each; see above.)
- Per-subagent cost: pulse 0.11.0 puts the engine's figure on `agent.end` (`costUsd`) where it has one, but not for a
  workflow's agents, and only for agents pulse saw start. Whether recon can drop its subagent transcript reading.
