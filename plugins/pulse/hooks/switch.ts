import type { Chat, Live, LiveChats } from '../types'

// The chat switcher's own reckoning, pure so each step is tested alone: where
// each chat runs, the order the all-chats view numbers them in, the command
// that resumes one elsewhere, and what a switch would cost.

/** Where a chat runs: in this process, open in another, ended, or not known. */
export type Where = 'here' | 'open' | 'ended' | 'unknown'

/** One chat as the switcher numbers it, from 1, with where it runs and whether this process can load it. */
export type Pick = { place: number; chat: Chat; where: Where; live?: Live; isSameProject: boolean }

// A session id offered in a command: UUID-shaped, so it can never paste as a flag.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// What a folder in a command may not hold: a backslash, which fish reads
// differently inside single quotes, and any control character.
// eslint-disable-next-line no-control-regex
const UNQUOTABLE = /[\\\u0000-\u001f\u007f]/

/**
 * The command that resumes a chat in a terminal of the person's own, as recon
 * offers it: `cd '<cwd>' && claude --resume <id>`. None for an id that is not
 * UUID-shaped or a folder that is not absolute or holds a backslash.
 */
export const resumeOf = (cwd: string | undefined, sessionId: string) => {
  if (cwd === undefined || !cwd.startsWith('/') || UNQUOTABLE.test(cwd) || !UUID.test(sessionId)) return undefined

  return `cd '${cwd.replaceAll("'", "'\\''")}' && claude --resume ${sessionId}`
}

// A resume command pulse puts on the clipboard: exactly `resumeOf`'s shape,
// with a folder that holds no quote, backslash or control character.
// eslint-disable-next-line no-control-regex
const COPYABLE = /^cd '\/[^'"\\\u0000-\u001f\u007f]*' && claude --resume [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Whether a command shown to copy may go on the clipboard: one `resumeOf`
 * made, for a UUID-shaped id and a folder with no backslash, quote or
 * control character. Any other is shown to select by hand.
 */
export const isCopyable = (command: string | undefined): command is string => command !== undefined && COPYABLE.test(command)

/**
 * The chats `claude agents --json` printed, each with a session id; undefined
 * when it printed no list. A row with no usable pid is kept, with none: the
 * chat is live whatever its pid.
 */
export const liveOf = (stdout: string): Live[] | undefined => {
  let raw: unknown
  try {
    raw = JSON.parse(stdout)
  } catch {
    return undefined
  }
  if (!Array.isArray(raw)) return undefined

  return raw.flatMap(row => {
    const { sessionId, pid, status, kind } = (row ?? {}) as Record<string, unknown>
    if (typeof sessionId !== 'string' || sessionId === '') return []

    return [
      {
        sessionId,
        ...(Number.isInteger(pid) && (pid as number) > 1 ? { pid: pid as number } : {}),
        status: typeof status === 'string' ? status : 'busy',
        ...(typeof kind === 'string' ? { kind } : {}),
      },
    ]
  })
}

/**
 * Where a chat runs. This chat is here. A chat `claude agents` lists is open
 * in another process. A record that says it ended is ended. Any other is not
 * known: its process may have died, or it may run where `claude agents` does
 * not look (a headless `claude -p` run, measured on 2.1.347; an SDK host; an
 * older Claude Code), and a chat that may be live is never loaded here.
 * `now` is kept for callers; where runs on no clock.
 */
export const whereOf = (
  chat: Chat,
  self: string,
  live: LiveChats | null | undefined,
  _now = 0,
): { where: Where; live?: Live } => {
  if (chat.sessionId === self) return { where: 'here' }
  const found = live?.rows?.find(row => row.sessionId === chat.sessionId)
  if (found !== undefined) return { where: 'open', live: found }

  return { where: chat.isEnded === true ? 'ended' : 'unknown' }
}

/**
 * The chats as the all-chats view numbers them: the live ones first (here,
 * open elsewhere, not known), as recon sorts them, then the ended ones, the
 * latest first. `sorted` is already in recon's order.
 */
export const picksOf = (
  sorted: readonly Chat[],
  {
    self,
    now,
    project,
    cwd,
    live,
  }: { self: string; now: number; project?: string; cwd?: string; live: LiveChats | null | undefined },
): Pick[] => {
  const all = sorted.map(chat => {
    const found = whereOf(chat, self, live, now)
    const isSameProject =
      project !== undefined && chat.project !== undefined ? chat.project === project : cwd !== undefined && chat.cwd === cwd

    return { chat, ...found, isSameProject }
  })
  const ended = all.filter(one => one.where === 'ended').sort((a, b) => b.chat.lastAt - a.chat.lastAt)

  return [...all.filter(one => one.where !== 'ended'), ...ended].map((one, i) => ({ ...one, place: i + 1 }))
}

/** The folder a file is in; undefined for a path that is not absolute. */
export const folderOf = (path: unknown) =>
  typeof path === 'string' && path.startsWith('/') && path.lastIndexOf('/') > 0 ? path.slice(0, path.lastIndexOf('/')) : undefined

const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** What runs in a chat, in words: `a turn, 2 subagents and 1 background shell`; '' for nothing. */
export const runningOf = ({
  isTurn = false,
  agents = 0,
  shells = 0,
  workflows = 0,
}: {
  isTurn?: boolean
  agents?: number
  shells?: number
  workflows?: number
}) => {
  const parts = [
    ...(isTurn ? ['a turn'] : []),
    ...(agents > 0 ? [counted(agents, 'subagent')] : []),
    ...(shells > 0 ? [counted(shells, 'background shell')] : []),
    ...(workflows > 0 ? [counted(workflows, 'workflow run')] : []),
  ]
  if (parts.length <= 1) return parts.join('')

  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
}

/**
 * Why the process that holds a chat open elsewhere is not one pulse ends, in
 * a phrase; undefined where it is. Only an interactive session (`kind` said,
 * and `interactive`) with a pid of its own, holding no other chat, is ended:
 * ending a process ends every conversation in it.
 */
export const unendableOf = (row: Live, rows: readonly Live[]) => {
  if (row.pid === undefined) return 'claude agents gives no process for it'
  if (row.kind !== 'interactive') {
    return row.kind === undefined
      ? 'claude agents does not say what kind of session it is'
      : `it runs as a ${row.kind} session (process ${row.pid})`
  }
  const others = rows.filter(one => one.pid === row.pid && one.sessionId !== row.sessionId).length
  if (others > 0) return `its process ${row.pid} also holds ${counted(others, 'other chat')}, which ending it would end too`

  return undefined
}

/** A chat's name for a sentence: its title, else its product. */
export const nameOf = (chat: Pick['chat']) => (chat.title === '' ? chat.product : chat.title)

/**
 * The chat a `/pulse --switch` names: by its number in the all-chats view,
 * by its id, or by the start of its id (4 characters at least) where that is
 * no other chat's too. A number no row has is tried as the start of an id.
 */
export const pickBy = (picks: readonly Pick[], said: string): Pick | undefined => {
  const text = said.trim()
  // A number is a place; one no place has may still be the start of an id.
  const placed = /^\d+$/.test(text) ? picks.find(one => one.place === Number(text)) : undefined
  if (placed !== undefined) return placed
  const exact = picks.find(one => one.chat.sessionId === text)
  if (exact !== undefined || text.length < 4) return exact
  const starts = picks.filter(one => one.chat.sessionId.startsWith(text))

  return starts.length === 1 ? starts[0] : undefined
}

/** The terminal that can open a tab for a chat: cmux, by its CLI and this chat's workspace. */
export type Terminal = { kind: 'cmux'; cli: string; workspace: string }

/**
 * The terminal this chat runs in, where pulse can open a tab in it; none
 * elsewhere. Only cmux, as measured on cmux 0.65.2: its `new-surface` takes
 * the folder and the first command as arguments of their own. iTerm and
 * Apple Terminal take a tab only through osascript, which a session cannot
 * be measured to run unprompted, so they get the command to copy.
 */
export const terminalOf = ({ workspace, cli }: { workspace?: string | undefined; cli?: string | undefined }): Terminal | undefined => {
  if (workspace === undefined || !UUID.test(workspace)) return undefined

  return { kind: 'cmux', cli: cli !== undefined && cli.startsWith('/') && !UNQUOTABLE.test(cli) ? cli : 'cmux', workspace }
}

/**
 * The command that opens a chat in a new tab of `terminal`, resumed in its
 * own folder: the folder and the id each its own argument, never put in a
 * script's text. None for an id that is not UUID-shaped, or a folder that is
 * not absolute or holds a backslash, a quote or a control character.
 */
export const tabOf = (terminal: Terminal | undefined, cwd: string | undefined, sessionId: string) => {
  if (terminal === undefined || resumeOf(cwd, sessionId) === undefined || /['"]/.test(cwd ?? '')) return undefined

  return [
    terminal.cli,
    'new-surface',
    '--workspace',
    terminal.workspace,
    '--working-directory',
    cwd as string,
    '--command',
    `claude --resume ${sessionId}`,
    '--focus',
    'true',
  ]
}
