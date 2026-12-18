import { expect, test } from 'claude-code/testing'

import { liveOf, pickBy, picksOf, resumeOf, runningOf, unendableOf } from '../hooks/switch'
import type { Chat } from '../types'
import { PANE, RUN, linesIn, paneOn } from './draw'
import type { Engine } from './draw'
import { CLOSED, CWD, FILE, HOME, LOADED, NOON, REPO, SESSION, START, TRANSCRIPT, TURN, host } from './host'

// The chat switcher: pick a chat in the all-chats view and this terminal
// resumes it, ending it first where another process holds it, and never
// loading one that is still open anywhere. The kit has no swap beneath a
// test: each load the mod makes is taken by the host and answered as a veto
// (`LOADED`), so these tests show what is loaded and when, and that nothing
// is where it must not be. Invented names only: this repository is public.

const MINUTE = 60_000
// This chat's project: the folder its transcript is kept in.
const PROJECT = TRANSCRIPT.slice(0, TRANSCRIPT.lastIndexOf('/'))
// Chats of this project, ended and open in another process; and one of another project.
const ENDED = '0b5a6c1e-0000-4000-8000-00000000e001'
const OPEN = '1c6b7d2f-0000-4000-8000-00000000a002'
const AWAY = '2d7c8e3a-0000-4000-8000-00000000b003'
const AWAY_CWD = "/work/it's shop"
const AWAY_COMMAND = `cd '/work/it'\\''s shop' && claude --resume ${AWAY}`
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

/** A chat with its records on disk, and `claude agents` listing this chat and the open one. */
const seeded = ($: Engine, on: Parameters<typeof host>[1], more: Parameters<typeof host>[2] = {}) => {
  const made = host($, on, { ...REPO, agents: [], live: [{ sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' }, { sessionId: OPEN, pid: 4242, status: 'busy', kind: 'interactive' }], ...more })
  const ended = (ms: number) => ({ turn: 'idle', agentsOut: 0, shells: 0, lastTurnAt: ago(ms), endedAt: ago(ms) })
  made.writes.set(fileOf(ENDED), recordOf(ENDED, { name: 'Old search', auto: ended(2 * MINUTE), updatedAt: ago(2 * MINUTE) }))
  made.writes.set(
    fileOf(OPEN),
    recordOf(OPEN, {
      name: 'Filters',
      auto: { turn: 'working', agentsOut: 2, shells: 1, lastTurnAt: ago(MINUTE) },
      agents: { out: 2, workflows: 1, workflowAgents: 3 },
    }),
  )
  made.writes.set(
    fileOf(AWAY),
    recordOf(AWAY, {
      product: 'shop',
      name: 'Billing',
      cwd: AWAY_CWD,
      transcriptPath: `${HOME}/.claude/projects/-work-it-s-shop/${AWAY}.jsonl`,
      auto: ended(3 * MINUTE),
      updatedAt: ago(3 * MINUTE),
    }),
  )

  return made
}

/** The pane mounted beside the transcript, turned to every chat. */
const allChats = async ($: Engine) => {
  await pulse($, '--open')
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 160 }, surface: 'terminal' })
  await ui.press({ key: 'all' })

  return ui
}

/** The pane's lines under its head, as a person reads them: in a pane still mounted, or one mounted for the look. */
const body = async ($: Engine, ui?: Parameters<typeof linesIn>[0]) =>
  (ui === undefined ? (await paneOn($, { bodyColumns: 160 })).lines : await linesIn(ui)).slice(1)

/** `/pulse` with whatever follows it. */
const pulse = ($: Engine, args: string) => $.command.run({ command: 'pulse:pulse', args, ...RUN }).then(ran => ran.text)

test('the resume command is offered only for a UUID-shaped id and a folder it can quote', () => {
  expect(resumeOf(AWAY_CWD, AWAY)).toBe(AWAY_COMMAND)
  expect(resumeOf('/work/a\\b', AWAY)).toBeUndefined()
  expect(resumeOf('/work/a\nb', AWAY)).toBeUndefined()
  expect(resumeOf('work/shop', AWAY)).toBeUndefined()
  expect(resumeOf('/work/shop', '-rf')).toBeUndefined()
  expect(resumeOf(undefined, AWAY)).toBeUndefined()
})

test('`claude agents --json` is read for each chat with an id, a pid kept only where usable', () => {
  expect(liveOf('not json')).toBeUndefined()
  expect(liveOf('{}')).toBeUndefined()
  expect(
    liveOf('[{"sessionId":"a","pid":12,"status":"idle","kind":"interactive"},{"sessionId":"b","pid":"12"},{"pid":3},{"sessionId":"c","pid":1}]'),
  ).toEqual([
    { sessionId: 'a', pid: 12, status: 'idle', kind: 'interactive' },
    // Live all the same: no process to end.
    { sessionId: 'b', status: 'busy' },
    { sessionId: 'c', status: 'busy' },
  ])
})

test('only an interactive session with a pid of its own, holding no other chat, is one pulse ends', () => {
  const row = { sessionId: 'a', pid: 12, status: 'idle', kind: 'interactive' }
  expect(unendableOf(row, [row])).toBeUndefined()
  expect(unendableOf({ ...row, pid: undefined }, [])).toBe('claude agents gives no process for it')
  expect(unendableOf({ sessionId: 'a', pid: 12, status: 'idle' }, [])).toBe('claude agents does not say what kind of session it is')
  expect(unendableOf({ ...row, kind: 'background' }, [])).toBe('it runs as a background session (process 12)')
  expect(unendableOf(row, [row, { ...row, sessionId: 'b' }])).toBe('its process 12 also holds 1 other chat, which ending it would end too')
})

test('what runs in a chat is said in words, and a chat is named by its number, its id or its id’s start', () => {
  expect(runningOf({})).toBe('')
  expect(runningOf({ shells: 1 })).toBe('1 background shell')
  expect(runningOf({ isTurn: true, agents: 2, shells: 1 })).toBe('a turn, 2 subagents and 1 background shell')
  const chat = (sessionId: string): Chat => ({ sessionId, product: 'p', title: '', turn: 'idle', syms: [], agentsOut: 0, lastTurnAt: '', lastAt: 0 })
  const picks = picksOf([chat('abcd-1'), chat('abcd-2'), chat('ef01-3')], { self: 'abcd-1', now: 0, live: { at: 0, rows: [] } })
  expect(pickBy(picks, '2')?.chat.sessionId).toBe('abcd-2')
  expect(pickBy(picks, 'ef01-3')?.chat.sessionId).toBe('ef01-3')
  expect(pickBy(picks, 'ef01')?.chat.sessionId).toBe('ef01-3')
  // Shared by two, or too short: none.
  expect(pickBy(picks, 'abcd')).toBeUndefined()
  expect(pickBy(picks, 'ef0')).toBeUndefined()
  expect(pickBy(picks, '9')).toBeUndefined()
})

test('each chat says where it runs and whether it is busy, live ones first, and another project’s is dim', CLOSED, async ($, on) => {
  seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  expect(await body($, ui)).toEqual([
    `─ Chats (2) ${'─'.repeat(160 - 12)}`,
    '[1: here]   idle  ◆ lumen  Search rework  ✔1  needs you: Fix locale here or later?',
    // Open in another process, which `claude agents` says is busy.
    '[2: open]   busy  ▶ lumen  Filters  ▶2 · wf 1 (3 agents)',
    `─ Ended (2) ${'─'.repeat(160 - 12)}`,
    '[3: ended]        · lumen  Old search  2m ago',
    '[4: ended]        · shop  Billing  3m ago',
    '[+: new chat]',
  ])
  expect((await ui.find({ type: 'Button', key: `chat-${AWAY}` }))?.props.dimColor).toBe(true)
  expect((await ui.find({ type: 'Button', key: `chat-${ENDED}` }))?.props.dimColor).toBeUndefined()
  await ui.unmount()
})

test('picking an ended chat of this project while nothing runs here resumes it at once', CLOSED, async ($, on) => {
  const { loads } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${ENDED}` })
  expect(loads).toEqual([{ id: ENDED }])
  // A hook that vetoes the load is taken at its word: the pane says so.
  expect((await body($, ui))[0]).toBe(`Not switched: ${LOADED}.`)
  await ui.press({ key: 'switch-no' })
  await ui.unmount()
})

test('a chat open in another process is ended there only after a yes that names what ends with it', CLOSED, async ($, on) => {
  const { loads, kills } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  const asked =
    '"Filters" is open in another terminal (process 4242, busy). Switching ends it there, and its 2 subagents, 1 background shell and 1 workflow run with it. End it and switch?'

  await ui.press({ key: `chat-${OPEN}` })
  expect((await body($, ui)).slice(0, 2)).toEqual([asked, '[y: yes]  [n: no]'])
  expect(kills()).toEqual([])

  // No: nothing is done, and the question goes.
  await ui.press({ key: 'switch-no' })
  expect((await body($, ui))[0]).toMatch(/^─ Chats/)
  expect(kills()).toEqual([])
  expect(loads).toEqual([])

  // Yes: the process is reached, ended, seen gone, and only then is the chat loaded.
  await ui.press({ key: `chat-${OPEN}` })
  await ui.press({ key: 'switch-yes' })
  await ui.unmount()
  expect(kills()).toEqual(['-0 4242', '4242', '-0 4242'])
  expect(loads).toEqual([{ id: OPEN }])
})

test('a chat whose process will not end, or will not be told to, is never loaded', CLOSED, async ($, on) => {
  const { clock, loads, kills, world } = seeded($, on, { isKillRefused: true })
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${OPEN}` })
  await ui.press({ key: 'switch-yes' })
  expect(loads).toEqual([])
  const command = `cd '${CWD}' && claude --resume ${OPEN}`
  expect((await body($, ui)).slice(0, 3)).toEqual([
    'Could not end process 4242 (kill: 4242: Operation not permitted). Close it there, then run this:',
    command,
    '[c: copy]  [n: ok]',
  ])

  // Told, but still there ten seconds on.
  world.isKillRefused = false
  world.isStubborn = true
  await ui.press({ key: `chat-${OPEN}` })
  const pressed = ui.press({ key: 'switch-yes' })
  await clock.advance(11_000)
  await pressed
  await ui.unmount()
  expect(kills().filter(one => one === '4242')).toHaveLength(2)
  expect(loads).toEqual([])
  expect((await body($))[0]).toBe('Process 4242 has not ended after 10 s: nothing loaded.')
})

test('a chat of another project is not loaded: its command is offered to copy', CLOSED, async ($, on) => {
  const { loads, copied } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  expect((await body($, ui)).slice(0, 3)).toEqual([
    `"Billing" is in another project, which this terminal can't load. To resume it, run this in a terminal of its own:`,
    AWAY_COMMAND,
    '[c: copy]  [n: ok]',
  ])
  await ui.press({ key: 'switch-copy' })
  expect(copied).toEqual([AWAY_COMMAND])
  expect((await body($, ui))[0]).toBe('Copied. Paste it in a terminal of its own.')
  await ui.press({ key: 'switch-no' })
  await ui.unmount()
  expect((await body($))[0]).toMatch(/^─ Chats/)
  expect(loads).toEqual([])
})

test('where `claude agents` cannot say, no chat is loaded, not even one its record says ended', CLOSED, async ($, on) => {
  const { loads } = seeded($, on, { live: undefined })
  await $.session.start(START)
  const ui = await allChats($)
  expect((await body($, ui)).find(line => line.includes('Filters'))).toMatch(/^\[2: \?\]/)

  await ui.press({ key: `chat-${OPEN}` })
  expect((await body($, ui))[0]).toBe(
    `Can't tell whether "Filters" is still open somewhere (claude agents did not answer), so it is not loaded here. Once you know it is closed, this resumes it:`,
  )
  await ui.press({ key: `chat-${ENDED}` })
  await ui.unmount()
  expect((await body($))[0]).toBe(`Can't tell whether "Old search" is open elsewhere (claude agents did not answer): nothing switched.`)
  expect(loads).toEqual([])
})

test('leaving this chat while its agents are out asks first', CLOSED, async ($, on) => {
  const { loads } = seeded($, on, { agents: ['running', 'waiting', 'completed'] })
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${ENDED}` })
  expect((await body($, ui)).slice(0, 2)).toEqual([
    'Switch to "Old search"? This chat has 2 subagents running; leaving it may stop them.',
    '[y: yes]  [n: no]',
  ])
  expect(loads).toEqual([])
  await ui.press({ key: 'switch-yes' })
  await ui.unmount()
  expect(loads).toEqual([{ id: ENDED }])
})

test('leaving this chat mid-turn asks first, and a yes stops the turn and waits for it before loading', CLOSED, async ($, on) => {
  const { aborted, clock, loads } = seeded($, on)
  await $.session.start(START)
  await $.turn.start({ text: 'go', turnId: 't9' })
  const ui = await allChats($)
  await ui.press({ key: `chat-${ENDED}` })
  expect((await body($, ui))[0]).toBe('Switch to "Old search"? This chat has a turn running; leaving it may stop them.')

  const pressed = ui.press({ key: 'switch-yes' })
  await clock.advance(250)
  expect(aborted).toEqual(['t9'])
  expect(loads).toEqual([])
  await $.turn.complete({ ...TURN, reason: 'aborted', isAborted: true })
  await clock.advance(250)
  await pressed
  await ui.unmount()
  expect(loads).toEqual([{ id: ENDED }])
})

test('`+` starts a new chat here, by a clear, where the engine takes no `{}`', CLOSED, async ($, on) => {
  const { loads } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: 'switch-new' })
  await ui.unmount()
  expect(loads).toEqual([{ messages: [] }])
})

test('/pulse --switch takes a number or an id, goes once the command has answered, and a second run is the yes', CLOSED, async ($, on) => {
  const { clock, loads, kills, panes } = seeded($, on)
  await $.session.start(START)
  expect(await pulse($, '--switch')).toMatch(/^Usage: /)
  expect(await pulse($, '--switch 9')).toBe('No list to pick from yet: /pulse --all shows the chats, numbered.')
  await pulse($, '--all')
  await paneOn($, { bodyColumns: 160 })
  expect(await pulse($, '--switch 9')).toBe('No chat 9 in the list: /pulse --all shows them, numbered.')

  // Open elsewhere: asked in the pane, which comes up on every chat.
  const said = await pulse($, `--switch ${OPEN}`)
  expect(said).toMatch(/^"Filters" is open in another terminal \(process 4242, busy\)\./)
  expect(said).toMatch(new RegExp(`Press y in the pane, or run /pulse --switch ${OPEN} again, to go ahead; n to leave things as they are\\.$`))
  expect([...panes]).toEqual(['cockpit'])
  expect((await body($))[0]).toMatch(/^"Filters" is open/)
  expect(kills()).toEqual([])

  // Again: the yes. It goes once the command has answered, and says so.
  expect(await pulse($, `--switch ${OPEN}`)).toBe(
    'Going ahead: "Filters" is open in another terminal (process 4242, busy). Switching ends it there, and its 2 subagents, 1 background shell and 1 workflow run with it.',
  )
  expect(loads).toEqual([])
  await clock.settle()
  expect(kills()).toEqual(['-0 4242', '4242', '-0 4242'])
  expect(loads).toEqual([{ id: OPEN }])
})

test('/pulse --switch by number switches to a free chat at once, and /pulse --new starts one', CLOSED, async ($, on) => {
  const { clock, loads } = seeded($, on)
  await $.session.start(START)
  // A number is the one the list showed: none before it has.
  expect(await pulse($, '--switch 3')).toBe('No list to pick from yet: /pulse --all shows the chats, numbered.')
  await pulse($, '--all')
  // Drawn, as the pane draws on screen: the numbers are the ones it showed.
  await paneOn($, { bodyColumns: 160 })
  expect(await pulse($, '--switch 3')).toBe('Switching to "Old search"…')
  await clock.settle()
  expect(loads).toEqual([{ id: ENDED }])

  expect(await pulse($, '--new')).toBe('Starting a new chat…')
  await clock.settle()
  expect(loads.slice(1)).toEqual([{ messages: [] }])
})

test('the record carries the background shells the session lists and the process that holds the chat', CLOSED, async ($, on) => {
  const { clock, pulse: recorded } = seeded($, on)
  await $.session.start(START)
  await clock.settle()
  expect(recorded().auto).toMatchObject({ shells: 0, pid: 100 })

  await $.classic.Stop({
    background_tasks: [
      { id: 'b1', type: 'shell', status: 'running', description: 'npm run dev', command: 'npm run dev' },
      { id: 'b2', type: 'subagent', status: 'running', description: 'review' },
    ],
  } as never)
  await clock.settle()
  expect(recorded().auto.shells).toBe(1)
})

test('a chat that never said it ended and that `claude agents` does not list is never loaded: it may still be live', CLOSED, async ($, on) => {
  const { loads, writes } = seeded($, on)
  // A headless run, which `claude agents` does not list, or a process that died: the record cannot say which.
  const UNLISTED = '3e8d9f4b-0000-4000-8000-00000000c004'
  writes.set(
    fileOf(UNLISTED),
    recordOf(UNLISTED, { name: 'Nightly', updatedAt: ago(20 * MINUTE), auto: { turn: 'idle', agentsOut: 0, lastTurnAt: ago(20 * MINUTE) } }),
  )
  await $.session.start(START)
  const ui = await allChats($)
  expect((await body($, ui)).find(line => line.includes('Nightly'))).toMatch(/^\[3: \?\]/)
  await ui.press({ key: `chat-${UNLISTED}` })
  expect((await body($, ui)).slice(0, 3)).toEqual([
    'Can\'t tell whether "Nightly" is still open somewhere (its record never said it ended, and claude agents does not list it: its process may have died, or it runs where claude agents does not look, such as claude -p), so it is not loaded here. Once you know it is closed, this resumes it:',
    `cd '${CWD}' && claude --resume ${UNLISTED}`,
    '[c: copy]  [n: ok]',
  ])
  await ui.unmount()
  expect(loads).toEqual([])
})

test('a yes by command is to a question of the last two minutes: an older one is asked anew', CLOSED, async ($, on) => {
  const { clock, kills } = seeded($, on)
  await $.session.start(START)
  await pulse($, `--switch ${OPEN}`)
  await clock.advance(3 * MINUTE)
  expect(await pulse($, `--switch ${OPEN}`)).toMatch(/^"Filters" is open in another terminal/)
  await clock.settle()
  expect(kills()).toEqual([])
})

test('not knowing which process is this one, none is ended', CLOSED, async ($, on) => {
  const { kills, loads, world } = seeded($, on)
  world.pid = 0
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${OPEN}` })
  await ui.press({ key: 'switch-yes' })
  await ui.unmount()
  expect((await body($))[0]).toBe('Can\'t tell which process is this one: nothing ended. Close "Filters" there, then switch.')
  expect(kills()).toEqual([])
  expect(loads).toEqual([])
})

test('a background session is not ended from here', CLOSED, async ($, on) => {
  const { kills, loads } = seeded($, on, {
    live: [
      { sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' },
      { sessionId: OPEN, pid: 4242, status: 'busy', kind: 'background' },
    ],
  })
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${OPEN}` })
  await ui.unmount()
  expect((await body($))[0]).toBe(
    '"Filters" is open in another terminal, and it runs as a background session (process 4242), so pulse does not end it: close it there, then switch.',
  )
  expect(kills()).toEqual([])
  expect(loads).toEqual([])
})

test('nothing is ended while something here waits on the person, and a switch stopped after the kill says how to finish it', CLOSED, async ($, on) => {
  const { kills, loads, world } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${OPEN}` })
  world.doing = 'waiting'
  await ui.press({ key: 'switch-yes' })
  expect((await body($, ui))[0]).toBe('Something here waits on you (a prompt or a dialog): answer it, then switch.')
  expect(kills()).toEqual([])

  // The load vetoed once the other process is ended: picking it again finishes it.
  world.doing = undefined
  await ui.press({ key: `chat-${OPEN}` })
  await ui.press({ key: 'switch-yes' })
  expect(kills()).toEqual(['-0 4242', '4242', '-0 4242'])
  expect(loads).toEqual([{ id: OPEN }])
  // A veto after the kill leaves the chat closed and not here: its command is offered.
  expect((await body($, ui)).slice(0, 3)).toEqual([
    `Not switched: ${LOADED}. Its other terminal was already ended: pick it again here, or run this in a terminal of its own:`,
    `cd '${CWD}' && claude --resume ${OPEN}`,
    '[c: copy]  [n: ok]',
  ])
  await ui.unmount()
})

test('this process is never ended, even where `claude agents` lists a chat under it', CLOSED, async ($, on) => {
  const { kills, loads, world } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${OPEN}` })
  // As the yes goes, the list names the open chat under this very process.
  world.live = [
    { sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' },
    { sessionId: OPEN, pid: 100, status: 'busy', kind: 'interactive' },
  ]
  await ui.press({ key: 'switch-yes' })
  // That process holds this chat too: never one to end.
  expect((await body($, ui))[0]).toBe(
    '"Filters" is open in another terminal, and its process 100 also holds 1 other chat, which ending it would end too, so pulse does not end it: nothing switched.',
  )
  await ui.unmount()
  expect(kills()).toEqual([])
  expect(loads).toEqual([])
})

test('another project’s chat still open elsewhere is offered its command with a warning', CLOSED, async ($, on) => {
  const { world } = seeded($, on)
  world.live = [...(world.live ?? []), { sessionId: AWAY, pid: 777, status: 'idle', kind: 'interactive' }]
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  expect((await body($, ui))[0]).toBe(
    `"Billing" is in another project, which this terminal can't load. It is open in another terminal (process 777): close it there first, or two processes write one transcript. To resume it, run this in a terminal of its own:`,
  )
  await ui.unmount()
})

test('a list that lags, naming another chat under this process, never ends it', CLOSED, async ($, on) => {
  const { kills, loads, world } = seeded($, on, { pid: 100 })
  await $.session.start(START)
  // `claude agents` still names the chat this process held before under it, and not this one.
  world.live = [{ sessionId: OPEN, pid: 100, status: 'idle', kind: 'interactive' }]
  const ui = await allChats($)
  await ui.press({ key: `chat-${OPEN}` })
  await ui.press({ key: 'switch-yes' })
  await ui.unmount()
  expect((await body($))[0]).toBe('"Filters" is listed under this very process: nothing ended.')
  expect(kills()).toEqual([])
  expect(loads).toEqual([])
})

test('a yes asked during one turn never stops a later one', CLOSED, async ($, on) => {
  const { aborted, loads } = seeded($, on)
  await $.session.start(START)
  await $.turn.start({ text: 'go', turnId: 't1' })
  const ui = await allChats($)
  await ui.press({ key: `chat-${ENDED}` })
  await $.turn.complete(TURN)
  await $.turn.start({ text: 'and this', turnId: 't2' })
  await ui.press({ key: 'switch-yes' })
  // Asked again, about the turn running now.
  expect((await body($, ui))[0]).toBe('Switch to "Old search"? This chat has a turn running; leaving it may stop them.')
  expect(aborted).toEqual([])
  expect(loads).toEqual([])
  await ui.unmount()
})

test('a number in /pulse --switch is one the list drew: above the prompt, the ended chats have none', CLOSED, async ($, on) => {
  seeded($, on)
  await $.session.start(START)
  await pulse($, '--all')
  await paneOn($, { bodyColumns: 160, placement: 'inline' })
  expect(await pulse($, '--switch 3')).toBe('No chat 3 in the list: /pulse --all shows them, numbered.')
})

test('a process that holds another chat too, or that claude agents gives no pid or kind for, is never ended', CLOSED, async ($, on) => {
  const { clock, kills, loads, world } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  const filters = { sessionId: OPEN, pid: 4242, status: 'busy', kind: 'interactive' }
  const cases: [typeof world.live, string][] = [
    [[filters, { ...filters, sessionId: ENDED }], 'its process 4242 also holds 1 other chat, which ending it would end too'],
    [[{ sessionId: OPEN, status: 'busy', kind: 'interactive' }], 'claude agents gives no process for it'],
    [[{ sessionId: OPEN, pid: 4242, status: 'busy' }], 'claude agents does not say what kind of session it is'],
  ]
  for (const [rows, why] of cases) {
    world.live = [{ sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' }, ...(rows ?? [])]
    // What `claude agents` said stands 3 seconds.
    await clock.advance(3_000)
    await ui.press({ key: `chat-${OPEN}` })
    expect((await body($, ui))[0]).toBe(`"Filters" is open in another terminal, and ${why}, so pulse does not end it: close it there, then switch.`)
    await ui.press({ key: 'switch-no' })
  }

  // Asked while it held only itself, then shared as the yes goes: refused there too.
  world.live = [{ sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' }, filters]
  await clock.advance(3_000)
  await ui.press({ key: `chat-${OPEN}` })
  world.live = [...world.live, { ...filters, sessionId: AWAY }]
  await ui.press({ key: 'switch-yes' })
  expect((await body($, ui))[0]).toBe(
    '"Filters" is open in another terminal, and its process 4242 also holds 1 other chat, which ending it would end too, so pulse does not end it: nothing switched.',
  )
  await ui.unmount()
  expect(kills()).toEqual([])
  expect(loads).toEqual([])
})

test('a chat claude agents lists with no pid is live: its record saying ended does not make it loadable', CLOSED, async ($, on) => {
  const { loads, world } = seeded($, on)
  world.live = [...(world.live ?? []), { sessionId: ENDED, status: 'idle' } as never]
  await $.session.start(START)
  const ui = await allChats($)
  expect((await body($, ui)).find(line => line.includes('Old search'))).toMatch(/^\[\d: open\]/)
  await ui.press({ key: `chat-${ENDED}` })
  await ui.unmount()
  expect(loads).toEqual([])
})

test('/pulse --switch <n> takes the chat that row was drawn for, though the list has moved since', CLOSED, async ($, on) => {
  const { clock, loads, world } = seeded($, on)
  await $.session.start(START)
  await pulse($, '--all')
  await paneOn($, { bodyColumns: 160 })
  // Drawn: 3 is "Old search". Then "Filters" leaves the live list, and would be 3 were places worked out again.
  world.live = [{ sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' }]
  expect(await pulse($, '--switch 3')).toBe('Switching to "Old search"…')
  await clock.settle()
  expect(loads).toEqual([{ id: ENDED }])
})

test('a chat planned as ended that a headless run takes up before the load is not loaded', CLOSED, async ($, on) => {
  const { clock, loads, writes } = seeded($, on)
  await $.session.start(START)
  await pulse($, '--all')
  await paneOn($, { bodyColumns: 160 })
  expect(await pulse($, '--switch 3')).toBe('Switching to "Old search"…')
  // Before the load: `claude -p --resume` rewrites its record as live, and `claude agents` does not list it.
  writes.set(fileOf(ENDED), recordOf(ENDED, { name: 'Old search', updatedAt: ago(0) }))
  await clock.settle()
  expect(loads).toEqual([])
  expect((await body($))[0]).toBe('"Old search" no longer reads as ended: nothing loaded.')
})

test('a number again while a question is up is its yes only where that row is still the chat asked about', CLOSED, async ($, on) => {
  const { clock, kills, world, writes } = seeded($, on)
  await $.session.start(START)
  await pulse($, '--all')
  await paneOn($, { bodyColumns: 160 })
  expect(await pulse($, '--switch 2')).toMatch(/^"Filters" is open in another terminal/)
  // The list moves: "Filters" ends, last active before "Old search", and row 2 is drawn for that one now.
  world.live = [{ sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' }]
  const long = ago(10 * MINUTE)
  writes.set(
    fileOf(OPEN),
    recordOf(OPEN, { name: 'Filters', updatedAt: long, auto: { turn: 'idle', agentsOut: 0, shells: 0, lastTurnAt: long, endedAt: long } }),
  )
  await clock.advance(3_000)
  await paneOn($, { bodyColumns: 160 })
  expect(await pulse($, '--switch 2')).toMatch(/^The list has moved: row 2 is now "Old search", not the chat the question on screen is about\./)
  expect(kills()).toEqual([])
})
