import { expect, test } from 'claude-code/testing'

import { BUSY, PANE, TYPED, command, paneOn } from './draw'
import { CLOSED, REPO, START, TURN, host } from './host'

// The band's refresh: one press asks the model for the board again, as the
// person's own prompt, between turns only. Invented names only: this
// repository is public.

const REFRESH = { text: 'Show the pulse board.', origin: { kind: 'plugin', name: 'pulse', asUser: true } }
const ASKING = 'Asking for a board…'
const UNASKED = 'Could not ask for a board: ask for /pulse.'
const MISSED =
  'Asked for a board, and none came back. Pulse 0.4.0 or later writes one where this pane reads it: check it is installed and its Bash call allowed, then ask for /pulse.'
const QUESTION = 'Needs you: Fix locale here or later?'

type Engine = Parameters<typeof paneOn>[0]

/** A press of the refresh on a pane drawn now. */
const press = async ($: Engine) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  try {
    await ui.press({ key: 'refresh' })
  } finally {
    await ui.unmount()
  }
}

test('a press after a turn ends sends the ask for the board, as the person', CLOSED, async ($, on) => {
  const { prompts } = host($, on, { ...REPO, board: JSON.stringify(BUSY) })
  await $.turn.complete(TURN)

  // Drawn in the band beside the other controls, short at sixty cells and
  // whole where there is room; pressed by `r`.
  expect((await paneOn($)).refresh).toBe('↻')
  expect((await paneOn($, { bodyColumns: 100 })).refresh).toBe('refresh')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Button', key: 'refresh' }))?.props).toMatchObject({ hotkey: 'r' })
  await ui.unmount()

  await press($)
  expect(prompts).toEqual([REFRESH])

  // The prompt is in: greyed out until its turn ends, then pressed again.
  expect((await paneOn($)).refresh).toBe('off')
  await $.turn.start({ text: REFRESH.text, turnId: 't2' })
  expect((await paneOn($)).refresh).toBe('off')
  await $.turn.complete({ ...TURN, turnId: 't2' })
  expect((await paneOn($)).refresh).toBe('↻')
  await press($)
  expect(prompts).toEqual([REFRESH, REFRESH])
})

test('a double press sends one prompt, however close the presses', CLOSED, async ($, on) => {
  const { prompts } = host($, on, { ...REPO, board: JSON.stringify(BUSY) })
  await $.turn.complete(TURN)

  // At once, on one drawing.
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await Promise.all([ui.press({ key: 'refresh' }), ui.press({ key: 'refresh' })])
  expect(prompts).toEqual([REFRESH])

  // Once the first is in, before its turn has started, the drawing has
  // greyed it out: there is nothing to press a third time.
  expect(await ui.find({ type: 'Button', key: 'refresh' })).toBeUndefined()
  await ui.unmount()
  expect((await paneOn($)).refresh).toBe('off')
  expect(prompts).toEqual([REFRESH])
})

test('a press while a turn runs does nothing, and nothing is sent when it ends', CLOSED, async ($, on) => {
  const { prompts } = host($, on, { ...REPO, board: JSON.stringify(BUSY) })
  await $.turn.complete(TURN)

  // A pane drawn between turns is greyed out once the person's turn starts
  // (the engine starts it before their prompt is in): no button to press,
  // by key or `r`.
  const drawn = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await drawn.find({ type: 'Button', key: 'refresh' })).toBeDefined()
  await $.turn.start({ text: 'carry on', turnId: 't2' })
  await $.prompt.submit({ text: 'carry on', origin: TYPED } as never)
  expect(await drawn.find({ type: 'Button', key: 'refresh' })).toBeUndefined()
  await expect(drawn.press({ key: 'refresh' })).rejects.toThrow()
  await drawn.unmount()
  expect((await paneOn($)).refresh).toBe('off')

  // Nothing was queued: the turn ends and nothing goes.
  await $.turn.complete({ ...TURN, turnId: 't2' })
  expect(prompts).toEqual([{ text: 'carry on', origin: TYPED }])
  expect((await paneOn($)).refresh).toBe('↻')

  // A permission prompt waiting on the person mid-turn is not the turn's end.
  await $.turn.start({ text: 'go', turnId: 't4' })
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await $.session.state({ status: 'busy' } as never)
  expect((await paneOn($)).refresh).toBe('off')
  await $.turn.complete({ ...TURN, turnId: 't4' })
  expect((await paneOn($)).refresh).toBe('↻')

  // A press that lands as a turn starts, on the drawing from before it, sends
  // nothing either, then or once the turn ends.
  const late = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await Promise.all([$.turn.start({ text: 'go', turnId: 't3' }), late.press({ key: 'refresh' })])
  await late.unmount()
  await $.turn.complete({ ...TURN, turnId: 't3' })
  expect(prompts).toEqual([{ text: 'carry on', origin: TYPED }])
})

test('a subagent turn neither greys the refresh nor frees it', CLOSED, async ($, on) => {
  const { prompts } = host($, on, { ...REPO, board: JSON.stringify(BUSY) })
  await $.turn.complete(TURN)
  await $.turn.start({ text: 'x', turnId: 't2', agentId: 'a1' })
  expect((await paneOn($)).refresh).toBe('↻')

  await press($)
  await $.turn.complete({ ...TURN, turnId: 't2', agentId: 'a1' })
  expect((await paneOn($)).refresh).toBe('off')
  await expect(press($)).rejects.toThrow()
  expect(prompts).toEqual([REFRESH])
})

test('with no board yet the refresh is there, and a press says a board is asked for', CLOSED, async ($, on) => {
  const { clock, prompts } = host($, on, { ...REPO, board: undefined })
  await $.session.start(START)
  await clock.settle()
  expect((await paneOn($)).lines.at(-1)).toBe('No board: pulse writes one when asked for /pulse.')
  expect((await paneOn($)).refresh).toBe('refresh')

  await press($)
  expect(prompts).toEqual([REFRESH])
  expect((await paneOn($)).lines.at(-1)).toBe(ASKING)

  // The turn ends with no board: the pane says so, and the refresh is back.
  await $.turn.start({ text: REFRESH.text, turnId: 't2' })
  await $.turn.complete({ ...TURN, turnId: 't2' })
  expect((await paneOn($)).lines.at(-1)).toBe(MISSED)
  expect((await paneOn($)).refresh).toBe('refresh')
})

test('a send the session refuses frees the refresh, and a refusal once still sends once', CLOSED, async ($, on) => {
  const { clock, prompts, world } = host($, on, { ...REPO, board: undefined, isDeaf: true })
  await $.session.start(START)
  await clock.settle()

  await press($)
  expect(prompts).toEqual([])
  expect((await paneOn($)).lines.at(-1)).toBe(UNASKED)
  expect((await paneOn($)).refresh).toBe('refresh')

  // An engine that refuses a prompt with consent takes it without: one prompt,
  // and the press is done with it.
  world.isDeaf = false
  world.refusals = 1
  await press($)
  expect(prompts).toEqual([REFRESH])
  expect((await paneOn($)).refresh).toBe('off')
  await expect(press($)).rejects.toThrow()
  expect(prompts).toHaveLength(1)
})

test('a refresh is the person prompt: it closes the question, and the board printed back asks it again', CLOSED, async ($, on) => {
  const { says } = host($, on, { ...REPO, board: JSON.stringify(BUSY) })
  await $.turn.complete(TURN)
  expect((await paneOn($)).lines).toContain(QUESTION)

  await press($)
  expect((await paneOn($)).lines).not.toContain(QUESTION)

  // The model prints the board again, its question still open.
  await $.turn.start({ text: REFRESH.text, turnId: 't2' })
  await says(JSON.stringify({ ...BUSY, writtenAt: '2026-01-01T12:01:00Z' }))
  await $.turn.complete({ ...TURN, turnId: 't2' })
  expect((await paneOn($)).lines).toContain(QUESTION)
})

test('the refresh is not drawn minimized, in the all-chats view or as a widget', CLOSED, async ($, on) => {
  host($, on, { ...REPO, board: JSON.stringify(BUSY) })
  await $.turn.complete(TURN)
  await command($)
  expect((await paneOn($, { placement: 'widget' })).refresh).toBeUndefined()

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'all' })
  expect(await ui.find({ type: 'Button', key: 'refresh' })).toBeUndefined()
  await ui.press({ key: 'all' })
  expect(await ui.find({ type: 'Button', key: 'refresh' })).toBeDefined()
  await ui.press({ key: 'size' })
  expect(await ui.find({ type: 'Button', key: 'refresh' })).toBeUndefined()
  await ui.unmount()
})

test('an answer and a refresh pressed together send one prompt, and nothing is queued', CLOSED, async ($, on) => {
  const { prompts } = host($, on, { ...REPO, board: JSON.stringify(BUSY) })
  await $.turn.complete(TURN)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await Promise.all([ui.press({ key: 'refresh' }), ui.press({ key: 'answer-1' })])
  await ui.unmount()
  expect(prompts).toEqual([REFRESH])
  await $.turn.complete({ ...TURN, turnId: 't2' })
  expect(prompts).toEqual([REFRESH])
})

test("a refresh does nothing while /cockpit's own ask for a board is out", CLOSED, async ($, on) => {
  const { clock, prompts } = host($, on, { ...REPO, board: undefined })
  await $.session.start(START)
  await clock.settle()

  // The command asks once it has answered; a press before then sends nothing.
  await command($)
  await press($)
  await clock.settle()
  expect(prompts).toEqual([REFRESH])
})
