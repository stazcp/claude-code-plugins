import type { On } from 'claude-code'
import { mock } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

// What every test of this mod starts from: an invented repository and the
// stand-in for the engine and the machine. Invented names only: this
// repository is public.
export const HOME = '/home/tester'
export const CWD = '/work/lumen-wt'
export const GIT_DIR = '/work/lumen/.git/worktrees/lumen-wt'
export const SESSION = 's-0001'
export const FILE = `${HOME}/.claude/pulse/sessions/${SESSION}.json`
/** This chat's events, one JSON object a line, beside its record. */
export const EVENTS = `${HOME}/.claude/pulse/sessions/${SESSION}.events.jsonl`
/** Where pulse keeps this chat's board outside a git repository. */
export const LOOSE = `${HOME}/.claude/pulse/boards/${SESSION}.json`
/** The sandbox's `$TMPDIR`, where pulse 0.6.0 keeps a chat's board; not this mod's own. */
export const TMP_DIR = '/private/var/folders/xy/abc123/T'
/** Where pulse 0.6.0 keeps a chat's board, and says it did. */
export const tmpOf = (sessionId = SESSION) => `${TMP_DIR}/pulse/${sessionId}.json`
export const TRANSCRIPT = `${HOME}/.claude/projects/-work-lumen-wt/${SESSION}.jsonl`
export const NOON = Date.parse('2026-01-01T12:00:00Z')
export const START = { cwd: CWD, surface: 'terminal', isInteractive: true } as const
export const TURN = {
  answer: 'done',
  durationMs: 1,
  isAborted: false,
  turnId: 't1',
  reason: 'answer',
} as const
export const BOARD = {
  title: 'Search rework',
  units: [
    {
      sym: '◆',
      ref: '#12',
      url: 'https://github.com/acme/lumen/pull/12',
      name: 'Search',
      state: 'needs you',
    },
    { sym: '·', name: 'Filters', state: 'queued' },
  ],
  steps: [{ name: 'tests', sym: '✔', fact: '40 passing' }],
  needsYou: { question: 'Fix locale here or later?', answers: ['here', 'later'] },
  writtenAt: '2026-01-01T11:58:00Z',
  // The chat that wrote it: a record carries its own chat's board and no other's.
  sessionId: SESSION,
}
export const PR = {
  number: 12,
  url: 'https://github.com/acme/lumen/pull/12',
  state: 'OPEN',
  statusCheckRollup: [
    { conclusion: 'SUCCESS' },
    { state: 'SUCCESS' },
    { conclusion: 'FAILURE' },
    { conclusion: 'SKIPPED' },
    { conclusion: '', status: 'IN_PROGRESS' },
  ],
}
/** What the test's `session.load` hook answers: the load taken, as a veto, the kit having no swap. */
export const LOADED = 'taken by the test'
/** cmux's CLI as its own environment names it, and the workspace this chat runs in. */
export const CMUX_CLI = '/apps/cmux.app/bin/cmux'
export const CMUX_WORKSPACE = '5e0b1a2c-0000-4000-8000-00000000c001'
/** The environment of a chat that runs inside cmux. */
export const IN_CMUX = { CMUX_WORKSPACE_ID: CMUX_WORKSPACE, CMUX_BUNDLED_CLI_PATH: CMUX_CLI }
export const STATUS = '# branch.oid abc\n# branch.head feat/search\n# branch.ab +2 -0\n1 .M N... a.ts\n? b.ts\n'

/** One path as `ls -ldn` shows it; a link shows its own line, ending where it leads. */
export type Listed = { mode?: string; uid?: number; isLink?: boolean }

export type World = {
  env?: Record<string, string>
  /** What this chat's own `<git dir>/pulse/<id>.json` holds; absent for no file. */
  board?: string
  /** What `<git dir>/pulse.json`, the file a pulse before 0.5.0 shared per worktree, holds. */
  shared?: string
  /**
   * True to have each start and turn end that finds a board not yet written
   * this way run the main conversation's own pulse call first, which writes
   * it, as most tests of drawing and answering want. False, and only a pulse
   * call the test makes (`world.next` and a tool call) writes one.
   */
  byMain?: boolean
  /** What the next tool call carrying pulse's heredoc writes to this chat's board file. */
  next?: string
  /** The `/rename` lines the transcript holds, oldest first. */
  names?: string[]
  /** How long a tool call takes, on the test's clock. */
  callMs?: number
  /** How long a pulse call runs on once it has written the board (its `mv`, `echo`, `grep`). */
  tailMs?: number
  /**
   * What the next subagent call that is not a pulse call writes over this
   * chat's board file, `sneakMs` into it: a subagent's own Bash or Write
   * aimed there.
   */
  sneak?: string
  sneakMs?: number
  /** True for a pulse before 0.5.0, whose call writes the file the worktree's chats share. */
  shareOld?: boolean
  /** What `~/.claude/pulse/boards/<this chat's id>.json` holds; absent for no file. */
  loose?: string
  /**
   * True for pulse 0.6.0, whose call writes `$TMPDIR/pulse/<this chat's
   * id>.json` and prints where; `tmp` is what that file holds.
   */
  isTmp?: boolean
  tmp?: string
  /** Where pulse 0.6.0's call says it wrote, when not `tmpOf`: under the cache folder, say. */
  tmpAt?: string
  /** The folder the board's `pulse` folder is in, as `ls -ldn` shows it; the person's alone by default. */
  tmpBase?: Listed
  /** The board's `pulse` folder as `ls -ldn` shows it; the person's alone by default. */
  tmpDir?: Listed
  /** The board file as `ls -ldn` shows it; a plain file of the person's own by default. */
  tmpFile?: Listed
  /** What `id -u` answers: the person's user id. */
  uid?: number
  /** What a pulse 0.6.0 call prints in place of its own `pulse-board:` line. */
  printed?: string
  /** What the engine's `$.session.usage()` answers; absent for an engine with no such call. */
  usage?: {
    startedAt?: number
    context?: { tokens?: number; window: number; percent?: number }
    cost?: { usd: number }
  }
  /** What `git status` prints; absent for a folder outside git. */
  status?: string
  /** What `gh pr view` prints; absent for a branch with no PR. */
  pr?: string
  /** True while `gh` cannot reach GitHub. */
  isOffline?: boolean
  /** How long `gh` takes to answer, on the test's clock. */
  ghMs?: number
  /** True for a git from before 2.31, which has no `--path-format`. */
  isOldGit?: boolean
  isHosted?: boolean
  /** True for a disk that refuses the record. */
  isReadOnly?: boolean
  /** The record an earlier run of this chat left on disk. */
  record?: string
  /** The chat's id, when it is not the first one: after a /clear, say. */
  sessionId?: string
  /**
   * Each agent the session has: its status alone, or as `$.agent.list()`
   * gives it; absent for two out, two not.
   */
  agents?: (string | Record<string, unknown>)[]
  /** The tool calls each agent has made, by its id, oldest first: what `$.session.messages` reads. */
  tools?: Record<string, { tool: string; input: Record<string, unknown> }[]>
  /** Folders other than the session's own, each in a worktree: its top level and what `git status` prints there. */
  trees?: Record<string, { top: string; status: string }>
  /** Why no surface draws a pane that is opened; absent where one does. */
  unplaced?: string
  /** True while another plugin's pane is the one shown, this mod's a tab behind it. */
  isBehind?: boolean
  /** True while the session takes no prompt from a plugin. */
  isDeaf?: boolean
  /** How many more prompts the engine refuses outright before it takes one. */
  refusals?: number
  /** True while another command holds `/pulse-live`, so a registration naming it is refused. */
  isOldHeld?: boolean
  /** What the engine says the session is doing, where it says. */
  doing?: 'busy' | 'waiting' | 'idle'
  /** The engine's version, as `$.session.version()` says it; 2.1.341 when absent. */
  engine?: string
  /** The agent the session runs as (`--agent`); absent for none. */
  agent?: string
  /** Each file's last-written time, by path, as a listing tells it; absent ones are untold (0). */
  mtimes?: Record<string, number>
  /** What the next Workflow call answers as its result. */
  workflow?: Record<string, unknown>
  /** What the next Bash call that is not a pulse call prints: `gh pr create`'s URL, say. */
  stdout?: string
  /** How long a write of an events file takes, on the test's clock. */
  eventsMs?: number
  /** True to have the next write of the events (the file or its temp file) cut off halfway, and refused. */
  isCut?: boolean
  /** True for an engine with no `$.fs.rename`. */
  isRenameless?: boolean
  /** How long the engine takes to list the agents, on the test's clock. */
  listMs?: number
  /** How long reading the chat's name from its transcript takes, on the test's clock. */
  grepMs?: number
  /** How long each next `git status` in an agent's worktree takes, in turn: what it says is what the tree held as it was asked. */
  treeMs?: number[]
  /** What `claude agents --json` lists: the chats open in a process; absent where it cannot run. */
  live?: { sessionId: string; pid?: number; status: string; kind?: string; cwd?: string }[]
  /** This process's pid, as a shell it starts says its parent is; 100 when absent. */
  pid?: number
  /** True to have `kill <pid>` refused, as a sandbox would. */
  isKillRefused?: boolean
  /** True for a process that takes no notice of `kill`: it stays listed and alive. */
  isStubborn?: boolean
  /** Why the engine refuses the next `$.session.load`, where it does. */
  loadRefused?: string
  /** Why the prompt box takes no fill, where it takes none: `dialog`, say. */
  fillRefused?: 'no_composer' | 'dialog' | 'unanswered'
  /** What the cmux CLI says on refusing a new tab, where it refuses one. */
  tabRefused?: string
  /** What `cmux ping` says where cmux can't be reached. */
  cmuxDown?: string
  /** True for a cmux CLI that never answers: the engine's call rejects at its timeout. */
  tabHangs?: boolean
  /** Why the engine's copy took nothing, where it takes nothing: `no-clipboard`, say. */
  copyRefused?: 'no-surface' | 'no-clipboard' | 'unanswered' | 'refused'
  /** True for a machine with no `pbcopy`, as off macOS. */
  isPbcopyMissing?: boolean
}

/**
 * Stands in for the engine and the machine: git, gh, the disk, the clock, the
 * env. The world is read at each call, so a test changes it as it goes.
 */
export const host = (test$: Parameters<TestBody>[0], on: On, given: World = {}) => {
  // A copy, so what one test changes is not what the next one starts from.
  const world = { ...given }
  const writes = new Map<string, string>()
  if (world.record !== undefined) writes.set(FILE, world.record)
  const asked: string[][] = []
  const clock = mock.clock(on, { now: NOON })
  mock.env(on, { HOME, ...world.env })
  // The engine's own list of this mod's panes, which a person's close empties too.
  const panes = new Set<string>()
  on('session.start', async (_, e) => (await byMain(), { cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('session.state', (_, e) => ({ status: e.status }) as never)
  on('session.measure', (_, e) => ({ changed: e.changed }))
  // A compaction, as the engine reports one it made.
  on('session.compact', () => ({
    messages: [{ role: 'user', text: 'summary', toolUses: [] }] as never,
    tokensBefore: 150_000,
    tokensAfter: 20_000,
  }))
  // Every prompt a plugin submitted, as the session would take it.
  const prompts: { text: string; origin: unknown }[] = []
  let promptedAt = -1
  on('prompt.submit', (_, e) => {
    promptedAt = clock.now()
    if ((world.refusals ?? 0) > 0) {
      world.refusals = (world.refusals ?? 0) - 1
      throw new Error('refused')
    }
    if (world.isDeaf === true) return { drop: 'not now' }
    prompts.push({ text: e.text, origin: e.origin })

    return { text: e.text }
  })
  on('skill.prompt', (_, e) => ({ text: e.text }))
  // Every command the mod registered, as it asked for it.
  const commands: { name: string; aliases?: readonly string[] }[] = []
  on('command.register', (_, e) => {
    commands.push({ name: e.name, ...(e.aliases === undefined ? {} : { aliases: e.aliases }) })
    if (world.isOldHeld === true && e.aliases?.includes('pulse-live') === true) {
      throw new Error('pulse-live is held by another command')
    }

    return { value: { command: e.name } }
  })
  on('ui.open', (_, e) => {
    // A pane newly opened comes to the front; one already open stays put.
    if (!panes.has(e.id)) world.isBehind = false
    panes.add(e.id)

    return {
      value:
        world.unplaced === undefined
          ? { isPlaced: true }
          : { isPlaced: false, reason: world.unplaced },
    }
  })
  on('ui.close', (_, e) => {
    panes.delete(e.id)

    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: [...panes].map(id => ({
      id,
      title: id,
      isShown: world.unplaced === undefined && world.isBehind !== true,
      isFocused: false,
      isPlaced: world.unplaced === undefined,
    })),
  }))
  on('turn.complete', async (_, e) => (e.agentId === undefined && (await byMain()), { text: e.answer }))
  on('session.id', () => ({ value: world.sessionId ?? SESSION }))
  on('session.cwd', () => ({ value: CWD }))
  on('session.info', () => ({
    value: {
      transcriptPath: TRANSCRIPT,
      isHosted: world.isHosted ?? false,
      // Only a newer engine says whether the session is busy.
      ...(world.doing === undefined ? {} : { state: { status: world.doing } }),
      ...(world.agent === undefined ? {} : { agentType: world.agent }),
    } as never,
  }))
  on('session.version', () => ({ value: { version: world.engine ?? '2.1.341', base: world.engine ?? '2.1.341' } }))
  on('session.usage', () => (world.usage === undefined ? { deny: 'no such call' } : { value: world.usage }) as never)
  on('agent.list', async () => ({
    ...(world.listMs === undefined ? {} : await clock.sleep(world.listMs).then(() => ({}))),
    value: (world.agents ?? ['running', 'waiting', 'idle', 'completed']).map(agent =>
      typeof agent === 'string' ? { status: agent } : agent,
    ) as never,
  }))
  // Every agent whose messages were read, in order.
  const looked: string[] = []
  on('session.messages', (_, e) => {
    const { agentId, last = 4096 } = (e ?? {}) as { agentId?: string; last?: number }
    if (agentId === undefined) return { value: [] as never }
    looked.push(agentId)
    const calls = world.tools?.[agentId]
    if (calls === undefined) return { value: { deny: `no agent ${agentId}` } as never }

    return {
      value: calls
        .map(({ tool, input }, i) => ({ role: 'assistant', text: '', toolUses: [{ tool_use_id: `u${i}`, tool, input }] }))
        .slice(-last) as never,
    }
  })
  on('session.root', () => ({ value: CWD }))
  // Every chat the mod loaded, as it asked: `{ id }`, or `{ messages: [] }`
  // for a new chat (the kit itself refuses `{}`, as 2.1.347 does). The kit has
  // no swap beneath a test, and takes only a `{ skip }` from its hook: each
  // load is taken here and answered `{ skip }`, with `loadRefused` where set.
  const loads: unknown[] = []
  on('session.load', (_, e) => {
    loads.push({ ...e })

    return { skip: world.loadRefused ?? LOADED }
  })
  // Every text the mod put in the prompt box.
  const filled: string[] = []
  on('prompt.fill', (_, e) => {
    if (world.fillRefused !== undefined) return { isFilled: false, refusal: world.fillRefused }
    filled.push(e.text)

    return { isFilled: true }
  })
  // Every toast the mod raised.
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(String((e as { text?: unknown }).text ?? e))

    return { value: undefined } as never
  })
  // Every turn the mod stopped, by its id.
  const aborted: string[] = []
  on('turn.abort', (_, e) => {
    aborted.push(e.turnId)

    return { value: undefined } as never
  })
  // Every text the mod copied, by the engine's copy or by `pbcopy`, and the surface each was asked of.
  const copied: string[] = []
  const piped: string[] = []
  const copiedOn: (string | undefined)[] = []
  on('ui.copy', (_, e) => {
    copiedOn.push(e.surface)
    if (world.copyRefused !== undefined) return { value: { isCopied: false, reason: world.copyRefused } } as never
    copied.push(e.text)

    return { value: { isCopied: true } } as never
  })
  // The settings hooks' Stop and SubagentStop, with no settings hook beneath.
  on('classic.Stop', () => ({}))
  on('classic.SubagentStop', () => ({}))
  // An agent started: a workflow's is `wa-<its place in the run>`, any other `sa-1`.
  on('agent.spawn', (_, e) => ({
    model: 'claude-test',
    agentId: e.workflow === undefined ? 'sa-1' : `wa-${e.workflow.agentIndex}`,
  }))
  // The main conversation's own pulse call, writing `text` as this chat's board.
  const says = async (text: string | undefined) => {
    // Outside git, the file under the home folder.
    if (world.isTmp === true) world.tmp = undefined
    else if (world.status === undefined) world.loose = undefined
    else if (world.shareOld === true) world.shared = undefined
    else world.board = undefined
    world.next = text
    // A board is written after the prompt it follows, never in the same instant.
    if (clock.now() <= promptedAt) await clock.advance(1)
    await test$.tool.call({ tool: 'Bash', command: pulseOf(text) } as never)
  }
  let said: string | undefined
  const byMain = async () => {
    const board = world.isTmp === true ? world.tmp : world.status === undefined ? world.loose : world.board
    if (world.byMain !== true || board === undefined || board === said) return
    said = board
    await says(said)
  }
  const read: string[] = []
  // Where this chat's board is under tmp, and its folder.
  const tmpAtOf = () => world.tmpAt ?? tmpOf(world.sessionId ?? SESSION)
  const UID = 501
  /** `ls -ldn` of one path: the board file, its folder or that folder's parent; else none. */
  const lsOf = (path: string) => {
    if (world.isTmp !== true) return undefined
    const file = tmpAtOf()
    const dir = file.slice(0, file.lastIndexOf('/'))
    const base = dir.slice(0, dir.lastIndexOf('/'))
    const [kind, given] =
      path === file ? (['-rw-------', world.tmpFile] as const)
      : path === dir ? (['drwx------', world.tmpDir] as const)
      : path === base ? (['drwx------', world.tmpBase] as const)
      : []
    if (kind === undefined || (path === file && world.tmp === undefined)) return undefined
    const { mode = kind, uid = world.uid ?? UID, isLink = false } = given ?? {}

    return isLink
      ? `lrwxr-xr-x  1 ${uid}  20  20 Jan  1 12:00 ${path} -> ${HOME}/elsewhere`
      : `${mode}  1 ${uid}  20  96 Jan  1 12:00 ${path}`
  }
  on('fs.read', (_, e) => {
    read.push(e.path)
    const sessionId = world.sessionId ?? SESSION
    const loose = LOOSE.replace(SESSION, sessionId)
    const own = `${GIT_DIR}/pulse/${sessionId}.json`
    const text =
      e.path === tmpAtOf()
        ? world.tmp
        : e.path === own
        ? world.board
        : e.path === `${GIT_DIR}/pulse.json`
          ? world.shared
          : e.path === loose
            ? world.loose
            : writes.get(e.path)

    return text === undefined ? { deny: 'ENOENT' } : { value: text }
  })
  // What this chat's board file holds from now on.
  const put = (text: string) => {
    if (world.isTmp === true) world.tmp = text
    else if (world.status === undefined) world.loose = text
    else if (world.shareOld === true) world.shared = text
    else world.board = text
  }
  // A tool call: the pulse skill's, carrying its heredoc, writes `world.next`;
  // a subagent's other call writes `world.sneak`.
  on('tool.call', async (_, e) => {
    if (e.tool === 'Workflow') return { result: world.workflow ?? {} } as never
    const command = (e as { command?: unknown }).command
    const isPulse = typeof command === 'string' && /<<-?\s*['"]?PULSE\b/.test(command)
    const [callMs, tailMs] = [world.callMs, isPulse ? world.tailMs : undefined]
    const sneak = !isPulse && e.agentId !== undefined ? world.sneak : undefined
    if (sneak !== undefined) world.sneak = undefined
    if (sneak !== undefined) {
      if (world.sneakMs !== undefined && world.sneakMs > 0) await clock.sleep(world.sneakMs)
      put(sneak)
    }
    if (callMs !== undefined && callMs > 0) await clock.sleep(callMs)
    if (isPulse && world.next !== undefined) {
      const isTmp = world.isTmp === true
      put(world.next)
      world.next = undefined
      if (tailMs !== undefined && tailMs > 0) await clock.sleep(tailMs)
      // Pulse 0.6.0 says where it wrote the board.
      if (isTmp) {
        const stdout = world.printed ?? `pulse-board: ${tmpAtOf()}\n`

        return { result: { stdout, stderr: '' } } as never
      }
    }

    const stdout = !isPulse && e.tool === 'Bash' ? world.stdout : undefined
    if (stdout !== undefined) {
      world.stdout = undefined

      return { result: { stdout, stderr: '' } } as never
    }

    return { result: {} } as never
  })
  // A folder's files as the writes made them; their times untold unless the
  // world gives them, so read afresh.
  on('fs.list', (_, e) => ({
    value: [...writes]
      .filter(([path]) => path.startsWith(`${e.path}/`) && !path.slice(e.path.length + 1).includes('/'))
      .map(([path, text]) => ({
        name: path.slice(e.path.length + 1),
        kind: 'file',
        size: text.length,
        mtimeMs: world.mtimes?.[path] ?? 0,
        isLink: false,
      })) as never,
  }))
  on('fs.write', async (_, e) => {
    if (world.isReadOnly === true) return { deny: 'EROFS' }
    if (e.path.includes('.events.jsonl') && (world.eventsMs ?? 0) > 0) await clock.sleep(world.eventsMs ?? 0)
    // A write that fails partway: what it wrote stays, as a disk that filled up leaves it.
    if (e.path.includes('.events.jsonl') && world.isCut === true) {
      world.isCut = false
      writes.set(e.path, e.text.slice(0, Math.floor(e.text.length / 2)))

      return { deny: 'ENOSPC' }
    }
    writes.set(e.path, e.text)

    return { value: undefined }
  })
  on('fs.rename', (_, e) => {
    const text = writes.get(e.from)
    if (world.isRenameless === true) return { deny: 'no such call' }
    if (text === undefined) return { deny: 'ENOENT' }
    writes.delete(e.from)
    writes.set(e.to, text)

    return { value: undefined }
  })
  on('process.run', async (_, e) => {
    asked.push([...e.argv])
    const said = (stdout: string | undefined, stderr = '') => ({
      value: {
        exitCode: stdout === undefined ? 1 : 0,
        stdout: stdout ?? '',
        stderr,
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    })
    const [program, ...args] = e.argv
    // macOS's clipboard tool: what it was given on its stdin.
    if (program === 'pbcopy' && args.length === 0) {
      if (world.isPbcopyMissing === true) throw new Error('pbcopy: not found')
      piped.push(e.init?.stdin ?? '')

      return said('')
    }
    if (program === 'id' && args.join(' ') === '-u') return said(`${world.uid ?? UID}\n`)
    // The shell's parent: this process, as the engine starts it.
    if (program === 'sh' && args.join(' ') === '-c echo $PPID') return said(`${world.pid ?? 100}\n`)
    if (program === 'claude' && args.join(' ') === 'agents --json') {
      return world.live === undefined ? said(undefined, 'claude: command not found') : said(JSON.stringify(world.live))
    }
    if (program === 'kill') {
      const isProbe = args[0] === '-0'
      const pid = Number(isProbe ? args[1] : args[0])
      const isAlive = world.live?.some(row => row.pid === pid) === true
      if (isProbe) return isAlive ? said('') : said(undefined, `kill: ${pid}: No such process`)
      if (world.isKillRefused === true) return said(undefined, `kill: ${pid}: Operation not permitted`)
      if (!isAlive) return said(undefined, `kill: ${pid}: No such process`)
      if (world.isStubborn !== true) world.live = world.live?.filter(row => row.pid !== pid)

      return said('')
    }
    // cmux's CLI, by its bundled path or by name: a new tab, as cmux 0.65.2 answers one.
    // `cmux ping`, as cmux 0.65.2 answers it, and as it fails where its socket is gone.
    if ((program === CMUX_CLI || program === 'cmux') && args.join(' ') === 'ping') {
      return world.cmuxDown === undefined ? said('PONG\n') : said(undefined, world.cmuxDown)
    }
    if ((program === CMUX_CLI || program === 'cmux') && args[0] === 'new-surface') {
      if (world.tabHangs === true) throw new Error('timed out')
      return world.tabRefused === undefined ? said('OK surface:9 pane:1 workspace:1\n') : said(undefined, world.tabRefused)
    }
    if (program === 'ls' && args[0] === '-ldn' && args[1] === '--') {
      const lines = args.slice(2).map(lsOf)
      // Like ls: every path it could list, and a failure when one is missing.
      const listed = lines.filter(line => line !== undefined)

      return lines.length > 0 && listed.length === lines.length ? said(`${listed.join('\n')}\n`) : said(undefined)
    }
    // Another worktree, where an agent works.
    const tree = Object.entries(world.trees ?? {}).find(([dir, one]) => dir === e.init?.cwd || one.top === e.init?.cwd)?.[1]
    if (program === 'git' && tree !== undefined) {
      if (args.includes('--show-toplevel')) return said(`${tree.top}\n`)

      const status = tree.status
      const ms = args.includes('status') ? world.treeMs?.shift() : undefined
      if (ms !== undefined && ms > 0) await clock.sleep(ms)

      return said(args.includes('status') ? status : undefined)
    }
    if (e.init?.cwd !== CWD) return said(undefined)
    if (program === 'grep') {
      if (world.grepMs !== undefined && world.grepMs > 0) await clock.sleep(world.grepMs)
      const lines = (world.names ?? []).map(customTitle =>
        JSON.stringify({ type: 'custom-title', customTitle, sessionId: world.sessionId ?? SESSION }),
      )

      return said(args.at(-1) === TRANSCRIPT && lines.length > 0 ? `${lines.join('\n')}\n` : undefined)
    }
    if (program === 'gh') {
      // Asked about the branch by name, never whichever is checked out by now.
      if (args.join(' ') !== 'pr view feat/search --json number,url,state,statusCheckRollup') {
        return said(undefined, 'unknown command')
      }
      if (world.ghMs !== undefined) await clock.sleep(world.ghMs)
      if (world.isOffline === true) return said(undefined, 'error connecting to api.github.com')

      return said(world.pr, world.pr === undefined ? 'no pull requests found for branch "feat/search"' : '')
    }
    if (world.status === undefined) return said(undefined)
    if (args.includes('--show-toplevel')) return said(`${CWD}\n`)
    if (args.includes('rev-parse')) {
      // An old git prints a flag it does not know back, and relative paths.
      return said(world.isOldGit === true ? '--path-format=absolute\n.git\n.git\n' : `${GIT_DIR}\n/work/lumen/.git\n`)
    }

    return said(args.includes('status') ? world.status : undefined)
  })

  return {
    world,
    clock,
    says,
    /** Every path the mod has read, in order. */
    reads: () => [...read],
    asked: (program: string) => asked.filter(argv => argv[0] === program).length,
    /** A chat's events as written, one object a line; none before the first. */
    events: (sessionId = SESSION) =>
      (writes.get(EVENTS.replace(SESSION, sessionId)) ?? '')
        .split('\n')
        .filter(line => line !== '')
        .map(line => JSON.parse(line) as Record<string, unknown>),
    /** A chat's record as last written, or undefined when nothing wrote it. */
    pulse: (sessionId = SESSION) => {
      const text = writes.get(FILE.replace(SESSION, sessionId))

      return text === undefined ? undefined : JSON.parse(text)
    },
    writes,
    panes,
    prompts,
    commands,
    /** Every agent whose messages were read, in order. */
    looked: () => [...looked],
    /** Every `$.session.load` the mod made, as it asked. */
    loads,
    /** Every text the mod put in the prompt box. */
    filled,
    /** Every turn the mod stopped, and every text it copied. */
    aborted,
    copied,
    /** Every text put on the clipboard through `pbcopy`, and the surface each engine copy was asked of. */
    piped,
    copiedOn,
    toasts,
    /** Every new tab the mod asked cmux for, as its arguments. */
    tabs: () => asked.filter(argv => argv[1] === 'new-surface').map(argv => argv.slice(1)),
    /** Every program the mod ran, in order, by its name: what came before what. */
    ran: () => asked.map(argv => argv[0]),
    /** Every `kill` the mod ran, with its arguments. */
    kills: () => asked.filter(argv => argv[0] === 'kill').map(argv => argv.slice(1).join(' ')),
  }
}

/** The pulse skill's own Bash call, carrying `text` in its heredoc as the board it writes. */
export const pulseOf = (text = '') => `cat > "$f" <<'PULSE'\n${text}\nPULSE`

export const REPO = { status: STATUS, pr: JSON.stringify(PR), board: JSON.stringify(BOARD), byMain: true }

/**
 * A test's options for a chat whose pane does not open on its own (the
 * `openPane` option off): the row, the record and `/cockpit` as they stand
 * before anyone opens the pane.
 */
export const CLOSED = { options: { openPane: false } } as const
