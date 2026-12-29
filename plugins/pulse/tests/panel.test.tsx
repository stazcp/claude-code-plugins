import { expect, test } from 'claude-code/testing'

import { chatOf, chatsOf, paneOf, sortChats } from '../hooks/lines'
import { BOARD, CLOSED, CWD, FILE, NOON, REPO, SESSION, START, TURN, host } from './host'
import { PANE, command, paneOn } from './draw'

// The pane as a command panel: the board's summary, the agents out and what
// each last called, the worktrees the chat and its agents work in, and every
// chat in a view of its own. Invented names only: this repository is public.

const MINUTE = 60_000
const AGENT_TREE = '/work/lumen-parser'
const AGENT_STATUS = '# branch.oid def\n# branch.head agent/parser\n1 .M N... p.ts\n'
// Three agents out (one of them in a worktree of its own), one done.
const AGENTS = [
  {
    id: 'a1',
    status: 'running',
    type: 'orc:tier-max',
    label: 'Review the parser',
    description: 'review',
    startTime: NOON - 4 * MINUTE,
    cwd: AGENT_TREE,
  },
  { id: 'a2', status: 'waiting', type: 'Explore', label: '', description: 'Find the locale code', startTime: NOON - 30_000, cwd: CWD },
  { id: 'a3', status: 'pending', type: 'general-purpose', label: '', description: 'Write tests', startTime: NOON, cwd: CWD },
  { id: 'a4', status: 'completed', type: 'Explore', label: 'Done', description: 'old', startTime: NOON - 9 * MINUTE, cwd: CWD },
]
const TOOLS = {
  a1: [
    { tool: 'Read', input: { file_path: '/work/lumen-parser/src/parse.ts' } },
    { tool: 'Bash', input: { command: 'git diff --stat HEAD~1 -- src' } },
  ],
  a2: [{ tool: 'Grep', input: { pattern: 'locale' } }],
}
const WORLD = { ...REPO, agents: AGENTS, tools: TOOLS, trees: { [AGENT_TREE]: { top: AGENT_TREE, status: AGENT_STATUS } } }
const SUMMARY = 'Reworking search: the parser is in review and the locale fix waits on you. Filters are next.'

/** The lines from a rule's label to the next rule or the end. */
const section = (lines: readonly string[], label: string) => {
  const from = lines.findIndex(line => line.startsWith(`─ ${label}`))
  if (from === -1) return []
  const rest = lines.slice(from + 1)
  const to = rest.findIndex(line => line.startsWith('─ '))

  return to === -1 ? rest : rest.slice(0, to)
}

/** How many `git status` the mod ran, wherever. */
const statuses = (asked: (program: string) => number, before: number) => asked('git') - before

test('the board summary shows in at most two lines under the strip', CLOSED, async ($, on) => {
  const long = `${SUMMARY} ${'And then a good deal more that does not fit. '.repeat(4)}`
  const { world } = host($, on, { ...REPO, agents: [], board: JSON.stringify({ ...BOARD, summary: SUMMARY }) })
  await $.session.start(START)
  await command($)
  const { lines } = await paneOn($, { bodyColumns: 60 })
  expect(lines.slice(1, 4)).toEqual([
    'feat/search │ 2 changed │ 2 ahead │ #12 ✔2/4 │ board 2m old',
    'Reworking search: the parser is in review and the locale fix',
    'waits on you. Filters are next.',
  ])

  world.board = JSON.stringify({ ...BOARD, summary: long })
  await $.turn.complete(TURN)
  const cut = (await paneOn($, { bodyColumns: 60 })).lines.slice(2, 5)
  expect(cut[1]).toMatch(/…$/)
  expect(cut[2]).toMatch(/^─ /)
  for (const line of cut) expect([...line].length).toBeLessThanOrEqual(60)

  // None: no line for it. Minimized, or above the prompt: none either.
  world.board = JSON.stringify(BOARD)
  await $.turn.complete(TURN)
  expect((await paneOn($)).lines[2]).toMatch(/^─ Queue/)
  world.board = JSON.stringify({ ...BOARD, summary: SUMMARY })
  await $.turn.complete(TURN)
  expect((await paneOn($, { placement: 'inline' })).lines.join('\n')).not.toContain('Reworking')
})

test('the agents out each show their type, what they do, their time out and their latest tool', CLOSED, async ($, on) => {
  host($, on, WORLD)
  await $.session.start(START)
  await command($)
  const { lines } = await paneOn($, { bodyColumns: 100 })
  // The rule counts them all by how they stand, the one done too; that one has no row.
  expect(lines.find(line => line.startsWith('─ Agents'))).toMatch(/─ ▶2 ◆1 ✔1 ─$/)
  expect(section(lines, 'Agents')).toEqual([
    '▶ tier-max         4m   Review the parser     Bash git diff --stat',
    '◆ Explore          30s  Find the locale code',
    '· general-purpose  0s   Write tests',
  ])
  // The section counts them: the strip does not again.
  expect(lines[1]).toBe('feat/search │ 2 changed │ 2 ahead │ #12 ✔2/4 │ board 2m old')
})

test('an agent leaves the list once it is done, and with none out the section goes', CLOSED, async ($, on) => {
  const { clock, world } = host($, on, WORLD)
  await $.session.start(START)
  await command($)
  world.agents = AGENTS.map(agent => (agent.id === 'a1' ? { ...agent, status: 'completed' } : agent))
  await clock.advance(3_000)
  const { lines } = await paneOn($, { bodyColumns: 100 })
  expect(section(lines, 'Agents').map(line => line.slice(0, 9))).toEqual(['◆ Explore', '· general'])
  // Its time out moves on with each look.
  expect(section(lines, 'Agents')[0]).toContain('33s')

  world.agents = []
  await clock.advance(3_000)
  expect((await paneOn($)).lines.some(line => line.startsWith('─ Agents'))).toBe(false)
})

test("a running agent's latest tool is read at most every few seconds, and only while the whole board is up", CLOSED, async ($, on) => {
  const { clock, looked } = host($, on, WORLD)
  await $.session.start(START)
  // Not while the pane is hidden.
  await clock.advance(10_000)
  expect(looked()).toEqual([])

  // Open: only the running agent, at once, then not before five seconds.
  await command($)
  expect(looked()).toEqual(['a1'])
  await clock.advance(3_000)
  expect(looked()).toEqual(['a1'])
  await clock.advance(3_000)
  expect(looked()).toEqual(['a1', 'a1'])

  // Minimized, hidden, or showing every chat: none.
  await command($)
  await clock.advance(12_000)
  expect(looked()).toEqual(['a1', 'a1'])
  await command($)
  await clock.advance(12_000)
  expect(looked()).toEqual(['a1', 'a1'])
  await command($)
  const seen = looked().length
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'all' })
  await ui.unmount()
  await clock.advance(12_000)
  expect(looked()).toHaveLength(seen)
})

test('the worktrees are the chat’s own and its agents’, one each, read at turn end and when the agents change', CLOSED, async ($, on) => {
  const { asked, clock, world } = host($, on, WORLD)
  await $.session.start(START)
  const before = asked('git')
  await command($)
  const { lines } = await paneOn($, { bodyColumns: 60 })
  expect(section(lines, 'Worktrees')).toEqual([
    'lumen-wt      feat/search   2 changed',
    'lumen-parser  agent/parser  1 changed',
  ])
  // The record takes them on pulse's next look, which writes it (and so asks git) once.
  await clock.advance(5_000)
  const opened = statuses(asked, before)

  // Not on every look.
  await clock.advance(9_000)
  expect(statuses(asked, before)).toBe(opened)

  // A turn end reads them again; git's own word is taken.
  world.trees = { [AGENT_TREE]: { top: AGENT_TREE, status: '# branch.oid def\n# branch.head agent/parser\n' } }
  await $.turn.complete(TURN)
  expect(section((await paneOn($, { bodyColumns: 60 })).lines, 'Worktrees')[1]).toBe('lumen-parser  agent/parser  clean')
  const ended = statuses(asked, before)
  expect(ended).toBeGreaterThan(opened)

  // The agents changed: read again, and the agent's worktree goes with it,
  // leaving the chat's own alone, which the strip already says.
  world.agents = AGENTS.filter(agent => agent.id !== 'a1')
  await clock.advance(3_000)
  expect(statuses(asked, before)).toBeGreaterThan(ended)
  expect((await paneOn($)).lines.some(line => line.startsWith('─ Worktrees'))).toBe(false)
})

test('sections with nothing to show are left out, and every line fits at 40 columns', CLOSED, async ($, on) => {
  const { world } = host($, on, { ...REPO, agents: [], status: undefined, board: undefined, loose: JSON.stringify(BOARD) })
  await $.session.start(START)
  await command($)
  const { lines } = await paneOn($, { bodyColumns: 40 })
  expect(lines.some(line => /^─ (Agents|Worktrees)/.test(line))).toBe(false)

  world.status = REPO.status
  world.board = JSON.stringify({ ...BOARD, summary: SUMMARY })
  world.loose = undefined
  world.agents = AGENTS
  world.tools = TOOLS
  world.trees = WORLD.trees
  await $.turn.complete(TURN)
  const narrow = await paneOn($, { bodyColumns: 40 })
  expect(narrow.lines.some(line => line.startsWith('─ Agents '))).toBe(true)
  expect(narrow.lines.some(line => line.startsWith('─ Worktrees'))).toBe(true)
  // The band keeps both its controls, short.
  expect(narrow.control).toBe('−')
  expect(narrow.all).toBe('all')
  for (const line of narrow.lines) expect([...line].length).toBeLessThanOrEqual(40)
})

test('at 40 columns the pane lays every table out within them, before any line is cut at the edge', () => {
  const held = {
    v: 1,
    sessionId: SESSION,
    product: 'lumen',
    cwd: CWD,
    transcriptPath: '',
    updatedAt: '2026-01-01T12:00:00Z',
    auto: { turn: 'idle', agentsOut: 2, lastTurnAt: '2026-01-01T12:00:00Z' },
    board: { ...BOARD, summary: SUMMARY },
  } as const
  const agents = [
    { id: 'a1', status: 'running', type: 'orc:tier-max-wide', what: 'Review the parser and its locale tables', startTime: NOON - 4 * MINUTE, cwd: AGENT_TREE, tool: 'Bash git status --porcelain' },
    { id: 'a2', status: 'waiting', type: 'Explore', what: 'Find the locale code', startTime: NOON - 30_000, cwd: CWD },
  ]
  const worktrees = [
    { top: '/work/lumen-with-a-long-folder-name', branch: 'feat/search-with-a-long-branch', dirty: 12 },
    { top: AGENT_TREE, branch: 'agent/parser', dirty: 0 },
  ]
  const lines = paneOf(held as never, { width: 40, isCompact: false, isShort: false, agents, seenAt: NOON, worktrees })
  const laid = lines.filter(line => line.isHead !== true && line.isWrapped !== true && line.callout === undefined)
  expect(laid.some(line => line.spans.some(span => span.text.includes('parser')))).toBe(true)
  for (const line of laid) expect([...line.spans.map(span => span.text).join('')].length).toBeLessThanOrEqual(40)
})

test('minimized, the pane counts the agents out and lists none', CLOSED, async ($, on) => {
  host($, on, WORLD)
  await $.session.start(START)
  await command($)
  await command($)
  const { lines, all } = await paneOn($)
  expect(lines[0]).toMatch(/^◆ lumen {2}Search rework {2}.* {2}3 agents/)
  expect(lines.some(line => line.startsWith('─'))).toBe(false)
  // No all-chats control there.
  expect(all).toBeUndefined()
})

/** A record of another chat, as its own cockpit wrote it. */
const recordOf = (sessionId: string, at: string, more: Record<string, unknown> = {}) =>
  JSON.stringify({
    v: 1,
    sessionId,
    product: 'shop',
    cwd: '/work/shop',
    transcriptPath: '',
    updatedAt: at,
    auto: { turn: 'idle', agentsOut: 0, lastTurnAt: at },
    ...more,
  })
const fileOf = (sessionId: string) => FILE.replace(SESSION, sessionId)

test('`a` shows every chat of the last week, the live ones sorted as recon sorts them, the ended after, and again goes back', CLOSED, async ($, on) => {
  const { writes } = host($, on, { ...WORLD, agents: [] })
  const ago = (ms: number) => new Date(NOON - ms).toISOString()
  writes.set(fileOf('s-idle'), recordOf('s-idle', ago(2 * 60 * MINUTE), { name: 'CSV export', usage: { contextPercent: 12 } }))
  writes.set(
    fileOf('s-asks'),
    recordOf('s-asks', ago(5 * 24 * 60 * MINUTE), {
      board: { title: 'Billing', units: [], steps: [{ sym: '✔', name: 'a', fact: 'b' }], needsYou: { question: 'Ship it?', answers: [] } },
    }),
  )
  writes.set(
    fileOf('s-busy'),
    recordOf('s-busy', ago(MINUTE), { auto: { turn: 'working', agentsOut: 2, lastTurnAt: ago(MINUTE) } }),
  )
  writes.set(fileOf('s-ended'), recordOf('s-ended', ago(MINUTE), { auto: { turn: 'idle', agentsOut: 0, lastTurnAt: ago(MINUTE), endedAt: ago(MINUTE) } }))
  writes.set(fileOf('s-old'), recordOf('s-old', ago(8 * 24 * 60 * MINUTE)))
  writes.set(fileOf('s-junk'), '{"v": 1, "sessi')
  await $.session.start(START)
  await command($)

  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 100 }, surface: 'terminal' })
  expect((await ui.find({ type: 'Button', key: 'all' }))?.props.label).toBe('all chats')
  await ui.press({ key: 'all' })
  expect((await ui.find({ type: 'Button', key: 'all' }))?.props.label).toBe('this chat')
  await ui.unmount()

  const { lines, links } = await paneOn($, { bodyColumns: 100 })
  expect(lines.slice(1)).toEqual([
    `─ Chats (4) ${'─'.repeat(100 - 12)}`,
    // Needs you first, however old; then by last activity. This chat is
    // here; where the others run is not known while `claude agents` cannot say.
    '[1: here]   idle  ◆ lumen  Search rework  ✔1  needs you: Fix locale here or later?',
    '[2: ?]            ◆ shop  Billing  ✔1  needs you: Ship it?',
    '[3: ?]            ▶ shop  ▶2',
    '[4: ?]            · shop  CSV export  idle 2h  ctx 12%',
    // An ended chat is one to switch back to: under its own rule, the latest first.
    `─ Ended (1) ${'─'.repeat(100 - 12)}`,
    '[5: ended]        · shop  1m ago',
    '[+: new chat]',
  ])
  expect(links).toEqual([
    ['Search rework', `http://127.0.0.1:4747/#/s/${SESSION}`],
    ['Billing', 'http://127.0.0.1:4747/#/s/s-asks'],
    ['shop', 'http://127.0.0.1:4747/#/s/s-busy'],
    ['CSV export', 'http://127.0.0.1:4747/#/s/s-idle'],
    ['shop', 'http://127.0.0.1:4747/#/s/s-ended'],
  ])

  // Read-only: no answer buttons for any chat, this one's included.
  const drawn = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await drawn.find({ type: 'Button', key: 'answer-1' })).toBeUndefined()
  await drawn.press({ key: 'all' })
  await drawn.unmount()
  expect((await paneOn($)).lines.some(line => line.startsWith('─ Queue'))).toBe(true)
})

test('chats sort needs-you first, then by last activity, then by id', () => {
  const chat = (sessionId: string, lastAt: number, question?: string) => ({
    sessionId,
    product: 'p',
    title: '',
    turn: 'idle' as const,
    syms: [],
    agentsOut: 0,
    lastTurnAt: '',
    lastAt,
    ...(question === undefined ? {} : { question }),
  })
  const sorted = sortChats([chat('b', 5), chat('a', 5), chat('c', 9), chat('d', 1, 'Go?'), chat('e', 2, 'Stop?')])
  expect(sorted.map(one => one.sessionId)).toEqual(['e', 'd', 'c', 'a', 'b'])
})

test('a record that is not one is no chat, an ended one is marked so with no question, and its last activity is its latest time', () => {
  expect(chatOf({ v: 2, sessionId: 's', product: 'p', auto: {} })).toBeUndefined()
  const asks = { title: 'Billing', units: [], steps: [], needsYou: { question: 'Ship it?', answers: [] } }
  const ended = chatOf({ v: 1, sessionId: 's', product: 'p', auto: { endedAt: 'x' }, board: asks })
  expect(ended?.isEnded).toBe(true)
  expect(ended?.question).toBeUndefined()
  const one = chatOf(
    JSON.parse(
      recordOf('s', '2026-01-01T10:00:00Z', {
        auto: { turn: 'working', agentsOut: 0, lastTurnAt: '2026-01-01T09:00:00Z', turnStartedAt: '2026-01-01T11:00:00Z' },
      }),
    ),
  )
  expect(one?.lastAt).toBe(Date.parse('2026-01-01T11:00:00Z'))
  // A title that only says the product again is none.
  expect(chatOf(JSON.parse(recordOf('s', '2026-01-01T10:00:00Z', { name: 'Shop' })))?.title).toBe('')
})

/** A chat as the switcher numbers it: this one, here, first. */
const here = (chat: Parameters<typeof sortChats>[0][number]) => ({ place: 1, chat, where: 'here' as const, isSameProject: true })

test('at 40 columns a chat row is cut at the edge, its button, state and symbol kept', () => {
  const [row] = chatsOf(
    [
      here({
        sessionId: 's',
        product: 'lumen',
        title: 'Search rework with a long name',
        turn: 'idle',
        syms: ['✔'],
        question: 'Fix the locale here or later?',
        agentsOut: 0,
        lastTurnAt: '',
        lastAt: 0,
      }),
    ],
    { width: 40, now: NOON },
  )
  const text = (row?.spans ?? []).map(span => span.text).join('')
  expect(row?.pick).toEqual({ key: 'chat-s', label: 'here', hotkey: '1' })
  expect(text.startsWith(' idle  ◆ lumen')).toBe(true)
  // The button takes `1: here` and a gap: the rest is the row's.
  expect([...text].length).toBe(40 - 8)
  expect(text.endsWith('…')).toBe(true)
})

test('narrow, a chat row cuts its context fill first and keeps its question', () => {
  const [row] = chatsOf(
    [
      here({
        sessionId: 's',
        product: 'lumen',
        title: 'Search rework',
        turn: 'idle',
        syms: ['✔'],
        question: 'Fix locale here or later?',
        contextPercent: 42,
        agentsOut: 0,
        lastTurnAt: '',
        lastAt: 0,
      }),
    ],
    { width: 73, now: NOON },
  )
  const text = (row?.spans ?? []).map(span => span.text).join('')
  expect(text).toBe(' idle  ◆ lumen  Search rework  ✔1  needs you: Fix locale here or…')
})

test('the all-chats view reads a record again only when its file has changed, and skips one too big to be one', CLOSED, async ($, on) => {
  const { writes, world, clock, reads } = host($, on, { ...WORLD, agents: [] })
  const ago = (ms: number) => new Date(NOON - ms).toISOString()
  const idle = fileOf('s-idle')
  const huge = fileOf('s-huge')
  writes.set(idle, recordOf('s-idle', ago(MINUTE), { name: 'CSV export' }))
  writes.set(huge, recordOf('s-huge', ago(MINUTE), { name: 'Huge', pad: 'x'.repeat(2_000_000) }))
  world.mtimes = { [idle]: NOON - MINUTE, [huge]: NOON - MINUTE }
  await $.session.start(START)
  await command($)
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 100 }, surface: 'terminal' })
  await ui.press({ key: 'all' })
  await ui.unmount()

  const readsOf = (path: string) => reads().filter(read => read === path).length
  expect(readsOf(huge)).toBe(0)
  expect((await paneOn($, { bodyColumns: 100 })).lines.some(line => line.includes('Huge'))).toBe(false)
  const first = readsOf(idle)
  expect(first).toBe(1)
  await clock.advance(3_000)
  await clock.advance(3_000)
  expect(readsOf(idle)).toBe(first)
  writes.set(idle, recordOf('s-idle', ago(0), { name: 'CSV export v2' }))
  world.mtimes = { ...world.mtimes, [idle]: NOON }
  await clock.advance(3_000)
  expect(readsOf(idle)).toBe(first + 1)
  expect((await paneOn($, { bodyColumns: 100 })).lines.some(line => line.includes('CSV export v2'))).toBe(true)
})

test("another chat's record cannot draw a fractional or endless agent count, or reorder its row with bidi controls", () => {
  const at = '2026-01-01T10:00:00Z'
  expect(chatOf(JSON.parse(recordOf('s', at, { auto: { turn: 'idle', agentsOut: 1.5, lastTurnAt: at } })))?.agentsOut).toBe(0)
  expect(chatOf({ ...JSON.parse(recordOf('s', at)), auto: { turn: 'idle', agentsOut: Infinity, lastTurnAt: at } })?.agentsOut).toBe(0)
  expect(chatOf(JSON.parse(recordOf('s', at, { name: 'Bill\u202eing\u2066 x\u2069' })))?.title).toBe('Bill ing x')
})

test('the all-chats view keeps its way back when the pane narrows, and hiding the pane leaves it', CLOSED, async ($, on) => {
  host($, on, { ...WORLD, agents: [] })
  await $.session.start(START)
  await command($)
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 100 }, surface: 'terminal' })
  await ui.press({ key: 'all' })
  await ui.unmount()

  expect((await paneOn($, { bodyColumns: 30 })).all).toBe('back')
  // Minimized, then hidden, then shown again: the board, not every chat.
  await command($)
  await command($)
  await command($)
  expect((await paneOn($, { bodyColumns: 100 })).all).toBe('all chats')
})
