import { expect, test } from 'claude-code/testing'

import { isCopyable, resumeOf } from '../hooks/switch'
import { PANE, RUN, linesIn, paneOn } from './draw'
import type { Engine } from './draw'
import { CLOSED, CWD, FILE, HOME, IN_CMUX, NOON, REPO, SESSION, START, TRANSCRIPT, host } from './host'

// Another project's chat, whose resume command the pane shows: `c` (or
// `/pulse --copy <n or id>`, with no model turn) puts exactly that command on
// the clipboard and the key reads `copied` for a moment. The engine's copy
// first; where a terminal's takes nothing, macOS's `pbcopy`; else the
// command stays to select by hand. Invented names only: this repository is
// public.

const MINUTE = 60_000
const PROJECT = TRANSCRIPT.slice(0, TRANSCRIPT.lastIndexOf('/'))
const ENDED = '0b5a6c1e-0000-4000-8000-00000000e001'
const AWAY = '2d7c8e3a-0000-4000-8000-00000000b003'
const AWAY_COMMAND = `cd '/work/shop' && claude --resume ${AWAY}`
const ago = (ms: number) => new Date(NOON - ms).toISOString()
const fileOf = (sessionId: string) => FILE.replace(SESSION, sessionId)
const ended = (ms: number) => ({ turn: 'idle', agentsOut: 0, shells: 0, lastTurnAt: ago(ms), endedAt: ago(ms) })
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

/** This chat inside cmux, with an ended chat of this project and an ended one of another. */
const seeded = ($: Engine, on: Parameters<typeof host>[1], more: Parameters<typeof host>[2] = {}) => {
  const made = host($, on, {
    ...REPO,
    agents: [],
    env: IN_CMUX,
    live: [{ sessionId: SESSION, pid: 100, status: 'idle', kind: 'interactive' }],
    ...more,
  })
  made.writes.set(fileOf(ENDED), recordOf(ENDED, { name: 'Old search', auto: ended(2 * MINUTE), updatedAt: ago(2 * MINUTE) }))
  made.writes.set(
    fileOf(AWAY),
    recordOf(AWAY, {
      name: 'Billing',
      product: 'shop',
      cwd: '/work/shop',
      transcriptPath: `${HOME}/.claude/projects/-work-shop/${AWAY}.jsonl`,
      auto: ended(3 * MINUTE),
      updatedAt: ago(3 * MINUTE),
    }),
  )
  // The session draws on the terminal alone.
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)

  return made
}

const pulse = ($: Engine, args: string) => $.command.run({ command: 'pulse:pulse', args, ...RUN }).then(ran => ran.text)

/** The pane mounted beside the transcript, turned to every chat. */
const allChats = async ($: Engine, surface: 'terminal' | 'desktop' = 'terminal') => {
  await pulse($, '--open')
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 160 }, surface })
  await ui.press({ key: 'all' })

  return ui
}

const body = async ($: Engine, ui?: Parameters<typeof linesIn>[0]) =>
  (ui === undefined ? (await paneOn($, { bodyColumns: 160 })).lines : await linesIn(ui)).slice(1)

test('only a command of resumeOf’s shape, with no quote, backslash or control character in its folder, is copied', () => {
  expect(isCopyable(AWAY_COMMAND)).toBe(true)
  expect(isCopyable(resumeOf('/work/shop', AWAY))).toBe(true)
  expect(isCopyable(resumeOf("/work/it's shop", AWAY))).toBe(false)
  expect(isCopyable(resumeOf('/work/"shop"', AWAY))).toBe(false)
  expect(isCopyable(resumeOf('/work/sh\\op', AWAY))).toBe(false)
  expect(isCopyable(`cd '/work/shop\n' && claude --resume ${AWAY}`)).toBe(false)
  expect(isCopyable(`cd '/work/shop' && claude --resume --help`)).toBe(false)
  expect(isCopyable(`cd '/work/shop' && claude --resume ${AWAY}; rm -rf ~`)).toBe(false)
  expect(isCopyable(`cd 'work/shop' && claude --resume ${AWAY}`)).toBe(false)
  expect(isCopyable(undefined)).toBe(false)
})

test('the note is spaced out: its status line, the command, then its keys', CLOSED, async ($, on) => {
  seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  expect((await body($, ui)).slice(0, 7)).toEqual(['Billing · other project', '', AWAY_COMMAND, '', '[t: new tab]  [c: copy]  [n: ok]', '', expect.stringMatching(/^─ Chats/)])
  await ui.unmount()
})

test('c puts exactly the command on the clipboard, and the key reads copied for a moment', CLOSED, async ($, on) => {
  const { clock, copied, piped, copiedOn, prompts, loads, tabs } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  await ui.press({ key: 'switch-copy' })
  expect(copied).toEqual([AWAY_COMMAND])
  expect(copiedOn).toEqual(['terminal'])
  expect(piped).toEqual([])
  expect((await body($, ui)).slice(0, 5)).toEqual(['Billing · other project', '', AWAY_COMMAND, '', '[t: new tab]  [c: copied]  [n: ok]'])
  await clock.advance(2_100)
  expect((await body($, ui))[4]).toBe('[t: new tab]  [c: copy]  [n: ok]')
  await ui.unmount()
  expect(prompts).toEqual([])
  expect(loads).toEqual([])
  expect(tabs()).toEqual([])
})

test('/pulse --copy copies a chat’s command by its number or id, with no model turn, and shows its note', CLOSED, async ($, on) => {
  const { copied, prompts, loads, tabs, kills } = seeded($, on)
  await $.session.start(START)
  expect(await pulse($, '--copy')).toMatch(/^Usage: .*--copy <number or chat id>/)
  expect(await pulse($, `--copy ${AWAY}`)).toBe(`Copied: ${AWAY_COMMAND}`)
  expect((await body($)).slice(0, 5)).toEqual(['Billing · other project', '', AWAY_COMMAND, '', '[t: new tab]  [c: copied]  [n: ok]'])
  // By the start of its id, and by its number in the list as drawn: the pane is turned to it.
  expect(await pulse($, `--copy ${AWAY.slice(0, 8)}`)).toBe(`Copied: ${AWAY_COMMAND}`)
  const drawn = await body($)
  const row = drawn.map(line => line.match(/^\[(\d): .*Billing/)?.[1]).find(one => one !== undefined)
  expect(row).toBeDefined()
  expect(await pulse($, `--copy ${row}`)).toBe(`Copied: ${AWAY_COMMAND}`)
  expect(copied).toEqual([AWAY_COMMAND, AWAY_COMMAND, AWAY_COMMAND])
  expect(prompts).toEqual([])
  expect(loads).toEqual([])
  expect(tabs()).toEqual([])
  expect(kills()).toEqual([])
})

test('a chat with no command shown is not copied: one of this project loads here, and one not in the list is said so', CLOSED, async ($, on) => {
  const { copied, piped, loads } = seeded($, on)
  await $.session.start(START)
  expect(await pulse($, `--copy ${ENDED}`)).toBe(`Nothing to copy: "Old search" is this project's, and /pulse --switch ${ENDED} resumes it here.`)
  expect(await pulse($, `--copy ${SESSION}`)).toBe('Nothing to copy.\nAlready here: "Search rework" is this chat.')
  expect(await pulse($, '--copy ffffffff')).toBe('No chat ffffffff in the list: /pulse --all shows them, numbered.')
  expect(copied).toEqual([])
  expect(piped).toEqual([])
  expect(loads).toEqual([])
})

test('where the terminal’s copy takes nothing, pbcopy takes the command; where that fails too, it stays to select', CLOSED, async ($, on) => {
  const { piped, world } = seeded($, on, { copyRefused: 'no-clipboard' })
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  await ui.press({ key: 'switch-copy' })
  expect(piped).toEqual([AWAY_COMMAND])
  expect((await body($, ui))[4]).toBe('[t: new tab]  [c: copied]  [n: ok]')

  world.isPbcopyMissing = true
  await ui.press({ key: 'switch-copy' })
  expect((await body($, ui)).slice(0, 6)).toEqual([
    'Billing · other project',
    "Couldn't copy it here: select it below.",
    '',
    AWAY_COMMAND,
    '',
    '[t: new tab]  [c: copy]  [n: ok]',
  ])
  await ui.unmount()
  expect(await pulse($, `--copy ${AWAY}`)).toBe(`Couldn't copy it here: select it instead.\n${AWAY_COMMAND}`)
  expect(piped).toEqual([AWAY_COMMAND])
})

test('a press from another surface whose copy takes nothing never writes this machine’s clipboard', CLOSED, async ($, on) => {
  const { piped, copiedOn } = seeded($, on, { copyRefused: 'no-clipboard' })
  await $.session.start(START)
  const ui = await allChats($, 'desktop')
  await ui.press({ key: `chat-${AWAY}` })
  await ui.press({ key: 'switch-copy' })
  expect(copiedOn).toEqual(['desktop'])
  expect(piped).toEqual([])
  await ui.unmount()
})

test('a copy refused, not short of a clipboard, is never written past by pbcopy', CLOSED, async ($, on) => {
  const { piped } = seeded($, on, { copyRefused: 'refused' })
  await $.session.start(START)
  expect(await pulse($, `--copy ${AWAY}`)).toBe(`Couldn't copy it here: select it instead.\n${AWAY_COMMAND}`)
  expect(piped).toEqual([])
})

test('a copy that fails keeps the note’s warning above the command to select', CLOSED, async ($, on) => {
  const { world } = seeded($, on, { copyRefused: 'no-clipboard', isPbcopyMissing: true })
  world.live = [...(world.live ?? []), { sessionId: AWAY, pid: 777, status: 'idle', kind: 'interactive' }]
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  await ui.press({ key: 'switch-copy' })
  await ui.press({ key: 'switch-copy' })
  expect((await body($, ui)).slice(0, 4)).toEqual([
    'Billing · other project · open in process 777',
    't ends it there and opens it in a new tab.',
    "Couldn't copy it here: select it below.",
    '',
  ])
  await ui.unmount()
})

test('/pulse --copy leaves a question on screen as it is, and copies nothing typed on another device', CLOSED, async ($, on) => {
  const { copied } = seeded($, on, { agents: ['running'] })
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: 'switch-new' })
  const asked = (await body($, ui))[0]
  expect(asked).toMatch(/^Start a new chat here\?/)
  expect(await pulse($, `--copy ${AWAY}`)).toBe(`Copied: ${AWAY_COMMAND}`)
  expect((await body($, ui))[0]).toBe(asked)
  const bridged = await $.command.run({ command: 'pulse:pulse', args: `--copy ${AWAY}`, ...RUN, origin: { kind: 'bridge' } as never }).then(ran => ran.text)
  expect(bridged).toBe(`Not copied from another device: select it instead.\nBilling · other project\n${AWAY_COMMAND}`)
  expect(copied).toEqual([AWAY_COMMAND])
  await ui.unmount()
})

test('a copy that works after one that failed takes the failure line off', CLOSED, async ($, on) => {
  const { world } = seeded($, on, { copyRefused: 'no-clipboard', isPbcopyMissing: true })
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  await ui.press({ key: 'switch-copy' })
  expect((await body($, ui))[1]).toBe("Couldn't copy it here: select it below.")
  world.copyRefused = undefined
  await ui.press({ key: 'switch-copy' })
  expect((await body($, ui)).slice(0, 5)).toEqual(['Billing · other project', '', AWAY_COMMAND, '', '[t: new tab]  [c: copied]  [n: ok]'])
  await ui.unmount()
})

test('a second copy within 2 s reads copied for its own full 2 s', CLOSED, async ($, on) => {
  const { clock } = seeded($, on)
  await $.session.start(START)
  const ui = await allChats($)
  await ui.press({ key: `chat-${AWAY}` })
  await ui.press({ key: 'switch-copy' })
  await clock.advance(1_500)
  await ui.press({ key: 'switch-copy' })
  await clock.advance(1_000)
  expect((await body($, ui))[4]).toBe('[t: new tab]  [c: copied]  [n: ok]')
  await clock.advance(1_200)
  expect((await body($, ui))[4]).toBe('[t: new tab]  [c: copy]  [n: ok]')
  await ui.unmount()
})

test('/pulse --copy of a chat open elsewhere answers with its warning, a question on screen or not', CLOSED, async ($, on) => {
  const { world } = seeded($, on, { agents: ['running'] })
  world.live = [...(world.live ?? []), { sessionId: AWAY, pid: 777, kind: 'background', status: 'idle' }]
  await $.session.start(START)
  const warned = 'Billing · other project · open in process 777\nClose it there before you resume it, or two processes write one transcript.'
  const ui = await allChats($)
  await ui.press({ key: 'switch-new' })
  expect((await body($, ui))[0]).toMatch(/^Start a new chat here\?/)
  expect(await pulse($, `--copy ${AWAY}`)).toBe(`Copied: ${AWAY_COMMAND}\n${warned}`)
  await ui.press({ key: 'switch-no' })
  expect(await pulse($, `--copy ${AWAY}`)).toBe(`Copied: ${AWAY_COMMAND}\n${warned}`)
  expect((await body($, ui))[0]).toBe('Billing · other project · open in process 777')
  await ui.unmount()
})
