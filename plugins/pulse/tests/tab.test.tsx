import { expect, test } from 'claude-code/testing'

import { tabOf, terminalOf } from '../hooks/switch'
import { PANE, RUN, linesIn, paneOn } from './draw'
import type { Engine } from './draw'
import { CLOSED, CMUX_CLI, CMUX_WORKSPACE, CWD, FILE, HOME, IN_CMUX, NOON, REPO, SESSION, START, TRANSCRIPT, host } from './host'

// Another project's chat, opened in a new tab of the terminal this chat runs
// in, cmux: its `new-surface` takes the folder and the first command as
// arguments of their own. A chat still open in another process is ended
// there first, after a yes, under the switcher's own guards; one that may be
// open somewhere gets its command alone. Invented names only: this
// repository is public.

const MINUTE = 60_000
const PROJECT = TRANSCRIPT.slice(0, TRANSCRIPT.lastIndexOf('/'))
// This project's chat, ended; and two of another project, ended and open in another process.
const ENDED = '0b5a6c1e-0000-4000-8000-00000000e001'
const AWAY = '2d7c8e3a-0000-4000-8000-00000000b003'
const AWAY_OPEN = '3e8d9f4b-0000-4000-8000-00000000b004'
const AWAY_CWD = '/work/shop'
const AWAY_COMMAND = `cd '/work/shop' && claude --resume ${AWAY}`
const tabFor = (sessionId: string) => [
  'new-surface',
  '--workspace',
  CMUX_WORKSPACE,
  '--working-directory',
  AWAY_CWD,
  '--command',
  `claude --resume ${sessionId}`,
  '--focus',
  'true',
]
const ago = (ms: number) => new Date(NOON - ms).toISOString()
const fileOf = (sessionId: string) => FILE.replace(SESSION, sessionId)
const recordOf = (sessionId: string, more: Record<string, unknown> = {}) =>
  JSON.stringify({
    v: 1,
    sessionId,
    product: 'lumen',
    cwd: CWD,
    transcriptPath: `${PROJECT}/${sessionId}.jsonl`,
    updatedAt: ago(MINUTE),
    auto: { turn: 'idle', agentsOut: 0, lastTurnAt: ago(MINUTE) },
    ...more,
  })
const ended = (ms: number) => ({ turn: 'idle', agentsOut: 0, shells: 0, lastTurnAt: ago(ms), endedAt: ago(ms) })
const away = (sessionId: string, more: Record<string, unknown>) =>
  recordOf(sessionId, {
    product: 'shop',
    cwd: AWAY_CWD,
    transcriptPath: `${HOME}/.claude/projects/-work-shop/${sessionId}.jsonl`,
    ...more,
  })

/** This chat inside cmux, with its records on disk, and `claude agents` listing this chat and the other project's open one. */
const seeded = ($: Engine, on: Parameters<typeof host>[1], more: Parameters<typeof host>[2] = {}) => {
  const made = host($, on, {
    ...REPO,
    agents: [],
    env: IN_CMUX,
    live: [
      { sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' },
      { sessionId: AWAY_OPEN, pid: 777, status: 'idle', kind: 'interactive' },
    ],
    ...more,
  })
  made.writes.set(fileOf(ENDED), recordOf(ENDED, { name: 'Old search', auto: ended(2 * MINUTE), updatedAt: ago(2 * MINUTE) }))
  made.writes.set(fileOf(AWAY), away(AWAY, { name: 'Billing', auto: ended(3 * MINUTE), updatedAt: ago(3 * MINUTE) }))
  made.writes.set(
    fileOf(AWAY_OPEN),
    away(AWAY_OPEN, { name: 'Invoices', auto: { turn: 'idle', agentsOut: 1, shells: 0, lastTurnAt: ago(MINUTE) } }),
  )

  return made
}

const pulse = ($: Engine, args: string) => $.command.run({ command: 'pulse:pulse', args, ...RUN }).then(ran => ran.text)

/** The pane mounted beside the transcript, turned to every chat. */
const allChats = async ($: Engine) => {
  await pulse($, '--open')
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 160 }, surface: 'terminal' })
  await ui.press({ key: 'all' })

  return ui
}

const body = async ($: Engine, ui?: Parameters<typeof linesIn>[0]) =>
  (ui === undefined ? (await paneOn($, { bodyColumns: 160 })).lines : await linesIn(ui)).slice(1)

test('the terminal is cmux by this chat’s workspace, and a tab passes the folder and the id as arguments of their own', () => {
  expect(terminalOf({})).toBeUndefined()
  expect(terminalOf({ workspace: '' })).toBeUndefined()
  expect(terminalOf({ workspace: '--help' })).toBeUndefined()
  expect(terminalOf({ workspace: CMUX_WORKSPACE })).toEqual({ kind: 'cmux', cli: 'cmux', workspace: CMUX_WORKSPACE })
  expect(terminalOf({ workspace: CMUX_WORKSPACE, cli: 'bin/cmux' })?.cli).toBe('cmux')
  const terminal = terminalOf({ workspace: CMUX_WORKSPACE, cli: CMUX_CLI })
  expect(tabOf(terminal, AWAY_CWD, AWAY)).toEqual([CMUX_CLI, ...tabFor(AWAY)])
  // The existing rules, and no quote in the folder.
  expect(tabOf(terminal, AWAY_CWD, '-rf')).toBeUndefined()
  expect(tabOf(terminal, '/work/a\\b', AWAY)).toBeUndefined()
  expect(tabOf(terminal, "/work/it's shop", AWAY)).toBeUndefined()
  expect(tabOf(terminal, '/work/"shop"', AWAY)).toBeUndefined()
  expect(tabOf(terminal, 'work/shop', AWAY)).toBeUndefined()
  expect(tabOf(undefined, AWAY_CWD, AWAY)).toBeUndefined()
})

test('in cmux, another project’s ended chat opens in a new tab at t, and nothing here is loaded', CLOSED, async ($, on) => {
  const { loads, kills, tabs } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  expect((await body($, ui)).slice(0, 3)).toEqual([
    `"Billing" is in another project, which this terminal can't load. Press t (or run /pulse --tab ${AWAY}) to open it in a new tab. To resume it, run this in a terminal of its own:`,
    AWAY_COMMAND,
    '[t: new tab]  [c: copy]  [n: ok]',
  ])
  await ui.press({ key: 'switch-tab' })
  expect(tabs()).toEqual([tabFor(AWAY)])
  expect((await body($, ui))[0]).toBe('Opened "Billing" in a new tab.')
  await ui.unmount()
  expect(loads).toEqual([])
  expect(kills()).toEqual([])
})

test('/pulse --tab opens it by its number or id, once the command has answered', CLOSED, async ($, on) => {
  const { clock, tabs, toasts } = seeded($, on)
  await $.session.start(START)
  expect(await pulse($, '--tab')).toMatch(/^Usage: .*--tab <number or chat id>/)
  expect(await pulse($, `--tab ${AWAY}`)).toBe('Opening "Billing" in a new tab…')
  expect(tabs()).toEqual([])
  await clock.settle()
  expect(tabs()).toEqual([tabFor(AWAY)])
  expect(toasts).toEqual(['Opened "Billing" in a new tab.'])
})

test('a chat open in another process is ended there after a yes, and only then opened in a new tab', CLOSED, async ($, on) => {
  const { clock, kills, loads, tabs, ran } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY_OPEN}` })
  expect((await body($, ui))[0]).toBe(
    `"Invoices" is in another project, which this terminal can't load. It is open in another terminal (process 777). Press t (or run /pulse --tab ${AWAY_OPEN}) to end it there and open it in a new tab, or close it there first. To resume it, run this in a terminal of its own:`,
  )
  await ui.press({ key: 'switch-tab' })
  expect((await body($, ui))[0]).toBe(
    '"Invoices" is open in another terminal (process 777, idle). Opening it in a new tab ends it there, and its 1 subagent with it. End it and open it in a new tab?',
  )
  expect(kills()).toEqual([])
  expect(tabs()).toEqual([])
  await ui.press({ key: 'switch-yes' })
  await clock.settle()
  expect(kills()).toEqual(['-0 777', '777', '-0 777'])
  expect(tabs()).toEqual([tabFor(AWAY_OPEN)])
  // Ended first, then the tab.
  expect(ran().lastIndexOf('kill')).toBeLessThan(ran().lastIndexOf(CMUX_CLI))
  expect((await body($, ui))[0]).toBe('Opened "Invoices" in a new tab.')
  await ui.unmount()
  expect(loads).toEqual([])
})

test('/pulse --tab asks first for a chat open elsewhere, and the command again is the yes', CLOSED, async ($, on) => {
  const { clock, kills, tabs } = seeded($, on)
  await $.session.start(START)
  const said = await pulse($, `--tab ${AWAY_OPEN}`)
  expect(said).toMatch(/^"Invoices" is open in another terminal \(process 777, idle\)\./)
  expect(said).toMatch(new RegExp(`run /pulse --tab ${AWAY_OPEN} again, to go ahead`))
  // A switch is not the yes to a tab's question.
  expect(await pulse($, `--switch ${AWAY_OPEN}`)).toMatch(/^"Invoices" is in another project/)
  await pulse($, `--tab ${AWAY_OPEN}`)
  expect(kills()).toEqual([])
  expect(await pulse($, `--tab ${AWAY_OPEN}`)).toMatch(/^Going ahead: "Invoices" is open in another terminal/)
  await clock.settle()
  expect(kills()).toEqual(['-0 777', '777', '-0 777'])
  expect(tabs()).toEqual([tabFor(AWAY_OPEN)])
})

test('no tab is opened on a chat that is or may be live where pulse does not end it', CLOSED, async ($, on) => {
  const { clock, kills, tabs, world } = seeded($, on)
  await $.session.start(START)
  // Its process holds another chat too.
  world.live = [...(world.live ?? []), { sessionId: 'x-other', pid: 777, status: 'idle', kind: 'interactive' }]
  expect(await pulse($, `--tab ${AWAY_OPEN}`)).toBe(
    `"Invoices" is open in another terminal, and its process 777 also holds 1 other chat, which ending it would end too, so pulse does not end it. Close it there, then run this: cd '/work/shop' && claude --resume ${AWAY_OPEN}`,
  )
  // Listed under this very process. What `claude agents` said stands 3 s.
  await clock.advance(3_000)
  world.live = [
    { sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' },
    { sessionId: AWAY_OPEN, pid: 100, status: 'idle', kind: 'interactive' },
  ]
  expect(await pulse($, `--tab ${AWAY_OPEN}`)).toMatch(/^"Invoices" is open in another terminal, and its process 100 also holds 1 other chat/)
  // Listed by no process, and its record never said it ended: it may be live where `claude agents` does not look.
  await clock.advance(3_000)
  world.live = [{ sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' }]
  expect(await pulse($, `--tab ${AWAY_OPEN}`)).toMatch(/^Can't tell whether "Invoices" is still open somewhere \(.*\), so no tab is opened for it\./)
  // `claude agents` cannot say: no tab, even for a chat whose record says it ended.
  await clock.advance(3_000)
  world.live = undefined
  expect(await pulse($, `--tab ${AWAY}`)).toBe('Opening "Billing" in a new tab…')
  await clock.settle()
  expect(kills()).toEqual([])
  expect(tabs()).toEqual([])
})

test('outside cmux, or for a folder it cannot pass, there is no tab: the command is offered as before', CLOSED, async ($, on) => {
  const { tabs } = seeded($, on, { env: {} })
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  expect((await body($, ui)).slice(0, 3)).toEqual([
    `"Billing" is in another project, which this terminal can't load. To resume it, run this in a terminal of its own:`,
    AWAY_COMMAND,
    '[c: copy]  [n: ok]',
  ])
  await ui.unmount()
  expect(await pulse($, `--tab ${AWAY}`)).toBe(
    `"Billing" is in another project, and pulse opens a tab only in cmux, and this terminal is not cmux. To resume it, run this in a terminal of its own: ${AWAY_COMMAND}`,
  )
  expect(tabs()).toEqual([])
})

test('a quote in the folder keeps the tab off in cmux too', CLOSED, async ($, on) => {
  const { tabs, writes } = seeded($, on)
  writes.set(fileOf(AWAY), away(AWAY, { name: 'Billing', cwd: "/work/it's shop", auto: ended(3 * MINUTE), updatedAt: ago(3 * MINUTE) }))
  await $.session.start(START)
  expect(await pulse($, `--tab ${AWAY}`)).toBe(
    `"Billing" is in another project, and its folder or id can't be passed to a new tab safely. To resume it, run this in a terminal of its own: cd '/work/it'\\''s shop' && claude --resume ${AWAY}`,
  )
  expect(tabs()).toEqual([])
})

test('a tab cmux refuses falls back to the command to copy', CLOSED, async ($, on) => {
  const { clock, tabs, toasts } = seeded($, on, { tabRefused: 'Error: socket not found' })
  await $.session.start(START)
  await pulse($, `--tab ${AWAY}`)
  await clock.settle()
  expect(tabs()).toEqual([tabFor(AWAY)])
  expect(toasts).toEqual([`Could not open a tab for "Billing" (Error: socket not found). Run this in a terminal of its own: ${AWAY_COMMAND}`])
})

test('cmux that does not answer may have opened the tab: no command is offered, so two processes never share a transcript', CLOSED, async ($, on) => {
  const { clock, tabs, toasts } = seeded($, on, { tabHangs: true })
  await $.session.start(START)
  await pulse($, `--tab ${AWAY}`)
  await clock.settle()
  expect(tabs()).toEqual([tabFor(AWAY)])
  expect(toasts).toEqual(['cmux did not say whether it opened a tab for "Billing". Look for one before you resume it anywhere else.'])
})

test('cmux that cannot be reached is found out before the other terminal is ended', CLOSED, async ($, on) => {
  const { clock, kills, tabs, toasts } = seeded($, on, { cmuxDown: 'Error: Socket not found at /run/cmux.sock' })
  await $.session.start(START)
  await pulse($, `--tab ${AWAY_OPEN}`)
  await pulse($, `--tab ${AWAY_OPEN}`)
  await clock.settle()
  // Probed (`kill -0`), never signalled.
  expect(kills()).toEqual(['-0 777'])
  expect(tabs()).toEqual([])
  expect(toasts).toEqual([
    `Can't reach cmux (Error: Socket not found at /run/cmux.sock): nothing ended, nothing opened. Close "Invoices" there, then run this: cd '/work/shop' && claude --resume ${AWAY_OPEN}`,
  ])
})

test('a chat of this project still loads here with /pulse --tab', CLOSED, async ($, on) => {
  const { clock, loads, tabs } = seeded($, on)
  await $.session.start(START)
  expect(await pulse($, `--tab ${ENDED}`)).toBe('Switching to "Old search"…')
  await clock.settle()
  expect(loads).toEqual([{ id: ENDED }])
  expect(tabs()).toEqual([])
})
