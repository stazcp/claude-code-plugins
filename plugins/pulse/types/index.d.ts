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
}

/** How the pane stands: the whole board, a few lines of it, or not up. */
export type View = 'closed' | 'full' | 'compact'

/** One agent out (pending, running or waiting), as the pane lists it. */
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

/** This chat's agents out, as last looked at, and when. */
export type Agents = { sessionId: string; at: number; rows: Agent[] }

/** One worktree the chat or its agents work in. */
export type Worktree = { top: string; branch?: string; dirty: number }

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
  /** When its last turn ended. */
  lastTurnAt: string
  /** Its last activity: the latest of `updatedAt`, `lastTurnAt` and `turnStartedAt`, in ms. */
  lastAt: number
}

/** Every live chat of the last week, sorted, and when they were read. */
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
      /** This chat's agents out, as the open pane last looked. */
      agents: Shaped<Agents | null>
      /** The worktrees this chat and its agents work in, as last read. */
      worktrees: Shaped<Worktrees | null>
      /** Every live chat of the last week, for the all-chats view. */
      chats: Shaped<Chats | null>
      /** Whether the pane shows this chat's board or every chat. */
      panel: Panel
      /** The refresh press whose prompt is on its way in, by its number; none between. */
      refreshing: number | null
    }
  }
}
