# pulse × recon: feature spec

Status: draft. This is the agreed direction; the details are open.

**Naming:** from 0.9.0 the pane and its engine are part of the `pulse` plugin, next to the board skill. They were
the cockpit plugin in 0.8.x (`/cockpit`) and pulse-live before that; `/cockpit` and `/pulse-live` stay as aliases for
one release, and `/pulse --open`, `--min`, `--hide`, `--all` and `--answer` are the controls now. The pane itself is
still titled Cockpit. Data paths (`~/.claude/pulse/…`, the board files) do not change, and record fields are only added to (`usage.at`, `usage.since`, `agents`). pulse acts on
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
pane state, `endedAt`, `usage` (context % and cost from `$.session.usage()`), and from pulse 0.10.0 `agents`, the
chat's swarm counted (see Swarms below). recon currently ignores `name` and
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

### Sections (planned)

pulse will write everything its panel shows as a list of generic sections, so recon can show any of them
without new code:

```json
"sections": [
  { "id": "summary",  "title": "Summary",   "text": "One or two sentences on what this chat is doing." },
  { "id": "agents",   "title": "Subagents", "rows": [ { "sym": "▶", "name": "tier-strong", "fact": "running tests" } ] },
  { "id": "trees",    "title": "Worktrees", "rows": [ { "sym": "·", "name": "../repo-feature", "fact": "branch feature, 2 ahead" } ] },
  { "id": "board",    "title": "Board",     "rows": [ { "sym": "✔", "name": "tests", "fact": "212 passing", "url": "…" } ] }
]
```

- A row is `{ sym, name, fact, url? }`, the same shape and symbols as a pulse board (`✔ ▶ ✖ ◆ ·`).
- A section is `{ id, title, text? , rows? , at? }`, where `at` is when it was last computed.
- **recon renders unknown section ids with one generic renderer** (title, then rows). "Enabling" a feature in recon
  means adding a custom view for its id (charts, links, history). Until then the generic view covers it.
- pulse collects these on its own throttle (about 5 s), whether or not its pane is open.

### Events for history (planned)

recon's observability needs facts with times, not just the latest state. pulse will append them to the record (or a
sibling `<sessionId>.events.jsonl`; open question), one per change:

| Event | Fields | Feeds |
|---|---|---|
| `question.asked` / `question.answered` | at, question | time spent waiting on you |
| `turn.start` / `turn.end` | at, usage snapshot | spend over time, burn rate |
| `agent.start` / `agent.end` | at, agent id, type or tier, model, outcome (`done`, `STUCK`, `NEEDS-USER`), cost if known | orc and agent insight |
| `pr.opened` / `pr.merged` | at, url | delivery |
| `compact` | at, context % before | context health |

## Chat switcher (pulse only; proposed, feasibility being checked)

One terminal as the main UI: pick a chat in pulse's all-chats list and this terminal resumes it, or start a new
chat in a repo, or end an idle one. recon never does this; it is read-only.

- **Each chat in the list shows where it runs:** here, open in another terminal, or ended. It also shows whether it
  is busy (a turn running, or subagents or background shells out) or idle.
- **Switching to a chat that is open elsewhere warns first.** Resuming it here ends it in the other terminal, so the
  warning names what would be lost, for example "2 subagents and 1 background shell running there — end them and
  switch?"
- Switching away from this chat follows the same rule: it is free when idle, and asks first when a turn, subagents
  or shells are still running.
- The record needs, per chat: the pid or terminal that holds it, busy or idle, and counts of running subagents and
  shells (**planned**). recon can show the same "running where" indicator, read-only.

Feasibility (engine build 2.1.341):
- **Switch:** `$.session.load({ id })` does what `/resume` does: between turns, terminal only, and only for chats of
  the same project. A chat in another repo can't be loaded this way.
- **New chat:** `$.session.load({})` starts a new chat, but only in this process's folder.
- **End another chat:** the engine has no call for it. The workaround is `claude agents --json`, which lists each live
  chat with its pid, session id, folder and status, then `$.process.run(["kill", pid])`. Whether the sandbox allows
  that kill is not checked.
- **Running elsewhere:** a chat listed by `claude agents --json` is open in another process; its status says busy or
  idle. Loading a chat that is still open elsewhere is undocumented, and two processes would write one transcript.
  So end it first (after the warning above), and never load it while it is still live.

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

- Events in the record, or in a sibling `.events.jsonl` file? (A sibling keeps the record small.)
- How long records and events are kept, and who prunes them.
- Whether pulse can see per-subagent cost, or recon must keep reading the subagent transcripts for it.
