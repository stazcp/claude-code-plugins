/** One row of the board's queue table. */
export type Unit = { sym: string; ref?: string; url?: string; name: string; state: string }

/** One row of the active unit's steps table. */
export type Step = { name: string; sym: string; fact: string }

/**
 * What the pulse skill writes to `$TMPDIR/pulse/<session id>.json` (before
 * 0.6.0, to `<git dir>/pulse/<session id>.json`, or outside a git repository
 * `~/.claude/pulse/boards/<session id>.json`): the board as printed.
 */
export type Board = {
  title: string
  /** One or two plain sentences on what is going on now; absent before pulse 0.8.0. */
  summary?: string
  units: Unit[]
  steps: Step[]
  needsYou?: { question: string; answers: string[] }
  /** When the skill wrote it, so a reader can show a board that lags `auto`. */
  writtenAt?: string
  /** The chat that wrote it. A record only ever carries its own chat's board. */
  sessionId?: string
}

/** The branch's PR as `gh` last told it; `checks` is `passed/total`. */
export type Pr = { number: number; url: string; state: string; checks: string }

/** What code reads at each turn end, for free. */
export type Auto = {
  branch?: string
  dirty?: number
  ahead?: number
  pr?: Pr
  /**
   * `working` while a turn runs; otherwise how the last one ended, `idle`
   * when it answered and at session start.
   */
  turn: 'idle' | 'working' | 'aborted' | 'error' | 'refusal'
  /** When the running turn started; only while `turn` is `working`. */
  turnStartedAt?: string
  agentsOut: number
  /** When the last turn ended; for a chat with no turn yet, when it started. */
  lastTurnAt: string
  /** When the chat ended: the person left, a /clear or a resume took its place. */
  endedAt?: string
  /**
   * Where the session runs inside the cmux terminal, so a reader can focus
   * it: cmux's own `CMUX_SURFACE_ID`, `CMUX_WORKSPACE_ID` and
   * `CMUX_SOCKET_PATH`. Absent outside cmux.
   */
  terminal?: { workspace?: string; surface: string; socket?: string }
  /**
   * Background shells running, as the session last listed them (at a turn's
   * end), from pulse 0.12.0; 0 before the first. Absent in an older record.
   */
  shells?: number
  /**
   * The process that holds the chat, as `claude agents --json` last said, from
   * pulse 0.12.0; absent until pulse has asked. A reader checks it still is.
   */
  pid?: number
}

/**
 * The session's context fill and cost as the engine counts them (the status
 * line's figures). Each is left out while the engine has none.
 */
export type Usage = {
  /** The last response's input against the model's context window, a whole percentage. */
  contextPercent?: number
  /** That input, in tokens. */
  contextTokens?: number
  /** The model's context window, in tokens. */
  contextWindow?: number
  /**
   * What the session has cost in US dollars since `since`, as `/cost` totals
   * it: an estimate, not the bill.
   */
  costUsd?: number
  /**
   * When the session these figures count from began, as an ISO time: the
   * engine's `$.session.usage().startedAt`. Absent where the engine says none.
   */
  since?: string
  /** When these figures were read, as an ISO time; absent where the clock said none. */
  at?: string
}

/** One chat's record; `v` is bumped on any breaking change. */
export type PulseRecord = {
  v: 1
  sessionId: string
  product: string
  cwd: string
  /** The chat's transcript, the JSON Lines file Claude Code keeps, by its full path. */
  transcriptPath: string
  /** When the record was written: when `auto` was read. */
  updatedAt: string
  auto: Auto
  /**
   * How the cockpit pane stands for this chat: `full` or `compact` while it
   * is on screen, `closed` otherwise, and once the chat or the mod has ended.
   */
  pane?: View
  /**
   * The chat's own name as the person last set it (`/rename`), read afresh at
   * every write; absent for a chat never renamed.
   */
  name?: string
  /**
   * The board this chat last wrote. Its `needsYou` is there only while it is
   * still open: written by the chat's main conversation (never a subagent), in
   * this process, and after the person's last prompt.
   */
  board?: Board
  /**
   * The file the chat's main conversation last said, in its own pulse call,
   * it wrote its board to: under that call's `$TMPDIR`, which may not be a
   * reader's. Absent until a pulse from 0.6.0 on has written one.
   */
  boardPath?: string
  /** The session's context fill and cost, as last measured. */
  usage?: Usage
  /**
   * This chat's agents and workflow runs, counted, from pulse 0.10.0: what the
   * all-chats view and recon read of a chat's swarm. Absent while it has none.
   */
  agents?: Swarm
  /**
   * What the pane shows, as generic sections a reader can draw without knowing
   * them, from pulse 0.11.0: `summary`, `board` and `trees`, each only while it
   * has something to say. The swarm stays its own field, `agents`.
   */
  sections?: Section[]
}

/** One row of a section: the same shape and symbols as a board's (`✔ ▶ ✖ ◆ ·`). */
export type SectionRow = { sym: string; name: string; fact: string; url?: string }

/**
 * One section of the record. `at` is when its content last changed, as an ISO
 * time: pulse looks again about every 5 seconds, and a look that finds the
 * same content leaves `at`, and the record, as they were.
 */
export type Section = { id: string; title: string; text?: string; rows?: SectionRow[]; at: string }

/**
 * One line of `~/.claude/pulse/sessions/<session id>.events.jsonl`, from pulse
 * 0.11.0: a fact with its time, appended as it happens. `at` is an ISO time.
 */
export type PulseEvent = { v: 1; at: string } & (
  | { type: 'question.asked' | 'question.answered'; question: string }
  | { type: 'turn.start'; usage?: Usage }
  | { type: 'turn.end'; reason: 'answer' | 'aborted' | 'refusal' | 'error'; durationMs?: number; usage?: Usage }
  | {
      type: 'agent.start'
      id: string
      /** The agent type it was spawned as (`orc:tier-strong`, `Explore`). */
      agentType: string
      description?: string
      model?: string
      /** The agent that spawned it; absent when the main conversation did. */
      parentId?: string
      /** A workflow run's agent: the run, and its place in it. */
      runId?: string
      index?: number
    }
  | {
      /** The end of the run it was spawned for; a teammate or an agent woken again runs on untold. */
      type: 'agent.end'
      id: string
      agentType: string
      model?: string
      /** How its run ended: its report's last `STUCK:` or `NEEDS-USER:` line, else `done`; `failed` on an error or refusal. */
      outcome: 'done' | 'STUCK' | 'NEEDS-USER' | 'failed' | 'aborted'
      /** What `/cost` credits it with, in US dollars; absent where the engine does not say (a workflow's agents). */
      costUsd?: number
      durationMs?: number
      runId?: string
      index?: number
    }
  | { type: 'pr.opened' | 'pr.merged'; url: string }
  | {
      type: 'compact'
      /** The context fill before it, a whole percentage. */
      contextPercent?: number
      trigger: 'manual' | 'auto' | 'plugin'
      tokensBefore?: number
      tokensAfter?: number
    }
)

/**
 * A chat's swarm, counted. Agents are the subagents and teammates the engine
 * still lists (it drops a finished one a while after it ends); workflow runs
 * are those this chat started while pulse ran.
 */
export type Swarm = {
  /** Agents out now: pending, running or waiting. */
  out: number
  /** Of those, the ones waiting on the person. */
  waiting: number
  /** Agents listed as completed, and as failed. */
  done: number
  failed: number
  /** The same counts by agent type without its plugin (`tier-fast`), the most out first; at most 10. */
  types: { type: string; out: number; done: number; failed: number }[]
  /** Workflow runs still running, and the agents those runs have started. */
  workflows: number
  workflowAgents: number
  /** Of those agents, the ones seen to finish, and to fail; 0 where the engine did not say. */
  workflowDone: number
  workflowFailed: number
  /** The runs running or ended in the last five minutes, the newest first; at most 5. */
  runs: {
    name: string
    status: Run['status']
    agents: number
    done: number
    failed: number
    startedAt: string
    endedAt?: string
  }[]
}

/** How the pane stands: the whole board, a few lines of it, or not up. */
export type View = 'closed' | 'full' | 'compact'

/**
 * One agent the engine lists, as the pane draws it: out (pending, running or
 * waiting), or finished (completed or failed), which is counted but has no
 * row unless it failed.
 */
export type Agent = {
  id: string
  status: string
  /** Its agent type, as spawned (`orc:tier-max`, `Explore`). */
  type: string
  /** Its latest progress summary, else the Agent call's description. */
  what: string
  /** When it started, in milliseconds since the epoch. */
  startTime: number
  /** The folder it works in. */
  cwd?: string
  /** The tool it last called, short: `Bash git status`, `Read lines.ts`. */
  tool?: string
}

/** This chat's agents, as last looked at, and when. */
export type Agents = { sessionId: string; at: number; rows: Agent[] }

/** One worktree the chat or its agents work in. */
export type Worktree = { top: string; branch?: string; dirty: number; ahead?: number }

/** The worktrees of this chat: its own root first, then its agents'. */
export type Worktrees = { sessionId: string; rows: Worktree[] }

/** One chat as the pane's all-chats view lists it, from its record. */
export type Chat = {
  sessionId: string
  product: string
  /** The chat's name, else its board's title; '' for neither. */
  title: string
  turn: Auto['turn']
  /** The board's symbols, from its steps when it has them, else its queue. */
  syms: string[]
  /** The board's open question. */
  question?: string
  contextPercent?: number
  agentsOut: number
  /** Its workflow runs still running, the agents they started, and those seen to fail (`agents` in its record). */
  workflows?: number
  workflowAgents?: number
  workflowFailed?: number
  /** When its last turn ended. */
  lastTurnAt: string
  /** Its last activity: the latest of `updatedAt`, `lastTurnAt` and `turnStartedAt`, in ms. */
  lastAt: number
  /** The folder it runs in, and the folder its transcript is kept in: its project. */
  cwd?: string
  project?: string
  /** True once its record says it ended. */
  isEnded?: true
  /** Its background shells, as its record last said; absent where the record does not say. */
  shells?: number
}

/** One chat open in a process, as `claude agents --json` prints it. */
/** `pid` absent where `claude agents` gave none usable: the chat is live all the same, with no process to end. */
export type Live = { sessionId: string; pid?: number; status: string; kind?: string }

/** Every chat open in a process, and when that was asked; `rows` null when `claude agents` could not say. */
export type LiveChats = { at: number; rows: Live[] | null }

/**
 * The chat switcher's state: a question waiting on the person's yes or no,
 * a switch under way, or what came of one. `from` is the chat it was asked
 * in: a switch made any other way leaves it behind.
 */
export type Switching = {
  from: string
  step: 'asked' | 'going' | 'note'
  /** When the question was put, in ms: a command's yes stands for two minutes of it. */
  at?: number
  /** The chat to switch to; absent for a new chat. */
  target?: string
  /** What the pane says: the question, what is under way, or what came of it; a status line first, then any more, each after a `\n`. */
  text: string
  /** The process a yes ends, as it was asked. */
  pid?: number
  /** A command to copy and run instead: another project's chat, or a process that would not end. */
  command?: string
  /** True where the target opens in a new tab of this terminal, not here: another project's chat. */
  isTab?: true
  /** True where a note about another project's chat offers to open it in a new tab (`t`). */
  canTab?: true
  /** True for a moment once its command is on the clipboard: the copy key reads `copied`. */
  isCopied?: true
  /** True where the question or note is a handoff's: a new chat here, after this chat's note. */
  isHandoff?: true
}

/**
 * A handoff under way: the chat whose note the model is writing, when it was
 * asked for, whether the skill's run for it has been submitted, the turn that
 * run started, and what was running here when the person said to leave it
 * (nothing, unless they were asked): the agents out by id, every id of each
 * workflow run running, and the background shells by count (the session names
 * none).
 */
export type Handoff = {
  sessionId: string
  at: number
  isSubmitted?: true
  turnId?: string
  agentIds: string[]
  shells: number
  runIds: string[]
}

/**
 * One workflow run this chat started, as its events told it: the Workflow
 * call's answer, each of its agents' spawns and turn ends, and the session's
 * list of background work or the run's notification for its end.
 */
export type Run = {
  /** The run's id (`wf_…`), which its agents' spawns carry. */
  runId?: string
  /** The background task the Workflow call answered with, which the run's end names. */
  taskId?: string
  /** The Workflow call that started it, which its agents' spawns carry too. */
  toolUseId?: string
  /** The script's `meta.name`, else `workflow` until the call says. */
  name: string
  /** When it was seen to start, and to end, in milliseconds since the epoch. */
  startedAt: number
  endedAt?: number
  /** How it stands: running, or how it ended (`completed` where only its leaving the list said so). */
  status: 'running' | 'completed' | 'failed' | 'killed'
  /** The agents its script started, and those whose turn ended with an answer or failed. */
  agents: number
  done: number
  failed: number
  /** The latest agents to fail, by their place in the run (from 1), and when; at most 2. */
  failures: { index: number; at: number }[]
  /** The agents still out, by id, each with its place in the run. */
  pending: Record<string, number>
}

/** This chat's workflow runs, how many older ones were let go, and when they were last looked at. */
export type Runs = { sessionId: string; at: number; rows: Run[]; earlier: number }

/** Every chat of the last week, live or ended, sorted, and when they were read. */
export type Chats = { at: number; rows: Chat[] }

/** What the pane's body shows: this chat's board, or every chat's row. */
export type Panel = 'board' | 'all'

/** `gh` answers by `<cwd>\n<branch>`, each with when it was asked. */
export type PrCache = Record<string, { at: number; pr: Pr | null }>

declare module 'claude-code' {
  interface PluginState {
    pulse: {
      prCache: Shaped<PrCache>
      /** This chat's record as last written, which the row and the pane draw. */
      record: Shaped<PulseRecord | null>
      /** How the pane stands, kept for the session. */
      view: View
      /** True while a turn of the main conversation runs. */
      isWorking: boolean
      /** The answer sent for the board's question, or why a press sent none. */
      answered: Shaped<{ key: string; sent?: string; note?: string } | null>
      /** What became of the ask for a board `/cockpit` (or the band's refresh) made, while the chat has none. */
      asking: string | null
      /**
       * The chat whose pane this mod has opened on its own, or whose pane the
       * person has already opened or closed: it is not opened again for it.
       */
      autoOpened: string | null
      /** When the person last sent the chat a prompt, by this mod's clock. */
      prompted: Shaped<{ sessionId: string; at: number } | null>
      /**
       * The board text the chat's main conversation last wrote, seen around its
       * own pulse Bash call, and when that call started.
       */
      vouched: Shaped<{ sessionId: string; text: string; at: number } | null>
      /** Board texts a subagent's tool call was seen to write: never vouched for. */
      foreign: Shaped<{ sessionId: string; texts: string[] } | null>
      /** This chat's agents, as the open pane last looked. */
      agents: Shaped<Agents | null>
      /** This chat's workflow runs, as their events told them. */
      workflows: Shaped<Runs | null>
      /** The worktrees this chat and its agents work in, as last read. */
      worktrees: Shaped<Worktrees | null>
      /** Every live chat of the last week, for the all-chats view. */
      chats: Shaped<Chats | null>
      /** Whether the pane shows this chat's board or every chat. */
      panel: Panel
      /** The refresh press whose prompt is on its way in, by its number; none between. */
      refreshing: number | null
      /** The chats open in a process, as `claude agents --json` last said. */
      live: Shaped<LiveChats | null>
      /** The chat switcher's question, switch under way, or note. */
      switching: Shaped<Switching | null>
      /** The handoff under way: its note asked for, and the turn writing it. */
      handoff: Shaped<Handoff | null>
    }
  }
}
