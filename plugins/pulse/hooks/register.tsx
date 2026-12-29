import { atom, read, update } from 'claude-code'
import type { AgentInfo, EngineInterface, Register } from 'claude-code'

import type {
  Agent,
  Agents,
  Auto,
  Board,
  Chat,
  Chats,
  Handoff,
  Live,
  LiveChats,
  Panel,
  Pr,
  PrCache,
  PulseEvent,
  PulseRecord,
  Runs,
  Section,
  SectionRow,
  Step,
  Switching,
  Unit,
  Usage,
  View,
  Worktree,
  Worktrees,
} from '../types'
import { ROOMY, allOf, askedOf, bandOf, chatOf, fit, labelOf, offered, paneOf, rowOf, shownOf as rowsShown, sortChats, toolOf } from './lines'
import type { Action, Answered, Line, Span } from './lines'
import { RECENT_MS, agentEnded, isRecent, launched, noticesOf, runEnded, runsOf, spawned, stillOut, swarmOf } from './swarm'
import type { Task } from './swarm'
import { notePathOf, noteIn, seed, starterOf } from './handoff'
import { folderOf, isCopyable, liveOf, nameOf as chatName, pickBy, picksOf, resumeOf, runningOf, tabOf, terminalOf, unendableOf } from './switch'
import type { Pick } from './switch'

// How long a `gh` answer stands, so a fast loop of turns asks once a minute.
const GH_TTL_MS = 60_000
// The most `gh` answers kept, so a session of any length stays small.
const CACHED = 50
// Git is local and is waited for, so it gets little time; `gh` goes to the
// network, and nothing waits for it.
const GIT_MS = 3_000
const GH_MS = 10_000
// How a turn can have ended; `working` is one that has not.
type Ended = Exclude<Auto['turn'], 'working'>
const ENDED: readonly string[] = ['idle', 'aborted', 'error', 'refusal'] satisfies Ended[]
const isEnded = (turn: unknown): turn is Ended => typeof turn === 'string' && ENDED.includes(turn)
// What `gh pr view` says on stderr when the branch has no PR.
const NO_PR = /no pull requests found/i
// Checks that did not run are not counted, so `3/3` can mean all green.
const UNCOUNTED = new Set(['SKIPPED', 'NEUTRAL'])
// An agent in one of these is still out; `idle` and the ended ones are not.
const OUT = new Set(['pending', 'running', 'waiting'])
// An agent in one of these is listed for the pane: out, or finished, which
// is counted. One stopped (`killed`) or a teammate between turns (`idle`) is not.
const LISTED = new Set([...OUT, 'completed', 'failed'])
// How long after a workflow run changes its chat's record is written again:
// a swarm of spawns writes it once in that time, not once a spawn.
const SWARM_MS = 2_000
// The pulse skill's own command, as the engine names it whether `/pulse` or
// `/pulse:pulse` was typed. The engine refuses this mod `/pulse` (the skill
// holds it), so it hooks the skill's run instead: a pane flag is answered
// here, and runs no skill and no model turn; anything else, `-r` included,
// goes on to the skill, which prints the board.
const SKILL_COMMAND = 'pulse:pulse'
// The pane's own command before 0.9.0, when it was the cockpit plugin's, and
// its name before that: each still works the pane, for one release.
const COMMAND = 'cockpit'
const ALIAS = 'pulse-live'
const PANE = 'cockpit'
const TITLE = 'Cockpit'
const USAGE = 'Usage: /cockpit, or /cockpit answer <number or answer>'
// `/cockpit answer <which>`: the answer by its number or its own words.
const ANSWERS = /^\s*answer(?:\s+(.*?))?\s*$/i
// `/pulse --open`, `--min`, `--hide`, `--all`, `--answer <which>`: the pane's
// controls. Only a line that is one of these whole is the pane's.
const FLAGS = /^\s*(--open|--min|--minimize|--hide|--all|--answer|--switch|--tab|--copy|--new|--handoff)(?:\s+(.*?))?\s*$/i
const FLAG_USAGE =
  'Usage: /pulse --open, --min, --hide, --all, --answer <number or answer>, --switch <number or chat id>, --tab <number or chat id>, --copy <number or chat id>, --new, or --handoff; /pulse alone prints the board.'
// What the skill is run with once a handoff is under way: its turn writes the
// note. `--handoff` itself reaches the skill only where this mod is not running,
// and `--handoff-note` typed by hand has its note written and nothing saved.
const HANDOFF_ARGS = '--handoff-note'
// What the pane says while the note is written.
const WRITING = 'Writing the handoff note…'
// The fewest cells a drawing is sized to, whatever the surface says it has.
const NARROW = 20
// The band the pane's head sits on: the theme's own fill for the person's
// prompts, a quiet one that each theme, light or dark, keeps its text
// readable on. A surface that has no such colour draws its own.
const BAND = 'userMessageBackground'
// The cells a callout's frame and padding take across.
const FRAME = 4
// The most answers that get a digit to press them by.
const DIGITS = 9
// The ways a chat ends. `unload` is not one: this mod alone was turned off,
// and the chat goes on.
const ENDS: readonly string[] = ['prompt_input_exit', 'clear', 'resume', 'logout', 'other']
const NO_RECORD =
  'No pulse record for this chat. One is written at each turn end, though never in a hosted session.'
// What `/cockpit` sends, as the person's prompt, when it opens the pane on
// a chat with no board of its own: the words that bring the pulse skill.
const ASK = 'Show the pulse board.'
// What the pane says of that ask, in place of saying there is no board.
const ASKING = 'Asking for a board…'
const BUSY = 'No board yet, and a turn is running: ask for /pulse once it ends.'
const UNASKED = 'Could not ask for a board: ask for /pulse.'
const MISSED =
  'Asked for a board, and none came back. Pulse 0.4.0 or later writes one where this pane reads it: check it is installed and its Bash call allowed, then ask for /pulse.'
const CUT = 'Asked for a board, but the turn ended before one came: /pulse asks again.'
// The consent a press of the band's refresh sends `ASK` with.
const REFRESHED = 'Pressed refresh on the pulse board, which asks for the board again'
// How often an open pane looks for a board written since the record was: a
// board printed mid-turn shows without waiting for the turn to end. Reading
// only; nothing is ever sent on the clock's account.
const POLL_MS = 3_000
// A chat id as the pulse skill takes one into a file name; any other is none.
const SAFE_ID = /^[A-Za-z0-9_-]+$/
// What marks the pulse skill's own Bash call: the heredoc its board rides in,
// however its quotes and spaces are written.
const PULSE_CALL = /<<-?\s*['"]?PULSE\b/
// The line pulse 0.6.0's Bash call prints once it has written the board: the
// file, under that call's own `$TMPDIR` (which the sandbox always lets it
// write) or, where that is not the user's alone, under the cache folder. This mod's `$TMPDIR` is not the sandbox's, so the path is taken from
// what the call printed, never worked out here.
const BOARD_LINE = /^pulse-board: (\/[^\n]*)$/m
// A folder only its owner can write, as `ls -ldn` shows it: a folder, not a
// link, with no group or other write bit and no access list (`+`); `@`
// (attributes) and `.` (a security context) give no one else a way in.
const OWN_DIR = /^d....[^w]..[^w].[.@]?$/
// The tools whose calls are watched: the pulse skill's Bash, and what a
// subagent writes a file with. A hook that
// may hear a tool turns off, for that tool, a web fetch's or search's move to
// the background and a served call's live output, so every other tool is left
// unheard.
// Spelled out, so the engine reads the matcher as these tools and no others.
const WATCHED = ['Bash', 'PowerShell', 'Edit', 'Write', 'NotebookEdit'] as const
// Prompts the engine says the person sent: their Enter at the prompt, their
// Remote Control client, the SDK host's own turn (the desktop app's typed
// prompt), their ping from Slack. Only these, and a plugin's sent as theirs,
// close a question. Any other prompt, and one with no origin at all (a host's
// own notice, an unclassified one, a channel's, a follow-up to an act), leaves
// it open: a question the person must close themselves beats one a notice took.
const THEIRS = new Set(['composer', 'bridge', 'sdk', 'slack-ping'])
/** Whether a prompt is the person's: an origin known to be theirs, and not a notice. */
const isTheirs = (origin: unknown, isMeta: unknown) => {
  const { kind, asUser } = (origin ?? {}) as { kind?: unknown; asUser?: unknown }
  if (isMeta === true || typeof kind !== 'string') return false

  return THEIRS.has(kind) || (kind === 'plugin' && asUser === true)
}
// How many board texts a subagent was seen to write are kept.
const FOREIGN = 20
// The least time between two looks at what one running agent last called,
// and how many of its newest messages a look reads.
const TOOL_MS = 5_000
const TOOL_LOOK = 4
// The all-chats view lists the chats active in the last week.
const WEEK_MS = 7 * 86_400_000
// The most of a chat's record the all-chats view reads; a bigger file is no record.
const RECORD_BYTES = 1_000_000
// How often pulse looks again at what its record's sections say, pane up or
// not: the worktrees, when the agents (or their folders) changed or a turn
// has ended since. A look that finds them as they were writes nothing.
const SECTIONS_MS = 5_000
// Past this many bytes a chat's events file keeps its newest half.
const EVENTS_BYTES = 1_000_000
// The most one `$.fs.read` answers: a file larger than this is read by its tail.
const READ_MOST = 4 * 1024 * 1024
// The most agents whose start is held, waiting for their end.
const STARTED = 1_000
// `gh pr create`, and the address of the PR it prints.
const PR_CREATE = /\bgh\s+pr\s+create\b/
const PR_URL = /https:\/\/[\x21-\x7e]{1,2000}?\/pull\/\d+/g
// A report's last line of this kind says how its agent ended.
const OUTCOME = /^\s*(STUCK|NEEDS-USER):/gm
// How long what `claude agents --json` said stands, and how long it may take.
const LIVE_MS = 3_000
const AGENTS_MS = 5_000
// How long a switch waits for another process to end, or this chat's turn
// to stop, and how often it looks.
const GONE_MS = 10_000
// How long cmux may take to open a tab.
const TAB_MS = 15_000
const GONE_POLL_MS = 250
// How long a question stands for `/pulse --switch` (or `--new`) again to be its yes.
const ASKED_MS = 120_000

const prCache = atom({ plugin: 'pulse', key: 'prCache' } as const, {} as PrCache, {
  shape: 'pr-cache-1',
})
// This chat's record as last written: what the row and the pane draw. None
// until the first write, and none where nothing is written (a hosted session).
const kept = atom({ plugin: 'pulse', key: 'record' } as const, null as PulseRecord | null, {
  shape: 'record-1',
})
// How the pane stands: whole, minimized, or not up. The row is drawn only
// while it is not up, so nothing is on screen twice.
const view = atom({ plugin: 'pulse', key: 'view' } as const, 'closed' as View)
// True while a turn of the main conversation runs: no answer is sent then.
const isWorking = atom({ plugin: 'pulse', key: 'isWorking' } as const, false)
// What became of the board's question: the answer sent for it, or why a
// press sent none. It names the question, so another question starts clean.
const answered = atom({ plugin: 'pulse', key: 'answered' } as const, null as Answered | null, {
  shape: 'answered-1',
})
// What became of the ask for a board `/cockpit` made, while the chat has
// none: a line for the pane. None once a board is in the record.
const asking = atom({ plugin: 'pulse', key: 'asking' } as const, null as string | null)
// The chat whose pane is the person's from now on: opened once on its own,
// or already opened or closed by the person. Never opened on its own again
// for that chat, so a pane they closed stays closed.
const autoOpened = atom({ plugin: 'pulse', key: 'autoOpened' } as const, null as string | null)
// What keeps a stale question off screen. A board's question is shown only
// while all three agree: the chat's main conversation wrote that very board
// (`vouched`), in its own pulse Bash call, after the person's last prompt
// (`prompted`), and no subagent's call was seen writing it (`foreign`).
// Anything else, including a board this process never saw written, shows
// with no question.
const prompted = atom(
  { plugin: 'pulse', key: 'prompted' } as const,
  null as { sessionId: string; at: number } | null,
  { shape: 'prompted-1' },
)
const vouched = atom(
  { plugin: 'pulse', key: 'vouched' } as const,
  null as { sessionId: string; text: string; at: number } | null,
  { shape: 'vouched-1' },
)
const foreign = atom(
  { plugin: 'pulse', key: 'foreign' } as const,
  null as { sessionId: string; texts: string[] } | null,
  { shape: 'foreign-1' },
)
// What the open pane lists beside the board: this chat's agents out, the
// worktrees it and they work in, and, in the all-chats view, every chat.
const agentsNow = atom({ plugin: 'pulse', key: 'agents' } as const, null as Agents | null, {
  shape: 'agents-2',
})
// This chat's workflow runs, as their events told them: no engine call lists
// them, so they are kept from the Workflow call, each agent's spawn and turn
// end, and the session's list of background work at each Stop.
const runs = atom({ plugin: 'pulse', key: 'workflows' } as const, null as Runs | null, {
  shape: 'workflows-1',
})
const trees = atom({ plugin: 'pulse', key: 'worktrees' } as const, null as Worktrees | null, {
  shape: 'worktrees-1',
})
const chats = atom({ plugin: 'pulse', key: 'chats' } as const, null as Chats | null, { shape: 'chats-1' })
const panel = atom({ plugin: 'pulse', key: 'panel' } as const, 'board' as Panel)
// The refresh press whose prompt is on its way in, by its number; none
// between. Taken before anything else, so of two presses one sends; given
// up when the prompt is in or the turn ends, or the send failed.
const refreshing = atom({ plugin: 'pulse', key: 'refreshing' } as const, null as number | null)
// The chats open in a process, as `claude agents --json` last said: what
// says where each chat runs, and that a chat is not live before it is loaded.
const live = atom({ plugin: 'pulse', key: 'live' } as const, null as LiveChats | null, { shape: 'live-1' })
// The chat switcher's question, a switch under way, or what came of one.
const switching = atom({ plugin: 'pulse', key: 'switching' } as const, null as Switching | null, {
  shape: 'switching-1',
})
// The handoff under way: the note asked for, and the turn that writes it.
const handoff = atom({ plugin: 'pulse', key: 'handoff' } as const, null as Handoff | null, {
  shape: 'handoff-1',
})
// The starter prompt the person set for a new chat after a handoff (the `handoffPrompt` option).
let starterTemplate: unknown
// The number the next refresh press takes.
let presses = 0
// This mod's prompts on their way in now (`submitAs`).
let outgoing = 0
// What became of a prompt `submitAs` was given: in, not sent because another
// of this mod's is on its way or a turn runs, or refused by the session.
type Sent = 'sent' | 'busy' | 'failed'

/**
 * The session's context fill and cost as the engine itself counts them (the
 * status line's figures), whichever it has; none when it has neither.
 */
const usageOf = (figures: {
  context?: { tokens?: number; window?: number; percent?: number }
  cost?: { usd?: number }
}): Usage | undefined => {
  const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const { percent, tokens, window } = figures.context ?? {}
  const usd = figures.cost?.usd
  const usage: Usage = {
    ...(isCount(percent) ? { contextPercent: Math.round(percent) } : {}),
    ...(isCount(tokens) ? { contextTokens: tokens } : {}),
    ...(isCount(window) && window > 0 ? { contextWindow: window } : {}),
    ...(isCount(usd) ? { costUsd: usd } : {}),
  }

  return Object.keys(usage).length === 0 ? undefined : usage
}

/**
 * The engine's usage figures now, with when they were read (`at`) and when
 * the session they count from began (`since`, the engine's `startedAt`);
 * none from an engine that has no such call, or has neither figure.
 */
const usageNow = async ($: EngineInterface): Promise<Usage | undefined> => {
  const figures = await Promise.resolve()
    .then(() => $.session.usage())
    .catch(() => undefined)
  const usage = figures === undefined ? undefined : usageOf(figures)
  if (usage === undefined) return undefined
  const at = await $.clock.now().catch(() => undefined)
  const { startedAt } = figures as { startedAt?: unknown }
  const isTime = (ms: unknown): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms > 0

  return {
    ...usage,
    ...(isTime(startedAt) ? { since: new Date(startedAt).toISOString() } : {}),
    ...(isTime(at) ? { at: new Date(at).toISOString() } : {}),
  }
}

/** The figures of a usage, without when they were read: what a new reading is compared by. */
const figuresOf = (usage: Usage | undefined) => {
  if (usage === undefined) return undefined
  const { at: _at, since: _since, ...figures } = usage

  return Object.keys(figures).length === 0 ? undefined : figures
}

/** A command's stdout, or undefined when it failed, timed out or is not there. */
const run = async (
  $: EngineInterface,
  argv: readonly string[],
  init: { cwd: string; timeoutMs: number; env?: Record<string, string> },
) => {
  const ran = await $.process.run(argv, init).catch(() => undefined)

  return ran?.exitCode === 0 ? ran.stdout : undefined
}

/** Branch, changed files and commits ahead, from one `git status --porcelain=v2 --branch`. */
const gitOf = (porcelain: string) => {
  const head = /^# branch\.head (.+)$/m.exec(porcelain)?.[1]
  const ahead = /^# branch\.ab \+(\d+) -\d+$/m.exec(porcelain)?.[1]

  return {
    // A detached HEAD has no branch, and a branch with no upstream no count ahead.
    ...(head === undefined || head === '(detached)' ? {} : { branch: head }),
    dirty: porcelain.split('\n').filter(line => line !== '' && !line.startsWith('#')).length,
    ...(ahead === undefined ? {} : { ahead: Number(ahead) }),
  }
}

/** `gh pr view --json` to `{ number, url, state, checks: "passed/total" }`. */
const prOf = (json: string): Pr | null => {
  try {
    const pr = JSON.parse(json) as Record<string, unknown>
    const { number, url, state, statusCheckRollup } = pr
    if (typeof number !== 'number' || typeof url !== 'string' || typeof state !== 'string') {
      return null
    }
    // A check run says how it ended in `conclusion`, a commit status in `state`.
    const checks = (Array.isArray(statusCheckRollup) ? statusCheckRollup : [])
      .map(one => {
        const { conclusion, state: status } = (one ?? {}) as Record<string, unknown>

        return typeof conclusion === 'string' && conclusion !== '' ? conclusion : status
      })
      .filter(ended => typeof ended !== 'string' || !UNCOUNTED.has(ended))
    const passed = checks.filter(ended => ended === 'SUCCESS').length

    return { number, url, state: state.toLowerCase(), checks: `${passed}/${checks.length}` }
  } catch {
    return null
  }
}

const keyOf = (cwd: string, branch: string) => `${cwd}\n${branch}`

/**
 * Asks `gh` for the branch's PR when the answer held is over a minute old,
 * and says whether it brought a new one. The ask is stamped before it is
 * made, so however fast the turns come it is made once a minute, and one
 * that fails (no network, a timeout) leaves the last answer standing.
 */
const refresh = async ($: EngineInterface, cwd: string, branch: string) => {
  const key = keyOf(cwd, branch)
  const now = await $.clock.now()
  const held = (await read($, prCache))[key]
  if (held !== undefined && now - held.at < GH_TTL_MS) return false

  const keep = (pr: Pr | null) =>
    update($, prCache, cache => {
      const { [key]: _, ...rest } = cache

      return Object.fromEntries(Object.entries({ ...rest, [key]: { at: now, pr } }).slice(-CACHED))
    })
  await keep(held?.pr ?? null)
  const ran = await $.process
    // The branch by name: by the time `gh` runs, another may be checked out.
    .run(['gh', 'pr', 'view', branch, '--json', 'number,url,state,statusCheckRollup'], {
      cwd,
      timeoutMs: GH_MS,
      // Never a question or an update notice: nobody is there to read one.
      env: { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' },
    })
    .catch(() => undefined)
  // Only `gh` saying the branch has none clears a PR. Anything else that is
  // not a PR (no `gh`, not signed in, no network, an answer that does not
  // read) is no answer, and the last one stands.
  const isNone = ran !== undefined && ran.exitCode !== 0 && NO_PR.test(ran.stderr)
  const pr = ran?.exitCode === 0 ? prOf(ran.stdout) : null
  if (pr === null && !isNone) return false
  await keep(pr)
  // Seen open, now merged: merged since this chat last asked.
  const was = held?.pr
  if (pr !== null && was !== undefined && was !== null && was.url === pr.url && was.state !== 'merged' && pr.state === 'merged') {
    tell($, () => ({ type: 'pr.merged', url: pr.url }))
  }

  return true
}

const rows = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(
    (row): row is Record<string, unknown> => typeof row === 'object' && row !== null,
  )

const isText = (value: unknown): value is string => typeof value === 'string'

/**
 * The board as the skill wrote it, held to the record's shape: only the
 * fields a reader is promised, a malformed row dropped, and nothing at all
 * when it is not a board.
 */
const boardOf = (json: string): Board | undefined => {
  try {
    const raw = JSON.parse(json) as Record<string, unknown> | null
    if (typeof raw !== 'object' || raw === null) return undefined
    const { title, summary, units, steps, needsYou, writtenAt, sessionId } = raw
    if (!isText(title) || !Array.isArray(units)) return undefined
    const asked = (needsYou ?? {}) as Record<string, unknown>
    // The model writes its own answers, and one of them may be sent as the
    // person's prompt: a list that is anything but strings is no list.
    const answers = Array.isArray(asked.answers) && asked.answers.every(isText) ? asked.answers : []

    return {
      title,
      units: rows(units).flatMap(({ sym, ref, url, name, state }): Unit[] =>
        isText(sym) && isText(name) && isText(state)
          ? [{ sym, ...(isText(ref) ? { ref } : {}), ...(isText(url) ? { url } : {}), name, state }]
          : [],
      ),
      steps: rows(steps).flatMap(({ name, sym, fact }): Step[] =>
        isText(name) && isText(sym) && isText(fact) ? [{ name, sym, fact }] : [],
      ),
      ...(isText(asked.question)
        ? {
            needsYou: { question: asked.question, answers },
          }
        : {}),
      ...(isText(summary) && summary.trim() !== '' ? { summary } : {}),
      ...(isText(writtenAt) ? { writtenAt } : {}),
      ...(isText(sessionId) ? { sessionId } : {}),
    }
  } catch {
    return undefined
  }
}

const basename = (path: string) => path.replace(/\/+$/, '').split('/').at(-1) ?? path

/**
 * Where a chat's board is read from. The file pulse 0.6.0 said it wrote,
 * under its `$TMPDIR`, once a call of it has said so, and then that file
 * alone: a board an older pulse left is not this chat's board once that file
 * is gone. Until then, where a pulse before 0.6.0 kept it: inside a
 * repository, a file of the chat's own in the worktree's git directory,
 * beside the one a pulse before 0.5.0 shared per worktree; outside one, a
 * file of the chat's own under the home folder. A git too old to say where
 * its directory is has neither of those.
 */
const pathsOf = (
  sessionId: string,
  home: string,
  gitDir: string | undefined,
  isRepo: boolean,
  printed: string | undefined,
) =>
  printed !== undefined
    ? [printed]
    : gitDir !== undefined
      ? SAFE_ID.test(sessionId)
        ? [`${gitDir}/pulse/${sessionId}.json`, `${gitDir}/pulse.json`]
        : []
      : isRepo
        ? []
        : [`${home}/.claude/pulse/boards/${sessionId}.json`]

/** The two lines of `git rev-parse`: this worktree's git directory and the shared one, absolute only. */
const gitDirsOf = async ($: EngineInterface, cwd: string) => {
  const dirs = await run(
    $,
    ['git', 'rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'],
    { cwd, timeoutMs: GIT_MS },
  )
  // A git too old for `--path-format` (before 2.31) prints the flag back and
  // relative paths: only an absolute path is taken.
  const [gitDir, common] = (dirs === undefined ? [] : dirs.split('\n')).map(dir =>
    dir.startsWith('/') ? dir : undefined,
  )

  return { gitDir, common, isRepo: dirs !== undefined }
}

/** Where this chat's board is read from, as the last record found it or afresh; none with no home. */
const boardAtOf = async ($: EngineInterface, sessionId: string) => {
  if (boardAt?.sessionId !== sessionId) {
    const [home, cwd] = await Promise.all([$.env.get('HOME'), $.session.cwd()])
    if (home === undefined || home === '') return undefined
    const { gitDir, isRepo } = await gitDirsOf($, cwd)
    const printed = await learnedOf($, sessionId, home)
    // Kept even when there is no file to look at, so git is not asked again.
    boardAt = { sessionId, paths: pathsOf(sessionId, home, gitDir, isRepo, printed) }
  }

  return boardAt
}

/** Has the chat's main conversation said it writes its board at `path`: read there first from now on. */
const learn = (sessionId: string, path: string) => {
  learned = { sessionId, path }
  if (boardAt?.sessionId === sessionId) {
    boardAt = { sessionId, paths: [path] }
  }
}

/**
 * The text of the first of a chat's board files there is; undefined when none
 * is. A file a pulse call printed is read only while `isOwnBoard` holds.
 */
const textOf = async ($: EngineInterface, paths: readonly string[]) => {
  for (const path of paths) {
    if (printedPaths.has(path) && !(await isOwnBoard($, path))) continue
    const text = await $.fs.read(path).catch(() => undefined)
    if (text !== undefined) return text
  }

  return undefined
}

/**
 * Whether a path is one pulse writes this chat's board to: absolute,
 * `pulse/<this chat's id>.json` (under a `$TMPDIR` or the cache folder),
 * nothing that climbs out, nothing that is not printable. Whose it is,
 * `isOwnBoard` says.
 */
const isBoardPath = (path: unknown, sessionId: string): path is string =>
  isText(path) &&
  SAFE_ID.test(sessionId) &&
  path.startsWith('/') &&
  path.endsWith(`/pulse/${sessionId}.json`) &&
  !path.split('/').includes('..') &&
  !/[\u0000-\u001f\u007f]/.test(path)

/** This user's id, from `id -u`; asked once per process. Undefined when it cannot be told. */
const uidOf = async ($: EngineInterface) => {
  uid ??= run($, ['id', '-u'], { cwd: '/', timeoutMs: GIT_MS }).then(out =>
    out !== undefined && /^\d+\n?$/.test(out) ? Number(out) : undefined,
  )
  const known = await uid
  if (known === undefined) uid = undefined

  return known
}

/**
 * Whether a board file a pulse call printed is this user's own to read, from
 * where no other user could have put or swapped it. One `ls -ldn` of the
 * file, its `pulse` folder and that folder's parent, none of them followed
 * if a link, must show the file a plain file of this user's, and both
 * folders this user's, real folders, with no group or other write bit. A
 * board under a shared folder such as `/tmp` fails. Asked before every read.
 */
const isOwnBoard = async ($: EngineInterface, path: string) => {
  const me = await uidOf($)
  if (me === undefined) return false
  const dir = path.slice(0, path.lastIndexOf('/'))
  const base = dir.slice(0, dir.lastIndexOf('/')) || '/'
  const listed = await run($, ['ls', '-ldn', '--', base, dir, path], { cwd: '/', timeoutMs: GIT_MS })
  const lines = (listed ?? '').split('\n').filter(line => !line.includes(' -> '))
  // A link's line ends with where it leads, so no line names it: it fails.
  const isOwn = (name: string, mode: RegExp) => {
    const [kind, , owner] = lines.find(line => line.endsWith(` ${name}`))?.split(/\s+/) ?? []

    return kind !== undefined && mode.test(kind) && Number(owner) === me
  }

  return isOwn(path, /^-/) && isOwn(dir, OWN_DIR) && isOwn(base, OWN_DIR)
}

/** The board file a pulse Bash call says it wrote, from what `next(e)` gave back; undefined for none. */
const printedOf = (done: unknown, sessionId: string) => {
  const { stdout } = ((done as { result?: unknown } | undefined)?.result ?? {}) as { stdout?: unknown }
  const path = isText(stdout) ? BOARD_LINE.exec(stdout)?.[1] : undefined
  if (!isBoardPath(path, sessionId)) return undefined
  printedPaths.add(path)

  return path
}

/** Tells of the PR a `gh pr create` call printed, from what `next(e)` gave back: the last address it printed. */
const opened = ($: EngineInterface, done: unknown) => {
  const { stdout } = ((done as { result?: unknown } | undefined)?.result ?? {}) as { stdout?: unknown }
  const url = isText(stdout) ? [...stdout.matchAll(PR_URL)].at(-1)?.[0] : undefined
  if (url !== undefined) tell($, () => ({ type: 'pr.opened', url }))
}

/**
 * The board file the chat's main conversation last said it wrote: learned
 * from its pulse call, or from the record an earlier run of this mod left.
 */
const learnedOf = async ($: EngineInterface, sessionId: string, home: string) => {
  if (learned?.sessionId !== sessionId) {
    const path = await $.fs
      .read(recordOf(home, sessionId))
      .then(text => (JSON.parse(text) as Partial<PulseRecord>).boardPath)
      .catch(() => undefined)
    const isPath = isBoardPath(path, sessionId)
    if (isPath) printedPaths.add(path)
    learned = { sessionId, ...(isPath ? { path } : {}) }
  }

  return learned.path
}

const recordOf = (home: string, sessionId: string) => `${home}/.claude/pulse/sessions/${sessionId}.json`
const eventsOf = (home: string, sessionId: string) => `${home}/.claude/pulse/sessions/${sessionId}.events.jsonl`

/** A section without when it was computed: what two looks are compared by. */
type Fresh = Omit<Section, 'at'>
const contentOf = (sections: readonly (Section | Fresh)[]) =>
  JSON.stringify(sections.map(({ at: _, ...rest }: Fresh & { at?: string }) => rest))

/**
 * What the pane shows, as sections any reader draws: the board's summary, the
 * board (its queue, then its steps) and the worktrees the chat and its agents
 * work in, each only while it has something to say. A section whose content
 * is as `before` had it keeps its time there; any other is stamped `at`.
 */
const sectionsOf = (
  board: Board | undefined,
  worktrees: readonly Worktree[],
  at: string,
  before: readonly Section[] = [],
): Section[] => {
  const units = (board?.units ?? []).map(
    ({ sym, ref, url, name, state }): SectionRow => ({
      sym,
      name,
      fact: ref === undefined || ref === '' ? state : `${state} · ${ref}`,
      ...(url === undefined ? {} : { url }),
    }),
  )
  const steps = (board?.steps ?? []).map(({ sym, name, fact }): SectionRow => ({ sym, name, fact }))
  const trees = worktrees.map(
    ({ top, branch, dirty, ahead }): SectionRow => ({
      sym: '·',
      name: basename(top),
      fact: [
        branch ?? '(detached)',
        dirty > 0 ? `${dirty} changed` : 'clean',
        ...(ahead !== undefined && ahead > 0 ? [`${ahead} ahead`] : []),
      ].join(' · '),
    }),
  )
  const fresh: Fresh[] = [
    ...(board?.summary === undefined ? [] : [{ id: 'summary', title: 'Summary', text: board.summary }]),
    ...(board === undefined ? [] : [{ id: 'board', title: 'Board', text: board.title, rows: [...units, ...steps] }]),
    ...(trees.length === 0 ? [] : [{ id: 'trees', title: 'Worktrees', rows: trees }]),
  ]

  return fresh.map(one => {
    const was = before.find(kept => kept.id === one.id)

    return { ...one, at: was !== undefined && contentOf([was]) === contentOf([one]) ? was.at : at }
  })
}

/** An event as it is told, before its `v` and time are put on it. */
type Told = PulseEvent extends infer E ? (E extends unknown ? Omit<E, 'v' | 'at'> : never) : never

// Events told, each in its place from the moment it is told, until written:
// one whose body is still being read holds back those told after it, so the
// file keeps the order things happened in. One write at a time takes every
// ready one there is, so a burst (a workflow's agents) is one write.
type Slot = { isReady: boolean; sessionId?: string; line?: string }
const told: Slot[] = []
let isTelling = false

/**
 * Appends an event to its chat's events file, stamped now, behind whatever is
 * being written: never waited for, so no turn is held by it. `body` is read
 * once the time is taken; an event it answers none for is not told.
 */
const tell = ($: EngineInterface, body: () => Promise<Told | undefined> | Told | undefined) => {
  const slot: Slot = { isReady: false }
  told.push(slot)
  void (async () => {
    try {
      const [sessionId, at] = await Promise.all([$.session.id(), $.clock.now()])
      const event = await body()
      if (event !== undefined) {
        slot.sessionId = sessionId
        slot.line = JSON.stringify({ v: 1, at: new Date(at).toISOString(), ...event })
      }
    } finally {
      slot.isReady = true
      await flush($)
    }
  })().catch(() => undefined)
}

/** Writes every event that is ready, in the order told, up to the first still being read. */
const flush = async ($: EngineInterface) => {
  if (isTelling) return
  isTelling = true
  try {
    while (told[0]?.isReady === true) {
      const waiting = told.findIndex(slot => !slot.isReady)
      const batch = told.splice(0, waiting === -1 ? told.length : waiting)
      for (const of of new Set(batch.flatMap(slot => (slot.sessionId === undefined ? [] : [slot.sessionId])))) {
        const lines = batch.flatMap(slot => (slot.sessionId === of && slot.line !== undefined ? [slot.line] : []))
        await append($, of, lines).catch(() => undefined)
      }
    }
  } finally {
    isTelling = false
  }
}

/** A text's length in UTF-8 bytes. */
const bytesOf = (text: string) => {
  let bytes = 0
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    const isPair = code >= 0xd800 && code < 0xdc00
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : isPair ? 4 : 3
    if (isPair) i += 1
  }

  return bytes
}

/** The newest whole lines of `text` that come to at most `most` bytes. */
const newestOf = (text: string, most: number) => {
  let bytes = 0
  let from = text.length
  while (from > 0) {
    const code = text.charCodeAt(from - 1)
    const isPair = code >= 0xdc00 && code < 0xe000
    const size = code < 0x80 ? 1 : code < 0x800 ? 2 : isPair ? 4 : 3
    if (bytes + size > most) break
    bytes += size
    from -= isPair ? 2 : 1
  }
  if (from === 0 || text[from - 1] === '\n') return text.slice(from)
  const line = text.indexOf('\n', from)

  return line === -1 ? '' : text.slice(line + 1)
}

/**
 * Adds lines to a chat's events file, beside its record and under the same
 * rules: never in a hosted session, nowhere with no home. Past `EVENTS_BYTES`
 * the file keeps its newest half, cut at a line. This API has no append, so
 * the file is read and written whole, at most about a megabyte: written
 * beside it and moved over it in one step, so a write cut off partway (a
 * full disk) loses the lines it was adding and never the history before
 * them. An engine with no `$.fs.rename` gets the one plain write.
 */
const append = async ($: EngineInterface, sessionId: string, lines: readonly string[]) => {
  const [home, info] = await Promise.all([$.env.get('HOME'), $.session.info()])
  if (home === undefined || home === '' || info.isHosted === true || !SAFE_ID.test(sessionId)) return
  const file = eventsOf(home, sessionId)
  const before = await $.fs.read(file).catch(async (error: unknown) => {
    if (/ENOENT/.test(String((error as { message?: unknown } | undefined)?.message ?? error))) return ''
    // Too big to read whole (not of this mod's making): its newest part. Any
    // other failure writes nothing, so no history is lost to it.
    const { size } = await $.fs.stat(file)
    if (size <= READ_MOST) throw error
    const tail = await $.fs.read(file, { offset: Math.max(0, size - EVENTS_BYTES / 2) })

    return tail.slice(tail.indexOf('\n') + 1)
  })
  // A line a write was cut off in is left as it is, and the next starts afresh.
  const text = `${before}${before === '' || before.endsWith('\n') ? '' : '\n'}${lines.join('\n')}\n`
  const isOver = text.length * 3 > EVENTS_BYTES && bytesOf(text) > EVENTS_BYTES
  const whole = isOver ? newestOf(text, EVENTS_BYTES / 2) : text
  const beside = `${file}.tmp`
  await $.fs.write(beside, whole)
  // A write that rejects above has left the file as it was. A rename the
  // engine does not have (or refuses) falls back to writing the file in place.
  await Promise.resolve()
    .then(() => $.fs.rename(beside, file))
    .catch(async () => {
      await $.fs.write(file, whole)
      await $.fs.remove(beside).catch(() => undefined)
    })
}

/** The usage as an event carries it: the figures and what they count from, the event's own time standing for when. */
const snapshotOf = (usage: Usage | undefined) => {
  if (usage === undefined) return {}
  const { at: _, ...rest } = usage

  return { usage: rest }
}

/** How an agent's run ended: its report's last `STUCK:` or `NEEDS-USER:` line, else done. */
const outcomeOf = (reason: string, answer: string) => {
  if (reason === 'aborted') return 'aborted' as const
  if (reason !== 'answer') return 'failed' as const
  const said = [...answer.matchAll(OUTCOME)].at(-1)?.[1]

  return said === 'STUCK' || said === 'NEEDS-USER' ? said : ('done' as const)
}

// The agents seen to start in this process, by id, until their end is told.
const started = new Map<string, { agentType: string; model?: string; runId?: string; index?: number }>()

/** The board less its question. */
const unasked = ({ needsYou: _, ...rest }: Board): Board => rest

/**
 * The board a pulse call's own command carries: its heredoc's body, read as
 * the shell reads a quoted one, from the line after the redirect to the line
 * that is the delimiter alone. Undefined when the command holds no whole one.
 */
const boardIn = (command: string) => {
  const start = PULSE_CALL.exec(command)
  const body = start === null ? -1 : command.indexOf('\n', start.index)
  if (start === null || body === -1) return undefined
  const isTabbed = start[0].startsWith('<<-')
  const lines = command.slice(body + 1).split('\n')
  const end = lines.findIndex(line => (isTabbed ? line.replace(/^\t+/, '') : line) === 'PULSE')
  if (end === -1) return undefined

  return boardOf(lines.slice(0, end).join('\n'))
}

/**
 * Whether two boards say the same, setting aside the two fields pulse's call
 * fills in as it writes (`writtenAt`, `sessionId`).
 */
const isSameBoard = (one: Board, other: Board) => {
  const said = ({ writtenAt: _, sessionId: __, ...rest }: Board) => JSON.stringify(rest)

  return said(one) === said(other)
}

/**
 * The chat's board, from the text of its file. None when another chat wrote
 * it, or a subagent of this one. Its question only while it is still open:
 * this very text is the one the chat's main conversation was seen writing,
 * after the person's last prompt. Whatever cannot be told is not open.
 */
const boardFor = async ($: EngineInterface, sessionId: string, text: string | undefined) => {
  const written = text === undefined ? undefined : boardOf(text)
  if (text === undefined || written === undefined || written.sessionId !== sessionId) return undefined
  const [mine, theirs, asked] = await Promise.all([read($, vouched), read($, foreign), read($, prompted)])
  // Kept across chats: a text names its chat, so another chat's never matches.
  if (theirs?.texts.includes(text)) return undefined
  const isOpen =
    mine?.sessionId === sessionId && mine.text === text && (asked?.sessionId !== sessionId || mine.at > asked.at)

  return isOpen || written.needsYou === undefined ? written : unasked(written)
}

/**
 * The record a drawing or a press may use: this chat's own, and its question
 * only when the record was written after the person's last prompt.
 */
const shownOf = async ($: EngineInterface): Promise<PulseRecord | null> => {
  const [held, sessionId, asked] = await Promise.all([read($, kept), $.session.id(), read($, prompted)])
  if (held === null || held.sessionId !== sessionId) return null
  const isStale = asked?.sessionId === sessionId && asked.at >= Date.parse(held.updatedAt)

  return isStale && held.board?.needsYou !== undefined ? { ...held, board: unasked(held.board) } : held
}

/**
 * The question a kept record holds open for this chat: none when the record
 * was written before the person's last prompt (`asked`), which closed it,
 * though a write already under way put it back.
 */
const openOf = (
  held: PulseRecord | null | undefined,
  asked: { sessionId: string; at: number } | null,
  sessionId: string,
) => {
  if (held?.sessionId !== sessionId) return undefined
  const isStale = asked?.sessionId === sessionId && asked.at >= Date.parse(held.updatedAt)

  return isStale ? undefined : held.board?.needsYou?.question
}

/** Notes the person's prompt: every question asked before it is closed. */
const prompt = async ($: EngineInterface) => {
  const [sessionId, at, held, was] = await Promise.all([
    $.session.id(),
    $.clock.now(),
    read($, kept),
    read($, prompted),
  ])
  await update($, prompted, () => ({ sessionId, at }))
  // A question the record still holds open was open until now: this answers it.
  const question = openOf(held, was, sessionId)
  if (question !== undefined) tell($, () => ({ type: 'question.answered', question }))
  await update($, kept, held =>
    held?.sessionId === sessionId && held.board?.needsYou !== undefined ? { ...held, board: unasked(held.board) } : held,
  )
}

/**
 * The chat's name as the person last set it with `/rename`: the last
 * `custom-title` line of its transcript. Read afresh each time, so a rename
 * shows at the next write; none for a chat never renamed.
 */
const nameOf = async ($: EngineInterface, transcriptPath: string, sessionId: string, cwd: string) => {
  if (transcriptPath === '') return undefined
  const lines = await run($, ['grep', '-F', '"type":"custom-title"', transcriptPath], { cwd, timeoutMs: GIT_MS })
  for (const line of (lines ?? '').split('\n').reverse()) {
    try {
      const { customTitle, sessionId: of } = JSON.parse(line) as Record<string, unknown>
      if (isText(customTitle) && customTitle.trim() !== '' && (of === undefined || of === sessionId)) {
        named = { sessionId, name: customTitle.trim() }

        return named.name
      }
    } catch {
      // Not a line of JSON: the next one up.
    }
  }

  // A transcript keeps a rename once written, so a read that finds none (one
  // that ran out of time on a long transcript, say) keeps the name last found.
  return named?.sessionId === sessionId ? named.name : undefined
}

// The chat's name as last read from its transcript.
let named: { sessionId: string; name: string } | undefined
// How this chat's last turn ended and when, for a rewrite that comes after it.
let last: { sessionId: string; turn: Ended; lastTurnAt: string } | undefined
// The turn this chat has running, and since when; none between turns.
let running: { sessionId: string; since: string } | undefined
// One write at a time, so two never cross in the file.
let writing: Promise<unknown> = Promise.resolve()
// The chat that last ended in this process, whose record is closed: nothing
// still on its way (a rewrite waiting on `gh`, say) is to open it again.
let ended: string | undefined
// Whether the pane opens on its own, once per chat: the `openPane` option.
let isAutoOpen = true
// The Claude Code the cockpit is built for. On an older one that still loads
// this module (pulse states no engines floor, so its skill installs on any),
// the cockpit stays off: no command, no row, no pane, no record, and
// `/pulse`'s flags go on to the skill, which says the pane is not here.
const FLOOR = [2, 1, 332] as const
// The engine's answer, asked once per load: a write can come before
// `session.start` has asked, and waits on it.
let fits: Promise<boolean> | undefined

/** Whether the cockpit is off here: asked of the engine once per load, and waited on by every hook. */
const isOffNow = async ($: EngineInterface) => !(await (fits ??= engineFits($)))

/** Whether this engine is at least `FLOOR`; an engine that cannot say is not. */
const engineFits = async ($: EngineInterface) => {
  const said = await Promise.resolve()
    .then(() => $.session.version())
    .catch(() => undefined)
  const parts = /^(\d+)\.(\d+)\.(\d+)/.exec(said?.base ?? said?.version ?? '')
  if (parts === null) return false
  const [major, minor, patch] = parts.slice(1).map(Number) as [number, number, number]
  const [a, b, c] = FLOOR

  return major !== a ? major > a : minor !== b ? minor > b : patch >= c
}
// Where the last record looked for its chat's board, for the open pane to look again.
let boardAt: { sessionId: string; paths: string[] } | undefined
// The board file the chat's main conversation last said it wrote, under its
// own `$TMPDIR`; looked for once per chat, so `path` absent is none yet.
let learned: { sessionId: string; path?: string } | undefined
// Every board file a pulse call printed: read only once `isOwnBoard` says so.
const printedPaths = new Set<string>()
// This user's id, as `id -u` says.
let uid: Promise<number | undefined> | undefined
// Main pulse calls running now, and how many have started: a subagent call
// that any of them overlapped cannot say who left the board, so marks none.
let pulseCalls = 0
let pulseSeq = 0
// How many chats have ended in this process: a pulse call its chat's end
// overlapped vouches for nothing.
let endSeq = 0
// True while the open pane looks for a board on the clock.
let isWatching = false
// True while the open pane looks at the agents out on the clock.
let isTracking = false
// When each running agent's latest tool was last looked for.
const toolAt = new Map<string, number>()
// Each folder's worktree, as `git rev-parse --show-toplevel` said once.
const tops = new Map<string, string>()
// The agents (and their folders) the worktrees were last read for.
let treesFor: string | undefined
// Each record file of the all-chats view as last read, by its size and time.
const chatFiles = new Map<string, { stamp: string; chat: Chat | undefined }>()
// The main conversation's running turn, by the id its start carried: what a
// switch away from this chat stops.
let turnNow: { sessionId: string; turnId: string } | undefined
// This chat's background shells, as the session last listed them (each
// Stop's `background_tasks`).
let shellsHere: { sessionId: string; count: number } | undefined
/** This chat's background shells as last listed; 0 before any list, or for another chat's. */
const shellsOf = (sessionId: string) => (shellsHere?.sessionId === sessionId ? shellsHere.count : 0)

/**
 * Writes this chat's record, and answers with the chat, folder and branch it
 * is on. Every read that fails leaves its field out. `turn` is `working` as
 * a turn starts, or how one just ended; with none (a start, a rewrite) the
 * record keeps what it said. `only` names the chat a rewrite is for: by the
 * time it runs, a /clear or a resume may have put another in its place, and
 * then nothing is written.
 */
const write = async ($: EngineInterface, turn?: Auto['turn'], only?: string) => {
  const [sessionId, cwd, info, home, agents, at] = await Promise.all([
    $.session.id(),
    $.session.cwd(),
    $.session.info(),
    $.env.get('HOME'),
    $.agent.list().catch(() => []),
    $.clock.now(),
  ])
  // A hosted session's disk is not the person's, and no home is nowhere to write.
  if (home === undefined || home === '' || info.isHosted === true) return undefined
  if (only !== undefined && sessionId !== only) return undefined
  // A chat that has ended has its last record, marked so: a rewrite still on
  // its way (one waiting on `gh`, say) is not to undo that.
  if (sessionId === ended) return undefined

  const file = recordOf(home, sessionId)
  const now = new Date(at).toISOString()
  if (turn === 'working') running = { sessionId, since: now }
  else if (turn !== undefined) {
    last = { sessionId, turn, lastTurnAt: now }
    running = undefined
  }
  // Another chat in this process (a /clear, a resume) is not this one.
  if (last?.sessionId !== sessionId) last = undefined
  if (running?.sessionId !== sessionId) running = undefined
  // A start after a reload or a resume: the record on disk knows the last turn.
  last ??= await $.fs
    .read(file)
    .then(text => {
      const { auto } = JSON.parse(text) as Partial<PulseRecord>

      // A record left saying `working` is of a turn that never ended here.
      return auto !== undefined && isEnded(auto.turn) && typeof auto.lastTurnAt === 'string'
        ? { sessionId, turn: auto.turn, lastTurnAt: auto.lastTurnAt }
        : undefined
    })
    .catch(() => undefined)
  // A chat with no turn yet is idle since it started.
  last ??= { sessionId, turn: 'idle', lastTurnAt: now }

  // This worktree's git directory, where the skill keeps the board, and the
  // one all worktrees share, whose folder names the product. A git too old to
  // give them as absolute paths leaves the record the branch facts, no board,
  // and the session's folder for its product.
  const { gitDir, common, isRepo } = await gitDirsOf($, cwd)
  const status = isRepo
    ? await run($, ['git', '--no-optional-locks', 'status', '--porcelain=v2', '--branch'], {
        cwd,
        timeoutMs: GIT_MS,
      })
    : undefined
  const git = status === undefined ? undefined : gitOf(status)
  // Only what `gh` last said: asking it is `refresh`'s, and is never waited for.
  const pr =
    git?.branch === undefined
      ? undefined
      : ((await read($, prCache))[keyOf(cwd, git.branch)]?.pr ?? undefined)
  const printed = await learnedOf($, sessionId, home)
  const boardPaths = pathsOf(sessionId, home, gitDir, isRepo, printed)
  // The board is this chat's only when this chat wrote it: another chat's
  // board, and the question on it, is not carried into this record.
  const board = await boardFor($, sessionId, await textOf($, boardPaths))
  boardAt = { sessionId, paths: boardPaths }
  const name = await nameOf($, info.transcriptPath, sessionId, cwd)
  // The pane as it actually stands: one the engine no longer has (closed by
  // its mark, or gone with a /clear) is not up, and one it has but nobody
  // sees is not on screen.
  const up = await $.ui
    .panes()
    .then(panes => panes.find(one => one.id === PANE))
    .catch(() => undefined)
  if (up === undefined) await closeView($).catch(() => undefined)
  const shown_ = await read($, view)
  const pane: View = up !== undefined && up.isShown && up.isPlaced ? shown_ : 'closed'
  const [workspace, surface, socket, usage, open] = await Promise.all([
    $.env.get('CMUX_WORKSPACE_ID'),
    $.env.get('CMUX_SURFACE_ID'),
    $.env.get('CMUX_SOCKET_PATH'),
    usageNow($),
    read($, live).catch(() => null),
  ])
  // The process that holds this chat, as `claude agents` last said; never asked here.
  const pid = open?.rows?.find(row => row.sessionId === sessionId)?.pid
  // A bare repository has no folder above its git directory: it is the name.
  const root = common === undefined ? cwd : common.replace(/\/\.git\/?$/, '')
  const swarm = swarmOf(
    agentsOf(agents, []),
    runsOf(await read($, runs).catch(() => null), sessionId),
    at,
  )
  // The sections, each keeping its time while its content is as last written.
  const [worktrees, before, wasAsked] = await Promise.all([
    read($, trees).catch(() => null),
    read($, kept).catch(() => null),
    read($, prompted).catch(() => null),
  ])
  const held = before?.sessionId === sessionId ? before : undefined
  // A new process (a resume, a restart) has none kept: the record on disk
  // knows when each section last changed.
  const earlier =
    held !== undefined
      ? held.sections
      : await $.fs
          .read(file)
          .then(text => {
            const { sessionId: of, sections: was } = JSON.parse(text) as Partial<PulseRecord>

            return of === sessionId && Array.isArray(was)
              ? was.filter((one): one is Section => isText((one as Partial<Section> | null)?.id) && isText(one.at))
              : undefined
          })
          .catch(() => undefined)
  const sections = sectionsOf(board, worktrees?.sessionId === sessionId ? worktrees.rows : [], now, earlier)

  const pulse: PulseRecord = {
    v: 1,
    sessionId,
    product: basename(root),
    cwd,
    transcriptPath: info.transcriptPath,
    updatedAt: now,
    auto: {
      ...git,
      ...(pr === undefined ? {} : { pr }),
      turn: running === undefined ? last.turn : 'working',
      ...(running === undefined ? {} : { turnStartedAt: running.since }),
      agentsOut: agents.filter(one => OUT.has(one.status)).length,
      shells: shellsOf(sessionId),
      ...(pid === undefined ? {} : { pid }),
      lastTurnAt: last.lastTurnAt,
      ...(surface === undefined
        ? {}
        : {
            terminal: {
              ...(workspace === undefined ? {} : { workspace }),
              surface,
              ...(socket === undefined ? {} : { socket }),
            },
          }),
    },
    pane,
    ...(name === undefined ? {} : { name }),
    ...(board === undefined ? {} : { board }),
    ...(printed === undefined ? {} : { boardPath: printed }),
    ...(usage === undefined ? {} : { usage }),
    ...(swarm === undefined ? {} : { agents: swarm }),
    ...(sections.length === 0 ? {} : { sections }),
  }

  // The chat may have ended while git was read: its record is then no longer
  // this process's to draw, nor its file's to take without its end.
  if (sessionId === ended) return undefined
  // Kept for the row and the pane first, which draw it whether or not the
  // disk takes the file.
  await update($, kept, () => pulse).catch(() => undefined)
  // A question the record did not hold open before is asked now.
  // Not one a prompt of the person's has closed since this write began: that
  // prompt answered it, though the board was read before it came.
  const question = board?.needsYou?.question
  const isAnswered = wasAsked?.sessionId === sessionId && wasAsked.at >= at
  if (question !== undefined && !isAnswered && question !== openOf(held, wasAsked, sessionId)) {
    tell($, () => ({ type: 'question.asked', question }))
  }
  // A board has come: there is nothing left to say about asking for one.
  if (board !== undefined) await update($, asking, () => null).catch(() => undefined)
  // One plain write: this API has no rename to make it one step, so a reader
  // can meet the file part written and must keep its last good copy.
  await $.fs.write(file, `${JSON.stringify(pulse, null, 2)}\n`)

  return { sessionId, cwd, branch: git?.branch }
}

const queued = ($: EngineInterface, turn?: Auto['turn'], only?: string) => {
  const next = writing.then(async () => ((await (fits ??= engineFits($))) ? write($, turn, only) : undefined))
  writing = next.catch(() => undefined)

  return next
}

/**
 * Marks a chat's record ended: when, and no longer in any terminal, so a
 * reader does not point at a surface the chat has left. The file as it
 * stands is all this reads, since the chat may already be another's.
 */
const end = ($: EngineInterface, sessionId: string, isEnd = true) => {
  const next = writing.then(async () => {
    if (!(await (fits ??= engineFits($)))) return
    const [home, at] = await Promise.all([$.env.get('HOME'), $.clock.now()])
    if (home === undefined || home === '') return
    const file = recordOf(home, sessionId)
    const pulse = JSON.parse(await $.fs.read(file)) as PulseRecord
    const now = new Date(at).toISOString()
    // This mod alone turned off: the chat goes on, with no pane drawn for it.
    if (!isEnd) {
      await $.fs.write(file, `${JSON.stringify({ ...pulse, updatedAt: now, pane: 'closed' }, null, 2)}\n`)

      return
    }
    const { terminal: _, turnStartedAt: __, pid: ___, ...auto } = pulse.auto
    // A turn cut off by the end did not answer.
    const turn = auto.turn === 'working' ? 'aborted' : auto.turn
    const gone: PulseRecord = {
      ...pulse,
      updatedAt: now,
      pane: 'closed',
      auto: { ...auto, turn, endedAt: now },
    }
    await $.fs.write(file, `${JSON.stringify(gone, null, 2)}\n`)
  })
  writing = next.catch(() => undefined)

  return writing
}

/**
 * Writes the record from what is at hand, which is all the event waits for,
 * then lets `gh` be asked behind it: a new answer writes the record again,
 * for the chat that asked and no other.
 */
const record = async ($: EngineInterface, turn?: Auto['turn']) => {
  const on = await queued($, turn)
  // A turn's end may have moved any worktree: the next look reads them all.
  if (isEnded(turn)) treesFor = undefined
  beat($)
  // A pane still up for a chat that a /clear or a resume put in its place
  // looks for that chat's board from its first turn. Its worktrees are read
  // again as a turn ends.
  if ((await read($, view)) !== 'closed') {
    watch($)
    track($)
    // Not waited for: a turn does not start or end behind git and the agents.
    void survey($, isEnded(turn)).catch(() => undefined)
  }
  if (on?.branch === undefined) return
  const { sessionId, cwd, branch } = on
  void refresh($, cwd, branch)
    .then(isNew => (isNew ? queued($, undefined, sessionId) : undefined))
    .catch(() => undefined)
}

/**
 * Sets how the pane stands and writes it into the record at once, so the
 * pulse skill knows whether a board it writes is on screen. A pane that is
 * up looks for a new board on the clock.
 */
/** The pane is not up: when it is next shown, it shows this chat's board. */
const closeView = async ($: EngineInterface) => {
  await update($, view, () => 'closed' as const)
  await update($, panel, () => 'board' as const)
}

const show = async ($: EngineInterface, next: View) => {
  if (next === 'closed') await closeView($)
  else await update($, view, () => next)
  await queued($).catch(() => undefined)
  if (next !== 'closed') {
    watch($)
    track($)
    await survey($, true).catch(() => undefined)
  }
}

/**
 * While the pane is up, looks for a board written since the record was,
 * every few seconds, and rewrites the record when one has come. It reads and
 * never sends. It stops once the pane is not up or the chat is another.
 */
const watch = ($: EngineInterface) => {
  if (isWatching) return
  isWatching = true
  const stop = () => {
    isWatching = false
  }
  const tick = async () => {
    const [shown, held, sessionId] = await Promise.all([read($, view), read($, kept), $.session.id()])
    const at = boardAt
    const isNone = at?.sessionId !== sessionId || at.paths.length === 0
    if (shown === 'closed' || sessionId === ended || held?.sessionId !== sessionId || isNone) {
      return stop()
    }
    const board = await boardFor($, sessionId, await textOf($, at.paths))
    if (board !== undefined && JSON.stringify(board) !== JSON.stringify(held.board)) {
      await queued($, undefined, sessionId)
    }
    $.clock.after(POLL_MS, () => void tick().catch(stop))
  }
  $.clock.after(POLL_MS, () => void tick().catch(stop))
}

/** The tool an agent last called, short, from its newest messages; undefined when none can be read. */
const latestTool = async ($: EngineInterface, agentId: string) => {
  const found = await $.session.messages({ agentId, last: TOOL_LOOK }).catch(() => undefined)
  if (!Array.isArray(found)) return undefined
  for (const message of [...found].reverse()) {
    const use = (message.toolUses ?? []).at(-1)
    if (use !== undefined && isText(use.tool)) return toolOf(use.tool, use.input ?? {})
  }

  return undefined
}

/**
 * The agents out or finished of those the engine lists, each keeping the
 * tool it was last seen calling.
 */
const agentsOf = (listed: readonly AgentInfo[], was: readonly Agent[]): Agent[] =>
  listed.flatMap(one => {
    const { id, status, type, label, description, startTime, cwd } = one as Partial<AgentInfo>
    if (!isText(id) || !isText(status) || !LISTED.has(status)) return []
    const tool = was.find(row => row.id === id)?.tool
    const what = isText(label) && label.trim() !== '' ? label : isText(description) ? description : ''

    return [
      {
        id,
        status,
        type: isText(type) ? type : 'agent',
        what,
        startTime: typeof startTime === 'number' && Number.isFinite(startTime) ? startTime : 0,
        ...(isText(cwd) && cwd.startsWith('/') ? { cwd } : {}),
        ...(tool === undefined ? {} : { tool }),
      },
    ]
  })

/**
 * Looks at this chat's agents: one out, or finished (completed or failed)
 * and still listed by the engine; one stopped or idle leaves the list. While
 * the whole board is on screen, a running agent's latest tool is looked for
 * too, at most once every `TOOL_MS`.
 */
const sweep = async ($: EngineInterface) => {
  const [sessionId, listed, at, shown, which, was] = await Promise.all([
    $.session.id(),
    $.agent.list().catch(() => [] as AgentInfo[]),
    $.clock.now(),
    read($, view),
    read($, panel),
    read($, agentsNow),
  ])
  const before = was?.sessionId === sessionId ? was.rows : []
  const found = agentsOf(listed, before)
  const isLooking = shown === 'full' && which === 'board'
  const rows = await Promise.all(
    found.map(async row => {
      const last = toolAt.get(row.id)
      if (!isLooking || row.status !== 'running' || (last !== undefined && at - last < TOOL_MS)) return row
      toolAt.set(row.id, at)
      const tool = await latestTool($, row.id)

      return tool === undefined ? row : { ...row, tool }
    }),
  )
  for (const id of toolAt.keys()) if (!rows.some(row => row.id === id)) toolAt.delete(id)
  // None out, and none before: nothing to draw again.
  if (rows.length > 0 || before.length > 0 || was?.sessionId !== sessionId) {
    await update($, agentsNow, () => ({ sessionId, at, rows }))
  }

  return { sessionId, rows }
}

/** The worktree a folder is in, by its top level; undefined outside git or when git does not say. */
const topOf = async ($: EngineInterface, dir: string) => {
  const known = tops.get(dir)
  if (known !== undefined) return known
  const said = (await run($, ['git', 'rev-parse', '--show-toplevel'], { cwd: dir, timeoutMs: GIT_MS }))?.trim()
  if (said === undefined || !said.startsWith('/')) return undefined
  tops.set(dir, said)

  return said
}

/**
 * Reads the worktrees this chat works in: its own root first, then each of
 * its agents' folders, one to a worktree, each with one `git status`.
 */
const readTrees = async ($: EngineInterface, sessionId: string, rows: readonly Agent[]) => {
  const root = await $.session.root().catch(() => $.session.cwd())
  const dirs = [...new Set([root, ...rows.flatMap(row => (row.cwd === undefined ? [] : [row.cwd]))])]
  const found = await Promise.all(dirs.map(dir => topOf($, dir).catch(() => undefined)))
  const unique = [...new Set(found.filter(isText))]
  const statuses = await Promise.all(
    unique.map(async (top): Promise<Worktree[]> => {
      const status = await run($, ['git', '--no-optional-locks', 'status', '--porcelain=v2', '--branch'], {
        cwd: top,
        timeoutMs: GIT_MS,
      })
      if (status === undefined) return []
      const { branch, dirty, ahead } = gitOf(status)

      return [{ top, ...(branch === undefined ? {} : { branch }), dirty, ...(ahead === undefined ? {} : { ahead }) }]
    }),
  )
  await update($, trees, () => ({ sessionId, rows: statuses.flat() }))
}

/**
 * Reads every chat's record for the all-chats view: those active in the
 * last week, ended or not (`picksOf` says where each runs), sorted as recon
 * sorts them. A file whose
 * size and time have not moved is not read again, one that does not parse
 * (met part written) keeps what it last said, and one over `RECORD_BYTES`
 * is not read at all.
 */
const readChats = async ($: EngineInterface) => {
  const [home, now, held, sessionId] = await Promise.all([
    $.env.get('HOME'),
    $.clock.now(),
    read($, kept),
    $.session.id(),
  ])
  if (home === undefined || home === '') return
  const dir = `${home}/.claude/pulse/sessions`
  const entries = await $.fs.list(dir).catch(() => [])
  const since = now - WEEK_MS
  const files = entries.filter(entry => entry.kind === 'file' && entry.name.endsWith('.json'))
  // Forget the files that are gone.
  for (const name of chatFiles.keys()) if (!files.some(entry => entry.name === name)) chatFiles.delete(name)
  const found = await Promise.all(
    files
      // A file last written before the week began holds no chat active in it,
      // and one too big to be a record is not read.
      .filter(entry => (entry.mtimeMs === 0 || entry.mtimeMs >= since) && entry.size <= RECORD_BYTES)
      .map(async entry => {
        const stamp = `${entry.mtimeMs}:${entry.size}`
        const was = chatFiles.get(entry.name)
        if (entry.mtimeMs > 0 && was?.stamp === stamp) return was.chat
        const raw = await $.fs
          .read(`${dir}/${entry.name}`)
          .then(text => JSON.parse(text) as unknown)
          .catch(() => undefined)
        if (raw === undefined) return was?.chat
        const chat = chatOf(raw)
        chatFiles.set(entry.name, { stamp, chat })

        return chat
      }),
  )
  // This chat's own as this process last wrote it, which the disk may lag.
  const own = held?.sessionId === sessionId ? chatOf(held) : undefined
  const listed = found.filter((chat): chat is Chat => chat !== undefined && chat.sessionId !== own?.sessionId)
  const rows = sortChats([...listed, ...(own === undefined ? [] : [own])].filter(chat => chat.lastAt >= since))
  await update($, chats, () => ({ at: now, rows }))
}

// Moved on each swap of this process's chat: an ask begun before one is not kept.
let liveGen = 0
// The ask of `claude agents --json` under way, which a look that can wait shares.
let liveAsk: Promise<LiveChats> | undefined

/** Asks `claude agents --json` which chats are open in a process; `rows` null when it could not say. */
const askLive = async ($: EngineInterface): Promise<LiveChats> => {
  // Stamped as asked, not as answered: a slow answer is no fresher than its question.
  const at = await $.clock.now()
  const asked_ = liveGen
  const said = await $.process.run(['claude', 'agents', '--json'], { timeoutMs: AGENTS_MS }).catch(() => undefined)
  const rows = said?.exitCode === 0 ? (liveOf(said.stdout) ?? null) : null
  const now = { at, rows }
  // An ask begun later that has already answered stands, and one begun before
  // this process swapped chats names the chat it left under it: dropped.
  if (asked_ === liveGen) await update($, live, held => (held !== null && held.at > at ? held : now))

  return now
}

/**
 * The chats open in a process: what `claude agents` said less than `maxAgeMs`
 * ago, else asked again. Asked on the clock and at the person's press, never
 * in a turn's way. `maxAgeMs` 0 asks afresh, for a check that must not lag.
 */
const liveNow = async ($: EngineInterface, maxAgeMs = LIVE_MS): Promise<LiveChats> => {
  if (maxAgeMs > 0) {
    const [held, at] = await Promise.all([read($, live), $.clock.now()])
    if (held !== null && at - held.at < maxAgeMs) return held
    if (liveAsk !== undefined) return liveAsk
  }
  const ask = askLive($)
  if (maxAgeMs > 0) {
    liveAsk = ask
    void ask
      .finally(() => {
        if (liveAsk === ask) liveAsk = undefined
      })
      .catch(() => undefined)
  }

  return ask
}

/** Every chat as the all-chats view numbers them, read afresh. */
const picksNow = async ($: EngineInterface) => {
  await readChats($).catch(() => undefined)
  const [listed, open, held, sessionId] = await Promise.all([read($, chats), liveNow($), read($, kept), $.session.id()])
  const own = held?.sessionId === sessionId ? held : undefined
  const project = folderOf(own?.transcriptPath)

  return picksOf(listed?.rows ?? [], {
    self: sessionId,
    now: listed?.at ?? 0,
    ...(project === undefined ? {} : { project }),
    ...(own === undefined ? {} : { cwd: own.cwd }),
    live: open,
  })
}

/** Waits, looking every `GONE_POLL_MS`, until `isDone` says so; false if `GONE_MS` passes first. */
const until = async ($: EngineInterface, isDone: () => Promise<boolean>) => {
  const start = await $.clock.now()
  for (;;) {
    if (await isDone()) return true
    if ((await $.clock.now()) - start >= GONE_MS) return false
    await new Promise<void>(done => $.clock.after(GONE_POLL_MS, () => done()))
  }
}

/** What a switch would do, as it stands now: say why not, ask first, or go. */
type Plan =
  | { kind: 'note'; text: string; command?: string; target?: string; canTab?: true }
  | { kind: 'ask' | 'go'; text: string; target?: Pick; pid?: number; isTurn: boolean; key: string; isTab?: true; isHandoff?: true }

/** The terminal this chat runs in, where pulse can open a tab in it: cmux, by this process's own environment. */
const terminalNow = async ($: EngineInterface) => {
  const [workspace, cli] = await Promise.all([$.env.get('CMUX_WORKSPACE_ID'), $.env.get('CMUX_BUNDLED_CLI_PATH')])

  return terminalOf({ workspace, cli })
}

/** What runs in this chat now: its turn, its agents out, its background shells and workflow runs. */
const hereNow = async ($: EngineInterface, sessionId: string) => {
  const [isTurn, listed, flows] = await Promise.all([
    read($, isWorking),
    $.agent.list().catch(() => [] as AgentInfo[]),
    read($, runs),
  ])
  const agents = listed.filter(one => OUT.has((one as { status?: string }).status ?? '')).length
  const workflows = flows?.sessionId === sessionId ? flows.rows.filter(run => run.status === 'running').length : 0

  return { isTurn, agents, shells: shellsOf(sessionId), workflows }
}

// Why a chat that may be open somewhere is not known to be closed, in a sentence.
const unknownOf = (rows: Live[] | null) =>
  rows === null ? 'No answer from claude agents.' : 'Its record never said it ended, and claude agents does not list it (it may run as claude -p).'

/**
 * What picking another project's chat would do: it is not this terminal's to
 * load, so it gets its command to copy, and, where pulse can open a tab in
 * this terminal, a new tab (`isTab`, or `t` on the note). A tab is opened
 * only for a chat known to be open nowhere: one open in another process asks
 * first and ends it there, as a switch does, and one that may be open
 * somewhere gets its command alone. Each says how the chat stands in one
 * short line (`shop · other project · open in process 777`), and anything
 * more on the next.
 */
const awayOf = async (
  $: EngineInterface,
  pick: Pick,
  { title, command, isTab }: { title: string; command: string | undefined; isTab: boolean },
): Promise<Plan> => {
  const target = pick.chat.sessionId
  const terminal = await terminalNow($)
  const tab = tabOf(terminal, pick.chat.cwd, target)
  const offered = command === undefined ? {} : { command }
  const unsafe = command === undefined ? "\nIts folder or id can't go in a command safely." : ''
  const why = pick.where === 'open' && pick.live !== undefined ? unendableOf(pick.live, (await liveNow($)).rows ?? []) : undefined
  const openIn = pick.live?.pid === undefined ? 'open elsewhere' : `open in process ${pick.live.pid}`
  if (!isTab) {
    // Resumed elsewhere while it is still open, two processes would write one transcript.
    const canTab = tab !== undefined && pick.where !== 'unknown' && why === undefined
    const status =
      pick.where === 'open'
        ? `${title} · other project · ${openIn}${
            canTab ? '\nt ends it there and opens it in a new tab.' : '\nClose it there before you resume it, or two processes write one transcript.'
          }`
        : pick.where === 'unknown'
          ? `${title} · other project · may still be open\nMake sure it is closed before you resume it, or two processes write one transcript.`
          : `${title} · other project`

    return command === undefined
      ? { kind: 'note', text: `${status}${unsafe}` }
      : { kind: 'note', text: status, command, target, ...(canTab ? { canTab: true as const } : {}) }
  }
  if (tab === undefined) {
    const where_ = terminal === undefined ? 'pulse opens tabs only in cmux' : "its folder or id can't go to a new tab safely"

    return { kind: 'note', text: `${title} · other project · no tab: ${where_}${unsafe}`, ...offered }
  }
  if (pick.where === 'unknown') {
    return { kind: 'note', text: `${title} · may still be open · no tab opened\n${unknownOf((await liveNow($)).rows)}${unsafe}`, ...offered }
  }
  if (why !== undefined) {
    return { kind: 'note', text: `${title} · ${openIn}\nPulse does not end it: ${why}. Close it there first.${unsafe}`, ...offered }
  }
  if (pick.where === 'open' && pick.live?.pid !== undefined) {
    const { pid, status } = pick.live
    const { agentsOut, shells, workflows } = pick.chat
    const there = runningOf({ agents: agentsOut, shells: shells ?? 0, workflows: workflows ?? 0 })
    const unknown = shells === undefined ? ' Its background shells, if any, are not known.' : ''
    const ends = there === '' ? '' : ` That also ends its ${there}.`

    return {
      kind: 'ask',
      text: `${title} · open in process ${pid} (${status})\nEnd it there and open it in a new tab?${ends}${unknown}`,
      target: pick,
      pid,
      isTurn: false,
      key: `tab\n${target}\n${pid}\n${there}`,
      isTab: true,
    }
  }

  return { kind: 'go', text: `Opening "${title}" in a new tab…`, target: pick, isTurn: false, key: `tab\n${target}`, isTab: true }
}

/**
 * What switching to `target` (a new chat, for none) would do. A chat of
 * another project is not this terminal's to load: it gets its command. One
 * open in another process asks first, naming what would end with it. Leaving
 * this chat is free while nothing runs in it, and asks first otherwise.
 */
const planOf = async ($: EngineInterface, target: string | undefined, { isTab = false, isHandoff = false } = {}): Promise<Plan> => {
  const sessionId = await $.session.id()
  const here = await hereNow($, sessionId)
  const leaving = runningOf(here)
  // The turn a question names is that very turn: a yes never stops a later one.
  const turnKey = here.isTurn && turnNow?.sessionId === sessionId ? turnNow.turnId : ''
  const leaves = leaving === '' ? '' : ` This chat has ${leaving} running; leaving it may stop them.`
  if (target === undefined && isHandoff) {
    return leaving === ''
      ? { kind: 'go', text: WRITING, isTurn: false, key: 'handoff', isHandoff: true }
      : {
          kind: 'ask',
          text: `Write a handoff note and start a new chat here?${leaves}`,
          isTurn: here.isTurn,
          key: `handoff\n${leaving}\n${turnKey}`,
          isHandoff: true,
        }
  }
  if (target === undefined) {
    return leaving === ''
      ? { kind: 'go', text: 'Starting a new chat…', isTurn: false, key: 'new' }
      : { kind: 'ask', text: `Start a new chat here?${leaves}`, isTurn: here.isTurn, key: `new\n${leaving}\n${turnKey}` }
  }
  const pick = (await picksNow($)).find(one => one.chat.sessionId === target)
  if (pick === undefined) return { kind: 'note', text: 'That chat is not in the list: /pulse --all shows them.' }
  const title = chatName(pick.chat)
  const name = `"${title}"`
  if (pick.where === 'here') return { kind: 'note', text: `Already here: ${name} is this chat.` }
  const command = resumeOf(pick.chat.cwd, pick.chat.sessionId)
  if (!pick.isSameProject) return awayOf($, pick, { title, command, isTab })
  if (pick.where === 'unknown') {
    const resume = command === undefined ? '' : ' Resume it once it is closed.'

    return {
      kind: 'note',
      text: `${title} · may still be open · not loaded here\n${unknownOf((await liveNow($)).rows)}${resume}`,
      ...(command === undefined ? {} : { command }),
    }
  }
  const why = pick.where === 'open' && pick.live !== undefined ? unendableOf(pick.live, (await liveNow($)).rows ?? []) : undefined
  if (why !== undefined) {
    const openIn = pick.live?.pid === undefined ? 'open elsewhere' : `open in process ${pick.live.pid}`

    return { kind: 'note', text: `${title} · ${openIn}\nPulse does not end it: ${why}. Close it there, then switch.` }
  }
  if (pick.where === 'open' && pick.live?.pid !== undefined) {
    const { pid, status } = pick.live
    const { agentsOut, shells, workflows } = pick.chat
    const there = runningOf({ agents: agentsOut, shells: shells ?? 0, workflows: workflows ?? 0 })
    const unknown = shells === undefined ? ' Its background shells, if any, are not known.' : ''
    const ends = there === '' ? '' : ` That also ends its ${there}.`

    return {
      kind: 'ask',
      text: `${title} · open in process ${pid} (${status})\nEnd it there and switch?${ends}${unknown}${leaves}`,
      target: pick,
      pid,
      isTurn: here.isTurn,
      key: `${target}\n${pid}\n${there}\n${leaving}\n${turnKey}`,
    }
  }
  if (leaving === '') return { kind: 'go', text: `Switching to ${name}…`, target: pick, isTurn: false, key: target }

  return { kind: 'ask', text: `Switch to ${name}?${leaves}`, target: pick, isTurn: here.isTurn, key: `${target}\n${leaving}\n${turnKey}` }
}

// What the question on screen named, so a yes to it goes only while that still stands.
let askedKey: string | undefined

/** Says what came of a switch in the pane, and answers with it. */
const noteOf = async ($: EngineInterface, from: string, text: string, command?: string, tab?: { target?: string; canTab?: true }) => {
  const offered = tab?.canTab === true && tab.target !== undefined ? { target: tab.target, canTab: true as const } : {}
  await update($, switching, () => ({ from, step: 'note' as const, text, ...(command === undefined ? {} : { command }), ...offered }))

  return command === undefined ? text : `${text}\n${command}`
}

/** A new chat in this folder: the engine's `{}`, or where it refuses that, a clear (`{ messages: [] }`), which is one. */
const newChat = ($: EngineInterface) => $.session.load({}).catch(() => $.session.load({ messages: [] }))

// The numbers the all-chats view last drew a row for, in which chat.
let drawnRows: { sessionId: string; places: Map<number, string> } | undefined

// True while this process carries a switch out: a second press finds it taken.
let isGoing = false
// This process's own pid, as the shell it starts says its parent is: known
// apart from `claude agents`, so a list that lags can never name it a target.
// Asked once it answers; a look that fails is asked again next time.
let ownPid: number | undefined
const ownPidOf = async ($: EngineInterface) => {
  if (ownPid !== undefined) return ownPid
  const said = await $.process.run(['sh', '-c', 'echo $PPID'], { timeoutMs: AGENTS_MS }).catch(() => undefined)
  const pid = said?.exitCode === 0 ? Number(said.stdout.trim()) : NaN
  if (Number.isInteger(pid) && pid > 1) ownPid = pid

  return ownPid
}

/** Whether the session waits on the person now (a permission prompt, a dialog), which a load cannot go under. */
const isWaiting = async ($: EngineInterface) => {
  const { state } = (await $.session.info().catch(() => ({}))) as { state?: { status?: string } }

  return state?.status === 'waiting'
}

/**
 * Does what a plan that goes says. First everything that can still say no,
 * before anything is stopped or ended: nothing waits on the person here,
 * `claude agents` answers, the target is open in no process but the one
 * named, and this is still the chat it was asked in. Then it stops this
 * chat's turn and waits for it, ends the process that holds the target and
 * waits for it to exit, checks the target is open nowhere, and loads it, or
 * a new chat. Never loads a chat that is still open in a process, or that
 * `claude agents` could not say is not.
 */
const goTo = async ($: EngineInterface, plan: Extract<Plan, { kind: 'ask' | 'go' }>) => {
  if (isGoing) return 'A switch is under way.'
  isGoing = true
  try {
    return await (plan.isHandoff === true ? handingOff($, plan) : going($, plan))
  } finally {
    isGoing = false
  }
}

/** `goTo`'s work, while it holds the switch. */
const going = async ($: EngineInterface, plan: Extract<Plan, { kind: 'ask' | 'go' }>) => {
  const from = await $.session.id()
  const target = plan.target?.chat.sessionId
  const name = plan.target === undefined ? 'a new chat' : `"${chatName(plan.target.chat)}"`
  const command = plan.target === undefined ? undefined : resumeOf(plan.target.chat.cwd, plan.target.chat.sessionId)
  const say = (text: string, offered?: string) => noteOf($, from, text, offered)
  // A tab leaves this chat as it is: nothing here is stopped or waited on, and nothing is loaded.
  const isTab = plan.isTab === true
  const nothing = isTab ? 'nothing opened' : 'nothing switched'
  const unloaded = isTab ? 'nothing opened' : 'nothing loaded'
  // Once the other process is ended, a switch that stops short says how to finish it:
  // here once what stopped it has passed, or in a terminal of its own (a hook's veto may stand).
  let ended_ = false
  const short = (text: string) =>
    ended_
      ? say(
          `${text} Its other terminal was already ended: pick it again here${command === undefined ? '' : ', or run this in a terminal of its own'}${command === undefined ? '.' : ':'}`,
          command,
        )
      : say(text)
  await update($, switching, () => ({
    from,
    step: 'going' as const,
    text: plan.pid !== undefined ? `Ending process ${plan.pid}…` : isTab ? `Opening ${name} in a new tab…` : `Switching to ${name}…`,
    ...(target === undefined ? {} : { target }),
  }))
  try {
    if (!isTab && (await isWaiting($))) return await say('Something here waits on you (a prompt or a dialog): answer it, then switch.')
    let row: Live | undefined
    if (target !== undefined) {
      const open = await liveNow($, 0)
      if (open.rows === null) return await say(`Can't tell whether ${name} is open elsewhere (claude agents did not answer): ${nothing}.`)
      row = open.rows.find(one => one.sessionId === target)
      const why = row === undefined ? undefined : unendableOf(row, open.rows)
      if (why !== undefined) return await say(`${name} is open in another terminal, and ${why}, so pulse does not end it: ${nothing}.`)
      if (row !== undefined && row.pid !== plan.pid) {
        const not = plan.pid === undefined ? '' : `, not ${plan.pid}`

        return await say(`${name} is open in process ${row.pid} now${not}: nothing ended. Pick it again.`)
      }
      // Never this process's own: a list that still names its last chat under it is wrong, not a target.
      const mine = await ownPidOf($)
      const own = [open.rows.find(one => one.sessionId === from)?.pid, mine]
      if (row !== undefined && own.includes(row.pid)) return await say(`${name} is listed under this very process: nothing ended.`)
      // Not knowing which process is this one, none is ended.
      if (row !== undefined && mine === undefined) return await say(`Can't tell which process is this one: nothing ended. Close ${name} there, then switch.`)
      // That the process can be told at all, before this chat's turn is stopped for it.
      if (row !== undefined) {
        const reach = await $.process.run(['kill', '-0', String(row.pid)]).catch(() => undefined)
        if (reach?.exitCode !== 0) {
          const why = reach?.stderr.trim().split('\n')[0] || 'refused'
          const close = command === undefined ? ' Close it there, then resume it here.' : ' Close it there, then run this:'

          return await say(`Could not reach process ${row.pid} (${why}).${close}`, command)
        }
      }
    }
    // cmux answers before anything is ended for a tab: one that can't be reached leaves the other terminal as it is.
    if (isTab) {
      const cli = (await terminalNow($))?.cli
      const ping = cli === undefined ? undefined : await $.process.run([cli, 'ping'], { timeoutMs: AGENTS_MS }).catch(() => undefined)
      if (ping?.exitCode !== 0) {
        const why = (ping?.stderr.trim() || ping?.stdout.trim() || 'no answer').split('\n')[0]
        const close = command === undefined ? '' : row === undefined ? ' Run this in a terminal of its own:' : ` Close ${name} there, then run this:`

        return await say(`Can't reach cmux (${why}): nothing ended, ${nothing}.${close}`, command)
      }
    }
    if ((await $.session.id()) !== from) return await say(`This chat changed meanwhile: ${nothing}.`)
    if (!isTab && (await read($, isWorking))) {
      // A turn nobody was asked about is not stopped.
      if (!plan.isTurn) return await say('A turn started here: nothing switched.')
      const turn = turnNow?.sessionId === from ? turnNow.turnId : undefined
      if (turn === undefined) return await say('A turn is running here: stop it (Esc), then switch.')
      await $.turn.abort({ turnId: turn }).catch(() => undefined)
      if (!(await until($, async () => !(await read($, isWorking))))) return await say('The turn here did not stop: nothing switched.')
    }
    if (row !== undefined) {
      // The pid still holds the chat as the kill goes: a turn's stop may have taken a while.
      const now = await liveNow($, 0)
      const still = now.rows?.find(one => one.sessionId === target)
      if (now.rows === null) return await say(`Can't tell whether ${name} is still open (claude agents did not answer): nothing ended.`)
      if (still !== undefined && still.pid !== row.pid) return await say(`${name} is open in process ${still.pid} now, not ${row.pid}: nothing ended. Pick it again.`)
      if (still !== undefined && still.pid === (await ownPidOf($))) return await say(`${name} is listed under this very process: nothing ended.`)
      const why = still === undefined || now.rows === null ? undefined : unendableOf(still, now.rows)
      if (why !== undefined) return await say(`${name} is open in another terminal, and ${why}, so pulse does not end it: nothing ended.`)
      if (still === undefined) row = undefined
    }
    if (row !== undefined) {
      const killed = await $.process
        .run(['kill', String(row.pid)], { timeoutMs: AGENTS_MS })
        .catch((error: unknown) => ({ exitCode: -1, stderr: error instanceof Error ? error.message : String(error) }))
      if (killed.exitCode !== 0) {
        const why = killed.stderr.trim().split('\n')[0] || 'refused'
        const close = command === undefined ? ' Close it there, then resume it here.' : ' Close it there, then run this:'

        return await say(`Could not end process ${row.pid} (${why}).${close}`, command)
      }
      ended_ = true
      const pid = String(row.pid)
      // A look that fails says nothing: the process is gone only once `kill -0` says so.
      const isGone = await until($, async () => {
        const alive = await $.process.run(['kill', '-0', pid]).catch(() => ({ exitCode: 0 }))

        return alive.exitCode !== 0
      })
      if (!isGone) return await say(`Process ${pid} has not ended after ${GONE_MS / 1000} s: nothing loaded.`)
    }
    if (target !== undefined) {
      // Never two processes on one transcript: open nowhere, as `claude agents` says now.
      const open = await liveNow($, 0)
      if (open.rows === null) return await short(`Can't tell whether ${name} is open elsewhere (claude agents did not answer): ${unloaded}.`)
      if (open.rows.some(one => one.sessionId === target)) return await short(`${name} is still open in another terminal: ${unloaded}.`)
    }
    if (!isTab && ((await read($, isWorking)) || (await isWaiting($)))) return await short('A turn or a prompt is up here: nothing loaded.')
    if ((await $.session.id()) !== from) return await short(`This chat changed meanwhile: ${unloaded}.`)
    // A chat planned as ended is still ended: a headless run (which `claude agents` does not list) may have taken it up since.
    if (target !== undefined && !ended_ && plan.target?.where === 'ended') {
      const fresh = (await picksNow($)).find(pick => pick.chat.sessionId === target)
      if (fresh?.where !== 'ended') return await say(`${name} no longer reads as ended: ${unloaded}.`)
    }
    if (isTab && plan.target !== undefined) {
      // The folder and the id are arguments of their own, checked as the plan's were.
      const argv = tabOf(await terminalNow($), plan.target.chat.cwd, plan.target.chat.sessionId)
      const ran =
        argv === undefined
          ? { exitCode: -1, stdout: '', stderr: "its folder or id can't be passed to a new tab safely" }
          : await $.process.run(argv, { timeoutMs: TAB_MS }).catch(() => undefined)
      // cmux that did not answer may have opened the tab all the same: no command, or two processes may write one transcript.
      if (ran === undefined) {
        return await say(`cmux did not say whether it opened a tab for ${name}. Look for one before you resume it anywhere else.`)
      }
      if (ran.exitCode !== 0) {
        const why = (ran.stderr.trim() || ran.stdout.trim()).split('\n')[0] || 'refused'
        const was = ended_ ? ' Its other terminal was already ended.' : ''
        const run = command === undefined ? '' : ' Run this in a terminal of its own:'

        return await say(`Could not open a tab for ${name} (${why}).${was}${run}`, command)
      }

      return await say(`Opened ${name} in a new tab.`)
    }
    const loaded = target === undefined ? await newChat($) : await $.session.load({ id: target })
    if (loaded.skip !== undefined) return await short(`Not switched: ${loaded.skip}.`)
    await update($, switching, () => null)
    await update($, panel, () => 'board' as const)
    // The chat now here has no start of its own: its record is written now.
    await record($).catch(() => undefined)

    return target === undefined ? 'New chat started.' : `Switched to ${name}.`
  } catch (error) {
    return await short(`Not switched: ${error instanceof Error ? error.message : String(error)}.`)
  }
}

/**
 * The person picked a chat in the all-chats view (by its button, or
 * `/pulse --switch`), or a new chat (`target` none): switches, asks first,
 * or says why not, and answers in one line. A second `/pulse --switch` for
 * the chat a question on screen is about is a yes to it (`isAgain`).
 */
const choose = async (
  $: EngineInterface,
  target: string | undefined,
  { isAgain = false, isHeld = false, isTab = false, isHandoff = false } = {},
) => {
  const sessionId = await $.session.id()
  const was = await read($, switching)
  if (isGoing) return 'A switch is under way.'
  // The command again is the yes only to a question put in the last two minutes: an older one is asked anew.
  const isFresh = was?.at !== undefined && (await $.clock.now()) - was.at < ASKED_MS
  // `--tab` again is the yes to its own question, and to a switch's where the chat is this project's, which loads here.
  const isSame = was?.target === target && (isTab || was?.isTab !== true) && (was?.isHandoff === true) === isHandoff
  if (isAgain && isFresh && was?.from === sessionId && was.step === 'asked' && isSame) return confirm($, { isHeld })
  const plan = await planOf($, target, { isTab, isHandoff })
  if (plan.kind === 'note') return noteOf($, sessionId, plan.text, plan.command, plan)
  if (plan.kind === 'ask') {
    askedKey = plan.key
    const at = await $.clock.now()
    await update($, switching, () => ({
      from: sessionId,
      step: 'asked' as const,
      at,
      text: plan.text,
      ...(target === undefined ? {} : { target }),
      ...(plan.pid === undefined ? {} : { pid: plan.pid }),
      ...(plan.isTab === true ? { isTab: true as const } : {}),
      ...(plan.isHandoff === true ? { isHandoff: true as const } : {}),
    }))

    return plan.text
  }

  return later($, plan, isHeld)
}

/**
 * Goes with a plan: at once from a press, and from a command's own hook once
 * it has answered, as the engine loads no chat under a command.
 */
const later = async ($: EngineInterface, plan: Extract<Plan, { kind: 'ask' | 'go' }>, isHeld: boolean) => {
  if (!isHeld) return goTo($, plan)
  $.clock.after(0, async () => {
    const said = await goTo($, plan).catch(() => undefined)
    const was = await read($, switching).catch(() => null)
    // What came of it, where the pane may not be on screen to say so.
    if (said !== undefined && was?.step === 'note') $.ui.toast(said.replaceAll('\n', ' '))
  })

  // A handoff says what it does now: its question is about leaving, and the note comes first.
  if (plan.isHandoff === true) return plan.kind === 'ask' ? `Going ahead: ${WRITING}` : WRITING
  // A question's status line, or its one line with the question taken off.
  const [status = '', ...more] = plan.text.split('\n')

  return plan.kind === 'ask' ? `Going ahead: ${more.length > 0 ? status : status.replace(/\s*[^.?]*\?$/, '')}` : plan.text
}

/** The person's yes to the question on screen: goes, if what it named still stands; else asks again. */
const confirm = async ($: EngineInterface, { isHeld = false } = {}) => {
  const sessionId = await $.session.id()
  const was = await read($, switching)
  if (was?.from !== sessionId || was.step !== 'asked') return 'Nothing to say yes to.'
  const plan = await planOf($, was.target, { isTab: was.isTab === true, isHandoff: was.isHandoff === true })
  if (plan.kind === 'note') return noteOf($, sessionId, plan.text, plan.command, plan)
  if (plan.kind === 'ask' && (plan.key !== askedKey || plan.pid !== was.pid)) {
    askedKey = plan.key
    await update($, switching, () => ({ ...was, text: plan.text, ...(plan.pid === undefined ? {} : { pid: plan.pid }) }))

    return `That changed; asked again: ${plan.text}`
  }

  return later($, plan, isHeld)
}

/** A press of one of the switcher's own buttons. */
const act = async ($: EngineInterface, key: Action['key'], surface?: Parameters<typeof $.ui.copy>[0]['surface']) => {
  const sessionId = await $.session.id()
  const was = await read($, switching)
  if (key === 'switch-new') return choose($, undefined)
  if (key === 'switch-yes') return confirm($)
  if (was?.from !== sessionId) return undefined
  // Only the question or note pressed on: another that has taken its place stays.
  const isSame = (held: Switching | null) => held?.from === was.from && held.step === was.step && held.text === was.text
  if (key === 'switch-no') return update($, switching, held => (isSame(held) ? null : held))
  if (key === 'switch-tab' && was.step === 'note' && was.canTab === true && was.target !== undefined) return choose($, was.target, { isTab: true })
  if (key === 'switch-copy' && isCopyable(was.command)) return copied($, was, await copyOf($, was.command, surface))

  return undefined
}

// How long the copy key reads `copied` once its command is on the clipboard.
const COPIED_MS = 2000

/**
 * Puts a resume command on the clipboard of the surface asked from: the
 * engine's copy (a terminal's clipboard tool or OSC 52), and where a terminal
 * reports it found no clipboard (`no-clipboard`, not a refusal), macOS's
 * `pbcopy`. False where neither took it.
 */
const copyOf = async ($: EngineInterface, text: string, surface?: Parameters<typeof $.ui.copy>[0]['surface']) => {
  const said = await $.ui.copy({ text, ...(surface === undefined ? {} : { surface }) }).catch(() => undefined)
  if (said?.isCopied === true) return true
  // Only where the terminal found no clipboard: a copy a hook refused, or one with no surface, stays refused.
  if (said?.reason !== 'no-clipboard') return false
  // Never this machine's clipboard for a press from another device.
  const on = surface ?? (await $.session.surfaces().catch(() => [] as string[]))[0]
  if (on !== 'terminal') return false
  const piped = await $.process.run(['pbcopy'], { stdin: text, timeoutMs: AGENTS_MS }).catch(() => undefined)

  return piped?.exitCode === 0
}

/**
 * Says in the note what came of a copy: its key reads `copied` for a moment,
 * or the note says to select the command by hand. Only the note copied from:
 * another that has taken its place stays.
 */
// The latest copy, by its count: only its own timer takes `copied` off the key.
let copies = 0
// What a failed copy adds to its note, taken off again by the next.
const UNCOPIED = "Couldn't copy it here: select it below."

const copied = async ($: EngineInterface, was: Switching, isCopied: boolean) => {
  const isSame = (held: Switching | null): held is Switching => held?.from === was.from && held.step === 'note' && held.command === was.command
  const { isCopied: _, ...rest } = was
  // The note's warning stays: it matters most to a command run by hand.
  const base = was.text.endsWith(`\n${UNCOPIED}`) ? was.text.slice(0, -UNCOPIED.length - 1) : was.text
  copies += 1
  if (!isCopied) {
    await update($, switching, held => (isSame(held) ? { ...rest, text: `${base}\n${UNCOPIED}` } : held))

    return false
  }
  const mine = copies
  await update($, switching, held => (isSame(held) ? { ...held, text: base, isCopied: true as const } : held))
  $.clock.after(COPIED_MS, () =>
    update($, switching, held => {
      if (mine !== copies || !isSame(held) || held.isCopied !== true) return held
      const { isCopied: _, ...rest } = held

      return rest
    }).catch(() => undefined),
  )

  return true
}

/** The handoff under way in this chat, where one is: asked for in the last two minutes, or its note's turn started. */
const handoffNow = async ($: EngineInterface) => {
  const [held, sessionId, now, isTurn] = await Promise.all([read($, handoff), $.session.id(), $.clock.now(), read($, isWorking)])
  if (held?.sessionId !== sessionId) return undefined
  // A note's turn is under way only while a turn runs: one whose end was missed holds nothing up.
  if (held.turnId !== undefined) return isTurn ? held : undefined

  return now - held.at < ASKED_MS ? held : undefined
}

/**
 * This chat's workflow runs running now, each by every id it is known by: a
 * run may learn its run id after its task's, so one id alone would read as
 * another run.
 */
const runsOutNow = async ($: EngineInterface, sessionId: string) => {
  const flows = await read($, runs)

  return flows?.sessionId === sessionId
    ? flows.rows
        .filter(run => run.status === 'running')
        .map(run => [run.runId, run.taskId, run.toolUseId].filter((id): id is string => typeof id === 'string' && id !== ''))
    : []
}

/** Whether a run is out now that was not when the person said to leave: more of them, or one known by none of the ids they had. */
const isNewRun = (now: readonly string[][], was: readonly string[]) =>
  now.length > new Set(was).size || now.some(ids => ids.length > 0 && !ids.some(id => was.includes(id)))

/** Whether `now` holds an agent `was` did not: more of them, or one by an id `was` lacks (one ending as another starts). */
const isMoreOf = (now: readonly string[], was: readonly string[]) => now.length > was.length || now.some(id => !was.includes(id))

/** The agents out in this chat now, by id. */
const agentsOutNow = async ($: EngineInterface) =>
  (await $.agent.list().catch(() => [] as AgentInfo[]))
    .filter(one => OUT.has((one as { status?: string }).status ?? ''))
    .map(one => String((one as { id?: unknown }).id ?? ''))

/**
 * The person's handoff (`h`, or `/pulse --handoff`): this chat's note, then a
 * new chat here. Free while nothing runs in this chat; with a turn, subagents,
 * background shells or workflow runs going it asks first, as a switch does,
 * and the same command again (or `y`) is the yes.
 */
const handOff = async ($: EngineInterface, { isHeld = false } = {}) => {
  if (isGoing) return 'A switch is under way.'
  if ((await handoffNow($)) !== undefined) return 'A handoff is under way: its note is being written.'

  return asked($, await choose($, undefined, { isAgain: isHeld, isHeld, isHandoff: true }), undefined)
}

/**
 * Asks for this chat's handoff note, once a yes was given where one was
 * needed. Stops this chat's turn where the person was asked about it, then
 * runs the skill as `/pulse --handoff-note`: the turn that runs it writes the
 * note, and its end (`handedOff`) saves it and starts the new chat.
 */
const handingOff = async ($: EngineInterface, plan: Extract<Plan, { kind: 'ask' | 'go' }>) => {
  const from = await $.session.id()
  const say = (text: string) => noteOf($, from, text)
  // A note, not a step under way: it has its `ok`, so it never outstays a handoff that lapses.
  await update($, switching, () => ({ from, step: 'note' as const, text: WRITING, isHandoff: true as const }))
  try {
    const [home, info] = await Promise.all([$.env.get('HOME'), $.session.info()])
    if (info.isHosted === true || notePathOf(home, from) === undefined) return await say('Pulse keeps no handoff note for this chat: no handoff.')
    if (await isWaiting($)) return await say('Something here waits on you (a prompt or a dialog): answer it, then hand off.')
    if (await read($, isWorking)) {
      // A turn nobody was asked about is not stopped.
      if (!plan.isTurn) return await say('A turn started here: no handoff.')
      const turn = turnNow?.sessionId === from ? turnNow.turnId : undefined
      if (turn === undefined) return await say('A turn is running here: stop it (Esc), then hand off.')
      await $.turn.abort({ turnId: turn }).catch(() => undefined)
      if (!(await until($, async () => !(await read($, isWorking))))) return await say('The turn here did not stop: no handoff.')
    }
    if ((await $.session.id()) !== from) return await say('This chat changed meanwhile: no handoff.')
    // What runs here as the note is asked for: the new chat starts only while no more does.
    const [agentIds, runIds] = await Promise.all([agentsOutNow($), runsOutNow($, from)])
    const at = await $.clock.now()
    await update($, handoff, () => ({ sessionId: from, at, agentIds, shells: shellsOf(from), runIds: runIds.flat() }))
    // Not waited for: it resolves as the skill's turn goes, which this switch does not hold.
    void $.command.run({ command: SKILL_COMMAND, args: HANDOFF_ARGS }).catch(async () => {
      await update($, handoff, was => (was?.sessionId === from && was.at === at ? null : was))
      const text = 'Could not ask for the handoff note: no handoff.'
      await noteOf($, from, text)
      $.ui.toast(text)
    })

    return WRITING
  } catch (error) {
    return await say(`No handoff: ${error instanceof Error ? error.message : String(error)}.`)
  }
}

/** Saves a handoff note: written beside its place, then moved there, as the events file is. */
const saveNote = async ($: EngineInterface, path: string, note: string) => {
  const beside = `${path}.tmp`
  await $.fs.write(beside, note)
  await Promise.resolve()
    .then(() => $.fs.rename(beside, path))
    .catch(async () => {
      await $.fs.write(path, note)
      await $.fs.remove(beside).catch(() => undefined)
    })
}

/**
 * The end of the turn that wrote a handoff's note. Saves the note, and only
 * once it is on disk and not empty, and nothing more runs here than when the
 * person said to leave, starts a new chat here (`newChat`: the engine's new
 * chat, or where it refuses that, `{ messages: [] }`, a clear),
 * then puts the starter prompt in its prompt box, or, where the box does not
 * take it, on the clipboard. Anything short of that leaves this chat as it is
 * and says why, in the pane and a toast.
 */
const handedOff = async ($: EngineInterface, was: Handoff, reason: string, answer: string) => {
  const tell = async (text: string) => {
    // Never over a switch's question, step or note the person started since: the toast alone says it.
    const now = await read($, switching)
    if (now === null || now.isHandoff === true) await noteOf($, was.sessionId, text)
    $.ui.toast(text.replaceAll('\n', ' '))
  }
  await handingOver($, was, reason, answer, tell).catch((error: unknown) =>
    tell(`Not handed off: ${error instanceof Error ? error.message : String(error)}.`),
  )
}

/** `handedOff`'s work, each way it stops short said through `tell`. */
const handingOver = async (
  $: EngineInterface,
  was: Handoff,
  reason: string,
  answer: string,
  tell: (text: string) => Promise<void>,
) => {
  const from = was.sessionId
  if ((await $.session.id()) !== from) return
  if (reason !== 'answer') return tell(`Handoff stopped: its turn ended before the note (${reason}). Still here.`)
  const path = notePathOf(await $.env.get('HOME'), from)
  const note = noteIn(answer)
  if (path === undefined || note === undefined) return tell('No handoff note came back: still here.')
  const saved = await saveNote($, path, note)
    .then(() => $.fs.read(path))
    .catch(() => '')
  if (saved.trim() === '') return tell(`Could not save the handoff note to ${path}: still here.`)
  const kept = `The note is at ${path}.`
  if (await isWaiting($)) return tell(`Something here waits on you (a prompt or a dialog): still here. ${kept}`)
  const [here, agentIds, runIds] = await Promise.all([hereNow($, from), agentsOutNow($), runsOutNow($, from)])
  if (here.isTurn) return tell(`A turn started here: still here. ${kept}`)
  // Work out now that was not out when the person said to leave: agents and workflow runs by id
  // (one ending as another starts included), background shells by count, as the session names none.
  if (isMoreOf(agentIds, was.agentIds) || isNewRun(runIds, was.runIds) || here.shells > was.shells) {
    return tell(`${runningOf({ ...here, isTurn: false })} running here now: still here. ${kept} /pulse --handoff asks again.`)
  }
  if ((await $.session.id()) !== from) return
  const loaded = await newChat($).catch((error: unknown) => ({ skip: error instanceof Error ? error.message : String(error) }))
  if (loaded.skip !== undefined) return tell(`Not handed off: ${loaded.skip}. ${kept}`)
  await update($, switching, () => null)
  await update($, panel, () => 'board' as const)
  // The chat now here has no start of its own: its record is written now.
  await record($).catch(() => undefined)
  const starter = starterOf(starterTemplate, path)
  const seeded = await seed($, starter, text => copyOf($, text))
  $.ui.toast(
    seeded === 'filled'
      ? 'Handed off: the starter is in the prompt. Enter sends it.'
      : seeded === 'copied'
        ? 'starter copied — paste to continue'
        : `Handed off. Paste this to continue: ${starter}`,
  )
}

/**
 * Moves the runs' clock on while any is in view (running, or ended in the
 * last five minutes, and just past that so it folds away), so the pane
 * counts their ages and folds the ended ones.
 */
const tickRuns = async ($: EngineInterface, sessionId: string) => {
  const [was, at] = await Promise.all([read($, runs), $.clock.now()])
  if (was?.sessionId !== sessionId || !was.rows.some(run => isRecent(run, was.at))) return
  await update($, runs, held => (held?.sessionId === sessionId ? { ...held, at } : held))
  // A run that has just folded away leaves the record's recent runs too,
  // though no turn may come to write it.
  if (was.rows.some(run => isRecent(run, was.at) && !isRecent(run, at))) {
    void queued($, undefined, sessionId).catch(() => undefined)
  }
}

// True while a record write for a change to the runs is on its way.
let isSwarmQueued = false

/**
 * Changes this chat's runs, as an event of the run tells it. A change is
 * drawn at once, and written to the record within `SWARM_MS`, once for all
 * the changes in that time.
 */
const changeRuns = async ($: EngineInterface, change: (was: Runs, at: number) => Runs) => {
  const [sessionId, at, held] = await Promise.all([$.session.id(), $.clock.now(), read($, runs)])
  if (sessionId === ended) return
  // Most events are of no run (any subagent's turn end): nothing is written for them.
  const now = runsOf(held, sessionId)
  if (change(now, at) === now) return
  let isChanged = false
  let isEnded = false
  await update($, runs, was => {
    const before = runsOf(was, sessionId)
    const after = change(before, at)
    isChanged = after !== before
    isEnded = after.rows.some(run => run.endedAt === at && !before.rows.includes(run))

    return isChanged ? after : was
  })
  // A run that ended here leaves the record's recent runs five minutes on,
  // pane up or not, and whether or not a turn comes to write it.
  if (isEnded) $.clock.after(RECENT_MS + SWARM_MS, () => void queued($, undefined, sessionId).catch(() => undefined))
  if (!isChanged || isSwarmQueued) return
  isSwarmQueued = true
  // Whichever chat is in this process by then: a /clear or a resume in the
  // meantime has its own runs, and they are the ones to write.
  $.clock.after(SWARM_MS, () => {
    isSwarmQueued = false
    void queued($).catch(() => undefined)
  })
}

/**
 * The session's background work in flight, as a Stop or SubagentStop hook
 * hears it: a run no longer listed has ended. An engine that gives no list
 * says nothing, and the runs stand.
 */
const stopped = async ($: EngineInterface, tasks: unknown) => {
  if (!Array.isArray(tasks)) return
  await changeRuns($, (was, at) => stillOut(was, at, tasks as Task[])).catch(() => undefined)
  // Its background shells, which a switch away from it names, and its record carries.
  const sessionId = await $.session.id()
  const count = (tasks as Task[]).filter(task => task?.type === 'shell').length
  if (count === shellsOf(sessionId) && shellsHere?.sessionId === sessionId) return
  shellsHere = { sessionId, count }
  void queued($, undefined, sessionId).catch(() => undefined)
}

// The looks for the open pane, one after another, so an older one's slower
// read never lands over a newer one's.
let surveying: Promise<void> = Promise.resolve()

/**
 * One look for the open pane, once the look before it is done: the agents
 * out; the worktrees, when the agents (or their folders) changed or
 * `isFresh` asks; and every chat, while that view is up. A minimized pane
 * counts the agents and reads nothing else.
 */
const survey = ($: EngineInterface, isFresh = false) => {
  const next = surveying.then(() => look($, isFresh))
  surveying = next.catch(() => undefined)

  return next
}

const look = async ($: EngineInterface, isFresh: boolean) => {
  if ((await read($, view)) === 'closed') return
  const { sessionId, rows: listed } = await sweep($)
  await tickRuns($, sessionId).catch(() => undefined)
  const [shown, which] = await Promise.all([read($, view), read($, panel)])
  if (shown !== 'full') return
  await treesNow($, sessionId, listed, isFresh)
  if (which === 'all') await Promise.all([readChats($).catch(() => undefined), liveNow($).catch(() => undefined)])
}

/**
 * Reads the worktrees again when the agents out (or their folders) are not
 * the ones they were last read for, or `isFresh` asks. Only the agents out
 * work in a worktree worth listing.
 */
const treesNow = async ($: EngineInterface, sessionId: string, listed: readonly Agent[], isFresh = false) => {
  const rows = listed.filter(row => OUT.has(row.status))
  const key = [sessionId, ...rows.map(row => `${row.id}\n${row.cwd ?? ''}`).sort()].join('\n')
  if (!isFresh && key === treesFor) return
  treesFor = key
  await readTrees($, sessionId, rows).catch(() => undefined)
}

/**
 * Pulse's own look, about every `SECTIONS_MS`, pane up or not: the worktrees
 * when they are due (`treesNow`), and the record written again only when its
 * sections would say something new. Nothing before this chat has a record.
 */
const collect = async ($: EngineInterface) => {
  const [sessionId, held, listed] = await Promise.all([
    $.session.id(),
    read($, kept),
    $.agent.list().catch(() => [] as AgentInfo[]),
  ])
  if (sessionId === ended || held?.sessionId !== sessionId) return
  // In turn with the pane's own looks, so an older, slower read never lands over a newer one.
  const read_ = surveying.then(() => treesNow($, sessionId, agentsOf(listed, [])))
  surveying = read_.catch(() => undefined)
  await read_
  const worktrees = await read($, trees)
  const sections = held.sections ?? []
  const next = sectionsOf(held.board, worktrees?.sessionId === sessionId ? worktrees.rows : [], held.updatedAt, sections)
  if (contentOf(next) !== contentOf(sections)) await queued($, undefined, sessionId)
}

// True while pulse's own look comes round on the clock.
let isBeating = false

/** Starts pulse's own look on the clock, once per load; it runs as long as the module does. */
const beat = ($: EngineInterface) => {
  if (isBeating) return
  isBeating = true
  const stop = () => {
    isBeating = false
  }
  const tick = async () => {
    await collect($).catch(() => undefined)
    $.clock.after(SECTIONS_MS, () => void tick().catch(stop))
  }
  $.clock.after(SECTIONS_MS, () => void tick().catch(stop))
}

/**
 * While the pane is up, looks again every few seconds (`survey`). It reads
 * and never sends, and stops once the pane is not up or the chat has ended.
 */
const track = ($: EngineInterface) => {
  if (isTracking) return
  isTracking = true
  const stop = () => {
    isTracking = false
  }
  const tick = async () => {
    const [shown, sessionId] = await Promise.all([read($, view), $.session.id()])
    if (shown === 'closed' || sessionId === ended) return stop()
    await survey($)
    $.clock.after(POLL_MS, () => void tick().catch(stop))
  }
  $.clock.after(POLL_MS, () => void tick().catch(stop))
}

/** Marks this chat's pane as the person's: it is not opened on its own again. */
const settle = async ($: EngineInterface) => {
  const sessionId = await $.session.id()
  await update($, autoOpened, () => sessionId)
}

/**
 * Opens the pane once per chat, unless the `openPane` option is off, as
 * `/pulse --open` does: nothing is sent that the person did not send. A pane
 * no surface draws yet stays open in the engine, and is taken as shown at the
 * first turn a surface draws it. Never again once it has been shown, or once
 * the person has opened or closed it, so a closed pane stays closed.
 */
const autoOpen = async ($: EngineInterface) => {
  if (!isAutoOpen || !(await (fits ??= engineFits($)))) return
  const [sessionId, done] = await Promise.all([$.session.id(), read($, autoOpened)])
  if (done === sessionId || sessionId === ended) return
  const up = (await $.ui.panes()).find(pane => pane.id === PANE)
  const isPlaced = up === undefined ? (await $.ui.open({ id: PANE, title: TITLE })).isPlaced : up.isPlaced
  if (!isPlaced) return
  await update($, autoOpened, () => sessionId)
  // A pane already up as the person left it (minimized, say) stays as it is.
  if ((await read($, view)) === 'closed') await show($, 'full')
}

/**
 * True while a turn of the main conversation runs, by its own start and end.
 * Never the engine's `busy`, which background agents keep up too, and an
 * answer is not to wait on them.
 */
const isBusy = ($: EngineInterface) => read($, isWorking)

/**
 * Sends a prompt as the person's, with their act as its consent, and says
 * whether the session took it. An engine from before a prompt could carry
 * consent refuses the call; it then goes without, in their words. Throws when
 * the engine refuses both.
 */
const submitAs = async ($: EngineInterface, text: string, consent: string): Promise<Sent> => {
  // One prompt of this mod's at a time, and none into a running turn: of an
  // answer and a refresh pressed together, one goes and the other is not
  // queued behind it. Counted before anything is awaited, so two calls
  // cannot both find none out.
  if (outgoing > 0) return 'busy'
  outgoing += 1
  try {
    if (await isBusy($)) return 'busy'
    const once = async (withConsent: boolean) => {
      const args = { text, asUser: true, ...(withConsent ? { consent } : {}) }
      const entered = await $.prompt.submit(args as Parameters<typeof $.prompt.submit>[0])

      return entered.drop === undefined
    }
    const isTaken = await once(true).catch(() => once(false))
    // It is the person's prompt: what was asked before it is answered.
    if (isTaken) await prompt($).catch(() => undefined)

    return isTaken ? 'sent' : 'failed'
  } finally {
    outgoing -= 1
  }
}

/**
 * Sends one of the answers the board offers as the person's next prompt, and
 * says in one line what happened. `pick` is the answer's place among them or
 * its own words; nothing else is ever sent. `act` is the person's act this
 * answers, in words. `drawn` names the question a button was drawn for,
 * which may no longer be the board's.
 *
 * The answer is marked sent before it goes, so a second press finds it
 * taken; a send that fails takes the mark off again.
 *
 * It goes with the person's act as its consent, so the turn it starts counts
 * as theirs (`submitAs`). From a command's own hook (`isHeld`) the engine
 * refuses any prompt, which would wait on the command: there it goes once
 * the hook has answered.
 */
const send = async (
  $: EngineInterface,
  pick: number | string,
  { act, drawn, isHeld = false }: { act: string; drawn?: string; isHeld?: boolean },
) => {
  const [mine, sessionId] = await Promise.all([shownOf($), $.session.id()])
  // Only this chat's own record, and a question still open on it, may be answered.
  const key = askedOf(mine)
  const answers = offered(mine)
  if (key === undefined || answers.length === 0) {
    return 'Nothing to answer: the board has no question with answers to pick from.'
  }
  // Why nothing was sent, for the pane. An answer already sent for this
  // question stays sent: a reason never brings its buttons back.
  const say = async (note: string) => {
    await update($, answered, was =>
      was?.key === key && was.sent !== undefined ? { ...was, note } : { key, note },
    )

    return note
  }
  if (drawn !== undefined && drawn !== key) return say('The board has changed: nothing sent.')
  // A number is the answer's place, as the pane numbers them, even where an
  // answer is itself a number; anything else is an answer's own words.
  const said = typeof pick === 'string' ? pick.trim().toLowerCase() : undefined
  const place = typeof pick === 'number' ? pick : /^\d+$/.test(said ?? '') ? Number(said) - 1 : undefined
  const answer =
    place === undefined ? answers.find(one => one.trim().toLowerCase() === said) : answers[place]
  if (answer === undefined) {
    const list = answers.map((one, i) => `${i + 1}: ${labelOf(one)}`).join(', ')

    return `Not an answer the board offers. It offers: ${list}.`
  }
  const sent = async () => {
    const was = await read($, answered)

    return was?.key === key ? was.sent : undefined
  }
  const before = await sent()
  if (before !== undefined) return `Already sent: ${labelOf(before)}.`
  if (await isBusy($)) return say('A turn is running: answer once it ends.')

  let isMine = false
  await update($, answered, was => {
    isMine = !(was?.key === key && was.sent !== undefined)

    return isMine ? { key, sent: answer } : was
  })
  if (!isMine) return `Already sent: ${labelOf((await sent()) ?? answer)}.`

  const label = labelOf(answer)
  // The one reason that takes the mark off: this send did not go.
  const failed = async () => {
    const note = `Could not send "${label}". Try again.`
    await update($, answered, () => ({ key, note }))

    return note
  }
  const consent = `${act}, to answer "${labelOf(mine?.board?.needsYou?.question ?? '')}"`
  const go = async () => {
    const sent = await submitAs($, answer, consent).catch(() => 'failed' as const)
    if (sent === 'sent') return `sent: ${label}`
    if (sent === 'failed') return failed()
    const note = 'A turn is running: answer once it ends.'
    await update($, answered, () => ({ key, note }))

    return note
  }
  if (!isHeld) return go()
  // A command's hook holds the turn a prompt would wait on, and the engine
  // refuses one from there: it goes once the command has answered, if this
  // is still the chat and no turn has started since.
  $.clock.after(0, async () => {
    if ((await $.session.id()) !== sessionId || (await isBusy($))) {
      await update($, answered, () => ({ key, note: 'A turn started first: nothing sent.' }))

      return
    }
    await go()
  })

  return `sending: ${label}`
}

/**
 * Asks the model for a board, as the person's own prompt, when `/cockpit`
 * opens the pane on a chat that has a record and no board of its own. Says
 * what it did: `asked`, `asking` (one is already out, and no turn has ended
 * since), or `no`. Called only from the command, so the ask is the person's;
 * never while a turn runs, never on the clock's own account. The engine
 * refuses a prompt from a command's hook, so it goes once the command has
 * answered, and only if this is still the chat, no turn has started and the
 * pane is still up.
 */
const ask = async ($: EngineInterface): Promise<'asked' | 'asking' | 'no'> => {
  const [held, sessionId, was] = await Promise.all([read($, kept), $.session.id(), read($, asking)])
  if (held === null || held.sessionId !== sessionId || held.board !== undefined) return 'no'
  // One ask out at a time: another only once a turn has ended since.
  if (was === ASKING) return 'asking'
  if (await isBusy($)) {
    await update($, asking, () => BUSY)

    return 'no'
  }
  await update($, asking, () => ASKING)
  $.clock.after(0, async () => {
    const [now, shown] = await Promise.all([$.session.id(), read($, view)])
    if (now !== sessionId || (await read($, asking)) !== ASKING) return
    // Hidden before it went: nothing is asked for a pane nobody sees.
    if (shown === 'closed') {
      await update($, asking, () => null)

      return
    }
    if (await isBusy($)) {
      await update($, asking, () => BUSY)

      return
    }
    const sent = await submitAs(
      $,
      ASK,
      `Typed /${COMMAND}, which opens the cockpit and asks for a board when the chat has none`,
    ).catch(() => 'failed' as const)
    if (sent !== 'sent') await update($, asking, () => (sent === 'busy' ? BUSY : UNASKED))
  })

  return 'asked'
}

/**
 * The band's refresh: asks the model for the board again, as the person's
 * own prompt (`ASK`), and says whether it went. Only between turns, and never
 * queued: a press while a turn runs, or while an earlier press's prompt is
 * still on its way in, does nothing. Being the person's prompt, it closes the
 * question on screen as any prompt of theirs does; the board the model prints
 * back asks it again if it is still open. With no board yet, the pane says
 * one is asked for, and at the turn's end what came of it, as `/cockpit`'s
 * own ask does.
 */
const refreshBoard = async ($: EngineInterface) => {
  presses += 1
  const mine = presses
  // The mark first, then the checks: a second press finds it taken.
  let isMine = false
  await update($, refreshing, was => {
    isMine = was === null

    return isMine ? mine : was
  })
  if (!isMine) return false
  const giveUp = () => update($, refreshing, was => (was === mine ? null : was))
  let isTaken = false
  try {
    const [held, sessionId, was] = await Promise.all([read($, kept), $.session.id(), read($, asking)])
    // Not while `/cockpit`'s own ask is out, and only between turns.
    if (held === null || held.sessionId !== sessionId || was === ASKING || (await isBusy($))) return false
    const isBare = held.board === undefined
    if (isBare) await update($, asking, () => ASKING)
    const sent = await submitAs($, ASK, REFRESHED).catch(() => 'failed' as const)
    isTaken = sent === 'sent'
    if (!isTaken && isBare) await update($, asking, () => (sent === 'busy' ? BUSY : UNASKED))

    return isTaken
  } finally {
    // Whatever stopped it short, the mark goes with it; one that went is let
    // go when its prompt is in or its turn ends.
    if (!isTaken) await giveUp().catch(() => undefined)
  }
}

/** Whether a prompt is one of the pane's own commands, not a word to the model. */
const isPaneCommand = (command: { name: string; args: string } | undefined) =>
  command !== undefined && (command.name === COMMAND || (command.name === SKILL_COMMAND && FLAGS.test(command.args)))

/** The pane as the engine lists it now, and whether it is on screen. */
const paneNow = async ($: EngineInterface) => {
  const up = (await $.ui.panes()).find(pane => pane.id === PANE)

  return { up, isSeen: up !== undefined && up.isShown && up.isPlaced }
}

/**
 * `/pulse --open` (`full`) and `--min` (`compact`): shows the pane that way,
 * opening it when it is not up and bringing it to the front when it is up
 * but unseen. Asks the model for nothing: with no board yet, `/pulse`
 * prints one into it.
 */
const openPane = async ($: EngineInterface, next: 'full' | 'compact') => {
  const { up, isSeen } = await paneNow($)
  const was = await read($, view)
  if (isSeen && was === next) return next === 'full' ? 'Cockpit already open.' : 'Cockpit already minimized.'
  if (!isSeen) {
    // An open pane is not brought forward by opening it again: closed first.
    if (up !== undefined) await $.ui.close({ id: PANE })
    const opened = await $.ui.open({ id: PANE, title: TITLE })
    if (!opened.isPlaced) {
      await show($, 'closed')

      return `Cockpit opened, but nothing draws it here yet: ${opened.reason}`
    }
  }
  await show($, next)
  if (next === 'compact') return 'Cockpit minimized. /pulse --open shows it whole, /pulse --hide hides it.'
  const held = await read($, kept)

  return held?.board === undefined ? 'Cockpit shown. /pulse prints a board into it.' : 'Cockpit shown.'
}

/** `/pulse --hide`: takes the pane down; the row above the prompt comes back. */
const hidePane = async ($: EngineInterface) => {
  const { up } = await paneNow($)
  if (up === undefined) {
    await show($, 'closed')

    return 'Cockpit is not shown. /pulse --open shows it.'
  }
  await $.ui.close({ id: PANE })
  await show($, 'closed')

  return 'Cockpit hidden. /pulse --open shows it.'
}

/**
 * `/pulse --switch <number or id>`: the chat by its number in the all-chats
 * view or its id (or the start of it), as its button does. Run again while
 * the pane asks about that chat, it is the yes. `/pulse --tab` (`isTab`)
 * opens another project's chat in a new tab of this terminal the same way.
 */
const switchTo = async ($: EngineInterface, said: string, { isTab = false } = {}) => {
  const found = await pickedBy($, said)
  if (typeof found === 'string') return found
  const text = said.trim()
  const isNumber = /^\d+$/.test(text)
  const sessionId = await $.session.id()
  // A number again while a question is up is its yes only where that row is still the chat asked about.
  const was = await read($, switching)
  const isUp = was?.from === sessionId && was.step === 'asked' && was.at !== undefined && (await $.clock.now()) - was.at < ASKED_MS
  if (isNumber && isUp && was?.target !== found.chat.sessionId) {
    return `The list has moved: row ${text} is now "${chatName(found.chat)}", not the chat the question on screen is about. Press y in the pane to answer it; n leaves it.`
  }

  return asked($, await choose($, found.chat.sessionId, { isAgain: true, isHeld: true, isTab }), found.chat.sessionId)
}

/**
 * The chat a command names: by its number in the all-chats view as last
 * drawn, or by its id or the start of it; else why none, in a line.
 */
const pickedBy = async ($: EngineInterface, said: string): Promise<Pick | string> => {
  // A number is the one the person read: the list as last drawn, not one read afresh, where places may have moved.
  const sessionId = await $.session.id()
  const text = said.trim()
  const isNumber = /^\d+$/.test(text)
  const rows = drawnRows?.sessionId === sessionId ? drawnRows.places : undefined
  // The chat that number's row was drawn for, as drawn: never a place worked out again, where rows may have moved.
  const drawn = isNumber ? rows?.get(Number(text)) : undefined
  if (isNumber && drawn === undefined && rows === undefined && text.length < 4) {
    return 'No list to pick from yet: /pulse --all shows the chats, numbered.'
  }
  const picks = await picksNow($)
  // A number no row was drawn for (under `+N more`, or above the prompt) picks no place: it may only be the start of an id.
  const starts = picks.filter(pick => text.length >= 4 && pick.chat.sessionId.startsWith(text))
  const found =
    drawn !== undefined
      ? picks.find(pick => pick.chat.sessionId === drawn)
      : isNumber
        ? starts.length === 1
          ? starts[0]
          : undefined
        : pickBy(picks, text)

  return found ?? `No chat ${text} in the list: /pulse --all shows them, numbered.`
}

/**
 * `/pulse --copy <number or id>`: puts the chat's resume command on the
 * clipboard, where the pane shows one for it (another project's chat, or one
 * that may still be open somewhere), and shows that note, its key reading
 * `copied` for a moment. Where it can't be copied, the answer carries the
 * command to select instead. Nothing is switched, opened or ended.
 */
const copyTo = async ($: EngineInterface, said: string, { isHere = true } = {}) => {
  if (isGoing) return 'A switch is under way.'
  const found = await pickedBy($, said)
  if (typeof found === 'string') return found
  const plan = await planOf($, found.chat.sessionId)
  if (plan.kind !== 'note') return `Nothing to copy: "${chatName(found.chat)}" is this project's, and /pulse --switch ${said.trim()} resumes it here.`
  const { command } = plan
  if (!isCopyable(command)) {
    return command === undefined ? `Nothing to copy.\n${plan.text}` : `Can't copy this one safely: select it instead.\n${plan.text}\n${command}`
  }
  // Typed on another device, this machine's clipboard is not the one meant: the command is given to select.
  if (!isHere) return `Not copied from another device: select it instead.\n${plan.text}\n${command}`
  // The answer carries the note's warning wherever it has one: the pane may not show it.
  const warned = plan.text.includes('\n') ? `\n${plan.text}` : ''
  const answer = (isCopied: boolean) => (isCopied ? `Copied: ${command}${warned}` : `Couldn't copy it here: select it instead.${warned}\n${command}`)
  const sessionId = await $.session.id()
  const was = await read($, switching)
  // A question on screen stays: the command is copied, and the pane is left as it is.
  if (was?.from === sessionId && was.step !== 'note') return answer(await copyOf($, command))
  await noteOf($, sessionId, plan.text, command, plan)
  await showAll($)
  const shown = await read($, switching)

  return answer(shown !== null && (await copied($, shown, await copyOf($, command))))
}

/** Shows the pane whole on every chat, where the switcher's question or note stands. */
const showAll = async ($: EngineInterface) => {
  const isAll = (await read($, view)) === 'full' && (await read($, panel)) === 'all' && (await paneNow($)).isSeen
  if (isAll) return
  await settle($).catch(() => undefined)
  await openPane($, 'full').catch(() => undefined)
  if ((await read($, view)) === 'full') {
    await update($, panel, () => 'all' as const)
    track($)
  }
}

/**
 * A command's answer once the switcher has asked: the pane is shown on every
 * chat, so its yes is a key away, and the answer says how to give it.
 */
const asked = async ($: EngineInterface, text: string, target: string | undefined) => {
  const [was, sessionId] = await Promise.all([read($, switching), $.session.id()])
  // Only a question this command has just put: a yes it gave goes on, unasked.
  if (was?.from !== sessionId || was.step !== 'asked' || was.target !== target || text !== was.text) return text
  await showAll($)
  return `${text}\nPress y in the pane, or run the same command again, to go ahead; n leaves things as they are.`
}

/**
 * `/pulse --all`: the pane's `a`. Turns the pane's body to every chat,
 * or back to this chat's board, and shows the pane whole for it.
 */
const toggleAll = async ($: EngineInterface) => {
  const { isSeen } = await paneNow($)
  const isAll = isSeen && (await read($, view)) === 'full' && (await read($, panel)) === 'all'
  if (!isSeen || (await read($, view)) !== 'full') {
    const opened = await openPane($, 'full')
    if ((await read($, view)) !== 'full') return opened
  }
  await update($, panel, () => (isAll ? 'board' : 'all'))
  if (isAll) await survey($).catch(() => undefined)
  else await readChats($).catch(() => undefined)
  track($)

  return isAll ? "Cockpit shows this chat's board." : 'Cockpit shows every chat. /pulse --all again for this one.'
}

/** A span's style as a Text takes it, with nothing left `undefined`. */
const styleOf = ({ color, isDim, isBold }: Span) => ({
  ...(color === undefined ? {} : { color }),
  ...(isDim === true ? { dimColor: true } : {}),
  ...(isBold === true ? { weight: 'bold' as const } : {}),
})

// This mod watches: every hook passes its event on unchanged, and one that
// fails is skipped, so the session behaves the same with or without it. What
// it does is at the person's own press or command: it sends the answer they
// picked, from those the board offers, as their next prompt, or switches
// this terminal to the chat they picked, ending the process that holds it
// only after their yes.
export const register: Register = (on, options) => {
  // The `openPane` option: on unless the person turned it off in /config.
  isAutoOpen = (options as { openPane?: unknown } | undefined)?.openPane !== false
  // The `handoffPrompt` option: the new chat's starter after a handoff.
  starterTemplate = (options as { handoffPrompt?: unknown } | undefined)?.handoffPrompt
  // The process starting, or this mod loading: a chat opened here has its
  // record before its first turn. One begun by /clear gets it as its first
  // turn starts.
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // Too old a Claude Code: the cockpit stays off, and the skill is all.
    if (await isOffNow($)) return started
    // Whatever chat this is, the engine has just said it is live.
    ended = undefined
    // The command first, so a record that cannot be written costs no command.
    // `/pulse` itself is the skill's, which the engine will not let this mod
    // register: its flags are heard on the skill's run (`command.run` below).
    // `/cockpit` and `/pulse-live` are the pane's names from before 0.9.0,
    // kept for one release. Where a name is held (the cockpit or pulse-live
    // plugin itself still installed), the engine refuses the whole
    // registration, so `/cockpit` is then tried alone. Both spelled out in
    // full, so `claude plugin validate` reads every name this mod registers.
    await $.command
      .register({
        name: COMMAND,
        description: 'Old name for the pulse pane, kept for one release: /pulse --open, --min, --hide',
        argumentHint: '[answer <number or answer>]',
        aliases: [ALIAS],
      })
      .catch(() =>
        $.command.register({
          name: COMMAND,
          description: 'Old name for the pulse pane, kept for one release: /pulse --open, --min, --hide',
          argumentHint: '[answer <number or answer>]',
        }),
      )
      .catch(() => undefined)
    // A pane outlives a reload of this mod, and a turn does not wait for one:
    // what is kept about either is put right by what the engine says now.
    const isUp = await $.ui
      .panes()
      .then(panes => panes.some(pane => pane.id === PANE))
      .catch(() => false)
    if (!isUp) await closeView($).catch(() => undefined)
    else if ((await read($, view)) !== 'closed') {
      watch($)
      track($)
    }
    // A switch this module was carrying out when it reloaded is not under way now.
    await update($, switching, was => (was?.step === 'going' ? null : was)).catch(() => undefined)
    // A turn's end missed while this mod was off would leave every answer
    // refused. An engine that says the session is not busy settles it; one
    // that does not say leaves what is kept.
    const { state } = (await $.session.info()) as { state?: { status?: string } }
    if (state?.status === 'idle') {
      await update($, isWorking, () => false).catch(() => undefined)
      await update($, refreshing, () => null).catch(() => undefined)
      // A note's turn whose end this mod missed has ended: no handoff is under way.
      await update($, handoff, was => (was?.turnId === undefined ? was : null)).catch(() => undefined)
    }
    // The engine's `busy` is not read as a main turn: background agents keep
    // it up too, and a flag set from it would hold every answer back.
    await record($)
    await autoOpen($).catch(() => undefined)
    // Which process holds this chat, for its record: asked once, never waited for.
    void liveNow($)
      .then(async open => {
        const [sessionId, held] = await Promise.all([$.session.id(), read($, kept)])
        const pid = open.rows?.find(row => row.sessionId === sessionId)?.pid
        if (pid !== undefined && held?.sessionId === sessionId && held.auto.pid !== pid) await queued($, undefined, sessionId)
      })
      .catch(() => undefined)

    return started
  }).catch(($, e, next) => next(e))

  // A /clear or a resume puts another chat in this process, with no start of
  // its own: the row goes, and comes back with that chat's first record.
  // However a chat ends (the person leaves, a /clear, a resume, the process
  // told to stop), its record says so.
  on('session.end', async ($, e, next) => {
    // Below the floor the cockpit is off: the event goes on untouched.
    if (await isOffNow($)) return next(e)
    if (ENDS.includes(e.reason)) {
      ended = e.sessionId
      endSeq += 1
      // Its board is from before a resume if the chat comes back: it asks nothing.
      await update($, vouched, was => (was?.sessionId === e.sessionId ? null : was)).catch(() => undefined)
    }
    if (e.reason === 'clear' || e.reason === 'resume') {
      // What `claude agents` said named the chat leaving under this process: asked afresh from here.
      liveAsk = undefined
      liveGen += 1
      await update($, live, () => null).catch(() => undefined)
      await update($, kept, () => null)
      await update($, answered, () => null)
      await update($, isWorking, () => false)
      await update($, asking, () => null)
      await update($, refreshing, () => null)
    }
    // A chat that ends has no handoff of its own under way any more.
    if (ENDS.includes(e.reason)) await update($, handoff, was => (was?.sessionId === e.sessionId ? null : was)).catch(() => undefined)
    if (ENDS.includes(e.reason)) await end($, e.sessionId)
    // This mod alone turned off: its pane is drawn by nothing from now on.
    else if (e.reason === 'unload') {
      // Nothing draws the pane from now on, and nothing looks for boards.
      await closeView($).catch(() => undefined)
      await end($, e.sessionId, false).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // `/cockpit` shows the whole board in a pane, minimizes it, then hides
  // it. The engine's own list says whether the pane is on screen, so one the
  // person closed by its mark is shown again, not "hidden" a second time.
  // One that is open and unseen (behind another pane's tab, or drawn by no
  // surface yet) is closed and opened anew, which is what brings a pane to
  // the front: opening an open one leaves it where it is.
  // `/cockpit answer <which>` sends one of the board's answers instead.
  on('command.run', { command: COMMAND }, async ($, e) => {
    const which = ANSWERS.exec(e.args)
    // The person has the pane in hand: it is not opened on its own after this.
    if (which === null) await settle($).catch(() => undefined)
    if (which !== null) {
      if (which[1] === undefined) return { text: USAGE }
      const act = `Typed /${COMMAND} ${e.args.trim()}`

      return { text: await send($, which[1], { act, isHeld: true }) }
    }
    if (e.args.trim() !== '') return { text: USAGE }

    const up = (await $.ui.panes()).find(pane => pane.id === PANE)
    const isSeen = up !== undefined && up.isShown && up.isPlaced
    if (isSeen && (await read($, view)) !== 'compact') {
      await show($, 'compact')

      return { text: 'Cockpit minimized. /cockpit hides it.' }
    }
    if (up !== undefined) await $.ui.close({ id: PANE })
    if (isSeen) {
      await show($, 'closed')

      return { text: 'Cockpit hidden.' }
    }
    const opened = await $.ui.open({ id: PANE, title: TITLE })
    await show($, opened.isPlaced ? 'full' : 'closed')
    if (!opened.isPlaced) return { text: `Cockpit opened, but nothing draws it here yet: ${opened.reason}` }
    // A pane with no board in it asks for one, so `/pulse` need not follow.
    const asked = await ask($).catch(() => 'no' as const)

    return {
      text:
        asked === 'asked'
          ? 'Cockpit shown, and a board asked for. /cockpit minimizes it.'
          : asked === 'asking'
            ? 'Cockpit shown; a board is already asked for. /cockpit minimizes it.'
            : 'Cockpit shown. /cockpit minimizes it.',
    }
  }).catch(() => ({ text: 'Cockpit: that could not be done.' }))

  // `/pulse` with one of the pane's flags works the pane here and now, and
  // runs no skill: no model turn. Anything else typed after `/pulse` (none,
  // `-r`, words) goes on to the skill, which prints the board. Where this
  // hook does not run (managed settings, an older Claude Code), the flag
  // reaches the skill, which says the pane is not here and prints the board.
  on('command.run', { command: SKILL_COMMAND }, async ($, e, next) => {
    const flag = (await isOffNow($)) ? null : FLAGS.exec(e.args)
    if (flag === null) return next(e)
    const name = (flag[1] ?? '').toLowerCase()
    const rest = flag[2] === '' ? undefined : flag[2]
    if (name === '--answer') {
      if (rest === undefined) return { text: FLAG_USAGE }
      const act = `Typed /pulse ${e.args.trim()}`

      return { text: await send($, rest, { act, isHeld: true }) }
    }
    if (name === '--switch' || name === '--tab') {
      if (rest === undefined) return { text: FLAG_USAGE }

      return { text: await switchTo($, rest, { isTab: name === '--tab' }) }
    }
    if (name === '--copy') return { text: rest === undefined ? FLAG_USAGE : await copyTo($, rest, { isHere: e.origin.kind === 'composer' }) }
    if (rest !== undefined) return { text: FLAG_USAGE }
    if (name === '--handoff') return { text: await handOff($, { isHeld: true }) }
    if (name === '--new') return { text: await asked($, await choose($, undefined, { isAgain: true, isHeld: true }), undefined) }
    // The person has the pane in hand: it is not opened on its own after this.
    await settle($).catch(() => undefined)
    if (name === '--hide') return { text: await hidePane($) }
    if (name === '--all') return { text: await toggleAll($) }

    return { text: await openPane($, name === '--open' ? 'full' : 'compact') }
  }).catch(($, e, next) =>
    next.called ? next(e) : { text: 'Pulse: the pane could not do that.' },
  )

  // The person's own close, by the pane's mark or its key: the row comes back.
  on('ui.close', async ($, e, next) => {
    // Below the floor the cockpit is off: the event goes on untouched.
    if (await isOffNow($)) return next(e)
    if (e.id === PANE) {
      // Not the mod's own unload: a reload keeps what the person did.
      if (e.origin?.kind !== 'unload') await settle($).catch(() => undefined)
      await show($, 'closed')
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The person's prompt, typed or sent from elsewhere as theirs, closes the
  // board's question: a typed answer is an answer too. Only a prompt known to
  // be theirs (`isTheirs`): not a notice the session got (an agent done, a
  // timer, a host's "finished a turn"), not one of no known origin, and not
  // the pane's own commands (`/cockpit`, a `/pulse` pane flag). Only such a prompt is the last prompt a board must
  // be newer than (`prompted`), so a notice neither closes nor stales one.
  on('prompt.submit', async ($, e, next) => {
    // Below the floor the cockpit is off: the event goes on untouched.
    if (await isOffNow($)) return next(e)
    const isPerson = isTheirs(e.origin, (e as { isMeta?: unknown }).isMeta)
    // A background task's notification: a workflow run of this chat's may
    // have ended, and says how.
    if ((e.origin as { kind?: unknown } | undefined)?.kind === 'task-notification' && typeof e.text === 'string') {
      for (const { taskId, status } of noticesOf(e.text)) {
        await changeRuns($, (was, at) => runEnded(was, at, taskId, status)).catch(() => undefined)
      }
    }
    if (isPerson && !isPaneCommand(e.command)) {
      await prompt($).catch(() => undefined)
      // The record on disk too, for a prompt that starts no turn of its own.
      void queued($).catch(() => undefined)
    }
    // The skill's run for a handoff's note is in: the turn it starts (inside `next`) writes the note.
    if (e.command?.name === SKILL_COMMAND && e.command.args.trim() === HANDOFF_ARGS) {
      const held = await handoffNow($).catch(() => undefined)
      if (held !== undefined && held.turnId === undefined) {
        await update($, handoff, was => (was?.sessionId === held.sessionId && was.at === held.at ? { ...was, isSubmitted: true as const } : was))
      }
    }
    const done = await next(e)
    // A prompt in, not a command's, has had its turn started (`turn.start`
    // marks it running, before `next` answers) or waits behind the running
    // one: a refresh press's prompt is in, and the turn holds the refresh off.
    if ((done as { drop?: unknown }).drop === undefined && e.command === undefined) {
      await update($, refreshing, () => null).catch(() => undefined)
    }
    return done
  })

  // Who wrote the board. Subagents share the chat's id, so the file alone
  // cannot say. The main conversation's own pulse call vouches for the board
  // it leaves only when that is the board its own command carries: a write
  // by a subagent (or anything else) that lands while it runs leaves a board
  // the call did not say, and nothing is vouched. So subagent calls running
  // alongside take nothing away. Any subagent call that leaves the board
  // changed, with no main pulse call alongside, marks that board as not this
  // chat's. A pulse call that says
  // where it wrote the board is taken at its word for where, so the file is
  // found wherever its `$TMPDIR` is. Passes every call on unchanged, and
  // runs it once.
  on('tool.call', { tool: WATCHED }, async ($, e, next) => {
    // Below the floor the cockpit is off: the event goes on untouched.
    if (await isOffNow($)) return next(e)
    // Taken before anything is awaited: a chat that ends from here on ends
    // while the call runs.
    const ends = endSeq
    const isMain = e.agentId === undefined
    const command = (e as { command?: unknown }).command
    const isBash = e.tool === 'Bash' && typeof command === 'string' && PULSE_CALL.test(command)
    const isPulse = isMain && isBash
    const isSub = !isMain
    // `gh pr create`, by the chat or any of its agents: the PR it prints is opened.
    const isPr = e.tool === 'Bash' && typeof command === 'string' && PR_CREATE.test(command)
    if (!isPulse && !isSub) {
      if (!isPr) return next(e)
      const done = await next(e)
      opened($, done)

      return done
    }
    const [sessionId, since] = await Promise.all([
      $.session.id().catch(() => undefined),
      $.clock.now().catch(() => undefined),
    ])
    const at = sessionId === undefined ? undefined : await boardAtOf($, sessionId).catch(() => undefined)
    if (sessionId === undefined || since === undefined || at === undefined) return next(e)
    const look = () => textOf($, at.paths).catch(() => undefined)
    // The board a call left: the file it said it wrote, else the first known.
    // One it said it wrote is changed by it, whatever was there before.
    const left = async (done: unknown, before: string | undefined) => {
      const said = isBash ? printedOf(done, sessionId) : undefined
      // A file that is not this user's own to read is as good as none said.
      const printed = said !== undefined && (await isOwnBoard($, said).catch(() => false)) ? said : undefined
      const after = printed === undefined ? await look() : await textOf($, [printed]).catch(() => undefined)

      return { printed, after, isChanged: after !== undefined && (printed !== undefined || after !== before) }
    }
    // Counted before the board is read, so a call that starts and ends while
    // it is read is seen.
    if (isSub) {
      const [isAlone, pulses] = [pulseCalls === 0, pulseSeq]
      const before = await look()
      const done = await next(e)
      const { after, isChanged } = await left(done, before)
      // A main pulse call alongside may be what changed it: that call vouches
      // for nothing, so the board shows and asks nothing.
      const isSubOnly = isAlone && pulseCalls === 0 && pulses === pulseSeq
      if (isSubOnly && isChanged && after !== undefined) {
        await update($, foreign, was => ({
          sessionId,
          texts: [...(was?.texts ?? []), after].slice(-FOREIGN),
        })).catch(() => undefined)
      }
      if (isPr) opened($, done)

      return done
    }
    // The board the call says it writes: the one in its own heredoc.
    const meant = isText(command) ? boardIn(command) : undefined
    pulseCalls += 1
    pulseSeq += 1
    let done
    let before
    try {
      before = await look()
      done = await next(e)
    } finally {
      pulseCalls -= 1
    }
    const { printed, after, isChanged } = await left(done, before)
    const isLive = ends === endSeq
    // Where the chat's board is from now on: the record carries it, for a
    // reload of this mod and for any other reader.
    if (printed !== undefined && isLive) learn(sessionId, printed)
    const found = after === undefined ? undefined : boardOf(after)
    const isMeant = meant !== undefined && found !== undefined && isSameBoard(meant, found)
    if (isLive) {
      // The call replaces whatever was vouched before: a board it did not
      // leave as it said leaves nothing vouched, so an older board copied
      // back over the file cannot bring that board's question back.
      // Stamped with when the call began: a prompt sent while it ran is later.
      const text = isChanged && isMeant ? after : undefined
      await update($, vouched, was =>
        text !== undefined ? { sessionId, text, at: since } : was?.sessionId === sessionId ? null : was,
      ).catch(() => undefined)
      void queued($, undefined, sessionId).catch(() => undefined)
    }

    return done
  })

  // A workflow run starting. The Workflow call answers at once, with the
  // background task the run is (which its end names) and its run id (which
  // its agents' spawns carry). Passes the call on unchanged. Only Workflow is
  // heard here: the call returns at once, so hearing it holds nothing back.
  on('tool.call', { tool: ['Workflow'] }, async ($, e, next) => {
    if (await isOffNow($)) return next(e)
    const done = await next(e)
    try {
      const { result, isError } = (done ?? {}) as { result?: unknown; isError?: unknown }
      const { status, taskId, runId, workflowName, error } = (result ?? {}) as Record<string, unknown>
      const asked = (e as { name?: unknown }).name
      // A run elsewhere (`remote_launched`) has no agents here to count.
      if (isError !== true && status === 'async_launched' && isText(taskId) && taskId !== '' && error === undefined) {
        const name = isText(workflowName) && workflowName.trim() !== '' ? workflowName : isText(asked) ? asked : undefined
        await changeRuns($, (was, at) =>
          launched(was, at, {
            taskId,
            ...(isText(runId) ? { runId } : {}),
            ...(isText(e.tool_use_id) ? { toolUseId: e.tool_use_id } : {}),
            ...(name === undefined ? {} : { name }),
          }),
        )
      }
    } catch {
      // A run this could not read is not drawn; the call stands.
    }

    return done
  })

  // These events are newer than some engines this mod runs on: an engine
  // that refuses them leaves the runs to what the Workflow call and the
  // turn ends tell, and the rest of the mod as it was.
  try {
    // A workflow run's script starting an agent: its run has one more out,
    // and that agent's turn end (`turn.complete`) says whether it finished.
    // The engine lists no workflow agent, so this is the only count of them.
    on('agent.spawn', async ($, e, next) => {
      const { workflow } = e
      if (await isOffNow($)) return next(e)
      const done = await next(e)
      try {
        const { deny, agentId, model } = (done ?? {}) as { deny?: unknown; agentId?: unknown; model?: unknown }
        // Any agent's start, held for its end. A resumed run (an agent woken
        // again, a teammate back from disk) is not a new start: it runs on untold.
        if (deny === undefined && e.resume === undefined && isText(agentId) && agentId !== '') {
          const one = {
            agentType: e.subagentType,
            ...(isText(model) && model !== '' ? { model } : {}),
            ...(workflow === undefined ? {} : { runId: workflow.runId, index: workflow.agentIndex }),
          }
          started.set(agentId, one)
          // The oldest give way: an agent whose end never came is not held for ever.
          for (const id of started.keys()) {
            if (started.size <= STARTED) break
            started.delete(id)
          }
          const { description } = e
          const parentId = e.parentAgentId
          tell($, () => ({
            type: 'agent.start',
            id: agentId,
            ...one,
            ...(isText(description) && description !== '' ? { description } : {}),
            ...(isText(parentId) ? { parentId } : {}),
          }))
        }
        if (deny === undefined && workflow !== undefined) {
          await changeRuns($, (was, at) =>
            spawned(was, at, {
              runId: workflow.runId,
              toolUseId: e.tool_use_id,
              index: workflow.agentIndex,
              ...(isText(agentId) ? { agentId } : {}),
            }),
          )
        }
      } catch {
        // Not counted; the spawn stands.
      }

      return done
    })

    // The session's background work in flight, as each Stop and SubagentStop
    // hears it (`stopped`).
    on('classic.Stop', async ($, e, next) => {
      // Read before the hooks beneath run: the list is of the moment the
      // event was raised, and a run launched while they run is not on it.
      if (!(await isOffNow($))) await stopped($, e.background_tasks)

      return next(e)
    }).catch(($, e, next) => next(e))
    on('classic.SubagentStop', async ($, e, next) => {
      // Read before the hooks beneath run: the list is of the moment the
      // event was raised, and a run launched while they run is not on it.
      if (!(await isOffNow($))) await stopped($, e.background_tasks)

      return next(e)
    }).catch(($, e, next) => next(e))
  } catch {
    // No such event here.
  }

  // The engine says the session has nothing running: no main turn is either,
  // so a turn end this mod missed holds nothing back.
  on('session.state', async ($, e, next) => {
    // Below the floor the cockpit is off: the event goes on untouched.
    if (await isOffNow($)) return next(e)
    const { status } = e as { status?: string }
    // `waiting` is a prompt waiting on the person (a permission prompt, say),
    // which can be in the middle of a turn: not idle.
    if (status === 'idle') {
      await update($, isWorking, () => false)
      await update($, refreshing, () => null)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The engine measured the session and its context or cost moved: the record
  // takes the new figures, between the turn ends that write it anyway.
  // An engine from before this event refuses the hook: the turn ends still
  // carry the figures there.
  try {
    on('session.measure', async ($, e, next) => {
      if (await isOffNow($)) return next(e)
      const done = await next(e)
      if (!(e.changed ?? []).some(unit => unit === 'context' || unit === 'cost')) return done
      const [held, sessionId] = await Promise.all([read($, kept), $.session.id()])
      const usage = usageOf(e)
      if (held?.sessionId === sessionId && JSON.stringify(figuresOf(held.usage)) !== JSON.stringify(usage)) {
        void queued($, undefined, sessionId).catch(() => undefined)
      }

      return done
    }).catch(($, e, next) => next(e))
  } catch {
    // No such event here.
  }

  // The main conversation compacting: how full its context was before. Not a
  // subagent's own, nor one computed ahead of time (`precompute`), which
  // changes nothing yet. An engine from before this event refuses the hook,
  // and its compactions go untold.
  try {
    on('session.compact', async ($, e, next) => {
      if (e.agentId !== undefined || e.trigger === 'precompute' || (await isOffNow($))) return next(e)
      const before = await usageNow($).catch(() => undefined)
      const done = await next(e)
      if (done.skip === undefined) {
        const { tokensBefore, tokensAfter } = done
        const trigger = e.trigger
        tell($, () => ({
          type: 'compact',
          trigger,
          ...(before?.contextPercent === undefined ? {} : { contextPercent: before.contextPercent }),
          ...(typeof tokensBefore === 'number' ? { tokensBefore } : {}),
          ...(typeof tokensAfter === 'number' ? { tokensAfter } : {}),
        }))
      }

      return done
    }).catch(($, e, next) => next(e))
  } catch {
    // No such event here.
  }

  // A turn of the main conversation begins: no answer is sent until it ends.
  // The record says so too, so a reader tells a running turn from an idle one.
  on('turn.start', async ($, e, next) => {
    // Below the floor the cockpit is off: the event goes on untouched.
    if (await isOffNow($)) return next(e)
    if (e.agentId === undefined) {
      turnNow = { sessionId: await $.session.id(), turnId: e.turnId }
      tell($, async () => ({ type: 'turn.start', ...snapshotOf(await usageNow($)) }))
      await update($, isWorking, () => true)
      // The turn the skill's run for a handoff's note starts is the one that writes it: never one a notice started first.
      const held = await handoffNow($)
      if (held !== undefined && held.turnId === undefined && held.isSubmitted === true) {
        await update($, handoff, was => (was?.sessionId === held.sessionId && was.at === held.at ? { ...was, turnId: e.turnId } : was))
      }
      await record($, 'working')
      // A pane that no surface drew at the start is shown once one does.
      await autoOpen($).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The main conversation's turn end, never a subagent's.
  on('turn.complete', async ($, e, next) => {
    // Below the floor the cockpit is off: the event goes on untouched.
    if (await isOffNow($)) return next(e)
    const done = await next(e)
    if (e.agentId !== undefined) {
      const { agentId, reason, answer, durationMs } = e
      // One of a workflow run's agents: done, or failed.
      await changeRuns($, (was, at) => agentEnded(was, at, agentId, reason)).catch(() => undefined)
      // An agent this process saw start has ended its run; any other loop
      // (the engine's own forks, say) is no agent of the chat's.
      const one = started.get(agentId)
      if (one !== undefined) {
        started.delete(agentId)
        tell($, async () => {
          const listed = (await $.agent.list().catch(() => [] as AgentInfo[])).find(agent => agent.id === agentId)
          const model = listed?.model ?? one.model
          const usd = listed?.cost?.usd

          return {
            type: 'agent.end',
            id: agentId,
            agentType: one.agentType,
            ...(model === undefined ? {} : { model }),
            outcome: outcomeOf(reason, isText(answer) ? answer : ''),
            ...(typeof usd === 'number' && Number.isFinite(usd) ? { costUsd: usd } : {}),
            ...(typeof durationMs === 'number' && Number.isFinite(durationMs) ? { durationMs } : {}),
            ...(one.runId === undefined ? {} : { runId: one.runId }),
            ...(one.index === undefined ? {} : { index: one.index }),
          }
        })
      }

      return done
    }
    const { reason, durationMs } = e
    turnNow = undefined
    tell($, async () => ({
      type: 'turn.end',
      reason,
      ...(typeof durationMs === 'number' && Number.isFinite(durationMs) ? { durationMs } : {}),
      ...snapshotOf(await usageNow($)),
    }))
    await update($, isWorking, () => false)
    await update($, refreshing, () => null)
    // The turn that wrote a handoff's note: once this end has passed (and this chat reads as idle), the note is saved and the new chat started.
    const held = await read($, handoff)
    if (held !== null && held.turnId === e.turnId) {
      await update($, handoff, () => null)
      const { answer } = e
      $.clock.after(0, () => void handedOff($, held, reason, isText(answer) ? answer : '').catch(() => undefined))
    }
    // Why a press sent nothing was about the turn that just ended.
    await update($, answered, was => {
      if (was?.note === undefined) return was

      return was.sent === undefined ? null : { key: was.key, sent: was.sent }
    })
    await record($, e.reason === 'answer' ? 'idle' : e.reason)
    // The turn a board was asked for has ended with none in the record.
    // A turn that kept a board from being asked for is over: the pane says so no longer.
    const was = await read($, asking)
    if (was === BUSY) await update($, asking, () => null)
    // Ended with no board: blamed on pulse only when the turn answered.
    if (was === ASKING && (await read($, kept))?.board === undefined) {
      await update($, asking, () => (e.reason === 'answer' ? MISSED : CUT))
    }

    return done
  }).catch(($, e, next) => next(e))

  // One row above the prompt, from the record as last written:
  //   ◆ lumen  Search rework  ✔3 ▶1 ✖1  needs you: Fix locale here or later?
  // or, with no board, what code read for free. The band asks each plugin
  // for its own row, so another's (orc-ledger's, say) stands beside this one.
  // While the pane is up it has all of this, and the row is not drawn.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const held = await shownOf($)
    const isUp = (await read($, view)) !== 'closed'
    if (e.props.hasSurvey || held === null || isUp || (await isOffNow($))) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const width = Math.max(NARROW, e.props.bodyColumns)
    // How to answer is not said of a question already answered.
    const was = await read($, answered)
    const isOpen = !(was !== null && was.key === askedOf(held) && was.sent !== undefined)
    const row = fit(rowOf(held, e.props.isWorking, isOpen ? width : 0), width)

    return (
      <Box>
        <Text wrap="truncate-end">
          {row.map(span => (
            <Text {...styleOf(span)}>{span.text}</Text>
          ))}
        </Text>
      </Box>
    )
  })

  // The pane (`/pulse --open`): the board, sized to where the surface
  // seated it. Beside the transcript it is whole; above the prompt, where
  // rows are scarce, its tables are cut to what matters now; minimized, it
  // is a few lines. As a widget (a minimized pane on the desktop app) it is
  // the row, which reads at a glance.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Link, Button } = $.ui.resolve(e)
    const held = await shownOf($)
    const isCompact = (await read($, view)) === 'compact'
    const was = (await read($, answered)) ?? undefined
    const note = (await read($, asking)) ?? undefined
    const width = Math.max(NARROW, e.props.bodyColumns)
    const [sessionId, which, out, worktrees, listed, isTurn, inFlight, flows, open, asked_] = await Promise.all([
      $.session.id(),
      read($, panel),
      read($, agentsNow),
      read($, trees),
      read($, chats),
      read($, isWorking),
      read($, refreshing),
      read($, runs),
      read($, live),
      read($, switching),
    ])
    // The refresh works between turns only: greyed while one runs, or while
    // a press's prompt is on its way in.
    const isRefreshOff = isTurn || inFlight !== null
    // Only this chat's own agents and worktrees, never a chat's before a /clear.
    const agents = out?.sessionId === sessionId ? out : undefined
    const ran = flows?.sessionId === sessionId ? flows : undefined
    const isShort = e.props.placement === 'inline'
    const isAll = which === 'all' && !isCompact && held !== null
    // This chat is busy while its turn, an agent, a background shell or a workflow run is going.
    const isHereBusy =
      isTurn ||
      (agents?.rows ?? []).some(row => OUT.has(row.status)) ||
      shellsOf(sessionId) > 0 ||
      (ran?.rows ?? []).some(run => run.status === 'running')
    const project = folderOf(held?.transcriptPath)
    const picks = isAll
      ? picksOf(listed?.rows ?? [], {
          self: sessionId,
          now: listed?.at ?? 0,
          ...(project === undefined ? {} : { project }),
          ...(held === null ? {} : { cwd: held.cwd }),
          live: open,
        })
      : []
    if (isAll) drawnRows = { sessionId, places: new Map(rowsShown(picks, isShort).shown.map(pick => [pick.place, pick.chat.sessionId])) }
    const lines: Line[] =
      held === null
        ? [{ spans: [{ text: NO_RECORD, isDim: true }], isWrapped: true }]
        : e.props.placement === 'widget'
          ? [{ spans: rowOf(held, undefined) }]
          : isAll
            ? allOf(held, picks, {
                width,
                now: listed?.at ?? 0,
                isShort,
                isHereBusy,
                ...(asked_?.from === sessionId ? { switching: asked_ } : {}),
              })
            : paneOf(held, {
                width,
                isCompact,
                isShort,
                ...(was === undefined ? {} : { answered: was }),
                ...(note === undefined ? {} : { asking: note }),
                ...(agents === undefined ? {} : { agents: agents.rows, seenAt: agents.at }),
                ...(ran === undefined ? {} : { runs: ran, now: Math.max(ran.at, agents?.at ?? 0) }),
                ...(worktrees?.sessionId === sessionId ? { worktrees: worktrees.rows } : {}),
              })
    // The question the buttons are drawn for: a press checks it is still the board's.
    const drawn = askedOf(held)

    // On one monospaced face everywhere, so the tables' columns line up off
    // the terminal too. Each line is one Text, so a long one wraps as prose
    // does and a table's is cut at the edge, links and all. The head sits on
    // a band of its own, and a callout's lines in a frame of the warning
    // colour, the frame and its padding taking `FRAME` cells.
    const drawLine = (line: Line, room: number) => {
      const { spans, isWrapped, isHead, choices, callout, pick, actions } = line
      if (callout !== undefined) {
        return (
          <Box flexDirection="column" borderStyle="round" borderColor="warning" paddingX={1}>
            {callout.map(line => drawLine(line, Math.max(NARROW, room - FRAME)))}
          </Box>
        )
      }
      if (choices !== undefined) {
        return (
          <Box gap={2}>
            {choices.map(({ index, label }) => (
              <Button
                key={`answer-${index + 1}`}
                label={label}
                plain
                {...(index < DIGITS ? { hotkey: String(index + 1) } : {})}
                onPress={() =>
                  send($, index, {
                    act: `Pressed "${label}" on the pulse board`,
                    ...(drawn === undefined ? {} : { drawn }),
                  })
                }
              />
            ))}
          </Box>
        )
      }
      // The switcher's own buttons: yes, no, copy, a new chat.
      if (actions !== undefined) {
        return (
          <Box gap={2}>
            {actions.map(({ key, label, hotkey }) => (
              <Button key={key} label={label} hotkey={hotkey} plain onPress={press => act($, key, press.surface)} />
            ))}
          </Box>
        )
      }
      const textsOf = (shown: readonly Span[]) =>
        shown.map(span =>
          span.href === undefined ? (
            <Text {...styleOf(span)}>{span.text}</Text>
          ) : (
            <Link href={span.href} label={span.text} />
          ),
        )
      // A chat's row: its button, which picks it, then the row as text.
      if (pick !== undefined) {
        return (
          <Box gap={1}>
            <Button
              key={pick.key}
              label={pick.label}
              plain
              {...(pick.hotkey === undefined ? {} : { hotkey: pick.hotkey })}
              {...(pick.isDim === true ? { dimColor: true } : {})}
              onPress={() => choose($, pick.key.slice('chat-'.length))}
            />
            <Text wrap="truncate-end">{textsOf(spans)}</Text>
          </Box>
        )
      }
      if (isHead !== true) {
        return (
          <Box>
            <Text wrap={isWrapped === true ? 'wrap' : 'truncate-end'}>
              {spans.length === 0 && ' '}
              {textsOf(isWrapped === true ? spans : fit(spans, room))}
            </Text>
          </Box>
        )
      }
      // The head on its band: the title at the left, cut first; at the right
      // the context fill and cost, then the pane's own control, short where
      // room is.
      // The all-chats view keeps its way back however narrow the pane.
      const isWhole = !isCompact && e.props.placement !== 'widget'
      const band = bandOf(line, room, room >= ROOMY || isAll, isWhole, isWhole && !isAll, isWhole)
      const refreshLabel = band.refresh === 'full' ? 'refresh' : '↻'

      return (
        <Box justifyContent="space-between" backgroundColor={BAND} paddingX={1}>
          <Text wrap="truncate-end">
            {band.spans.length === 0 && band.trail.length === 0 && band.control === 'none' && ' '}
            {textsOf(band.spans)}
          </Text>
          {(band.trail.length > 0 || band.control !== 'none') && (
            <Box gap={2}>
              {band.trail.length > 0 && <Text wrap="truncate-end">{textsOf(band.trail)}</Text>}
              {band.refresh !== 'none' &&
                (isRefreshOff ? (
                  <Box key="refresh">
                    <Text color="inactive" dimColor>
                      r: {refreshLabel}
                    </Text>
                  </Box>
                ) : (
                  <Button
                    key="refresh"
                    label={refreshLabel}
                    hotkey="r"
                    plain
                    dimColor
                    onPress={async () => refreshBoard($)}
                  />
                ))}
              {band.handoff !== 'none' && (
                <Button
                  key="handoff"
                  label={band.handoff === 'full' ? 'handoff' : '↪'}
                  hotkey="h"
                  plain
                  dimColor
                  onPress={async () => {
                    const said = await handOff($)
                    // A question is in the pane, with its keys; anything else is said where it can be seen.
                    if ((await read($, switching))?.step !== 'asked') $.ui.toast(said.split('\n')[0])
                  }}
                />
              )}
              {band.all !== 'none' && (
                <Button
                  key="all"
                  label={band.all === 'full' ? (isAll ? 'this chat' : 'all chats') : isAll ? 'back' : 'all'}
                  hotkey="a"
                  plain
                  dimColor
                  onPress={async () => {
                    const next = (await read($, panel)) === 'all' ? 'board' : 'all'
                    await update($, panel, () => next)
                    // Read before it is drawn, then again every few seconds.
                    if (next === 'all') await readChats($).catch(() => undefined)
                    else await survey($).catch(() => undefined)
                    track($)
                  }}
                />
              )}
              {band.control !== 'none' && (
                <Button
                  key="size"
                  label={
                    band.control === 'full' ? (isCompact ? 'expand' : 'minimize') : isCompact ? '+' : '−'
                  }
                  hotkey="m"
                  plain
                  dimColor
                  onPress={async () => show($, (await read($, view)) === 'compact' ? 'full' : 'compact')}
                />
              )}
            </Box>
          )}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" mono>
        {lines.map(line => drawLine(line, width))}
      </Box>
    )
  })
}
