import { expect, test } from 'claude-code/testing'

import { END, command, rowOn } from './draw'
import { CLOSED, REPO, START, TURN, host } from './host'

// The pane opens on its own, once per chat, unless the `openPane` option is
// off. Invented names only: this repository is public.
const START_TURN = { text: 'go', turnId: 't2' } as const

const hide = async ($: Parameters<typeof command>[0]) => {
  for (const _ of [1, 2, 3]) if ((await command($)) === 'Cockpit hidden.') return
  throw new Error('the pane would not hide')
}

test('a session opens the pane at its start, asking for nothing', async ($, on) => {
  const { clock, panes, prompts, pulse } = host($, on, REPO)

  await $.session.start(START)
  await clock.settle()
  expect([...panes]).toEqual(['cockpit'])
  // The same state `/pulse --open` gives, so pulse prints its one line.
  expect(pulse().pane).toBe('full')
  expect(await rowOn($)).toBe('')
  // Opened on its own, it sends nothing the person did not send.
  expect(prompts).toEqual([])

  // The person's controls work as ever.
  expect(await command($)).toBe('Cockpit minimized. /cockpit hides it.')
  expect(pulse().pane).toBe('compact')
})

for (const agent of [undefined, 'orc:orchestrator', 'tester:helper']) {
  test(`a session run as ${agent ?? 'no agent'} opens it alike`, async ($, on) => {
    const { clock, panes, pulse } = host($, on, { ...REPO, ...(agent === undefined ? {} : { agent }) })
    await $.session.start(START)
    await clock.settle()
    expect([...panes]).toEqual(['cockpit'])
    expect(pulse().pane).toBe('full')
  })
}

test('with the openPane option off, no pane opens until the person asks', CLOSED, async ($, on) => {
  const { clock, panes, pulse, prompts } = host($, on, REPO)
  await $.session.start(START)
  await $.turn.start(START_TURN)
  await $.turn.complete({ ...TURN, turnId: 't2' })
  await clock.settle()
  expect([...panes]).toEqual([])
  expect(pulse().pane).toBe('closed')
  expect(await rowOn($)).toMatch(/^◆ lumen/)
  expect(prompts).toEqual([])
})

test('a pane the person closed stays closed for that chat', async ($, on) => {
  const { clock, panes, pulse } = host($, on, REPO)
  await $.session.start(START)
  await clock.settle()

  // Hidden by the command.
  await hide($)
  for (const _ of [1, 2]) {
    await $.turn.start(START_TURN)
    await $.turn.complete({ ...TURN, turnId: 't2' })
  }
  // Nor does a reload of this mod bring it back.
  await $.session.start(START)
  await clock.settle()
  expect([...panes]).toEqual([])
  expect(pulse().pane).toBe('closed')
  expect(await rowOn($)).toMatch(/^◆ lumen/)
})

test('a pane closed by its own mark stays closed too', async ($, on) => {
  const { clock, panes, pulse } = host($, on, REPO)
  await $.session.start(START)
  await clock.settle()

  // Gone from the engine's list, as the person's close leaves it.
  panes.clear()
  await $.turn.start(START_TURN)
  await $.turn.complete({ ...TURN, turnId: 't2' })
  await clock.settle()
  expect([...panes]).toEqual([])
  expect(pulse().pane).toBe('closed')
})

test('a new chat gets its pane again', async ($, on) => {
  const { clock, panes, pulse, world } = host($, on, REPO)
  await $.session.start(START)
  await clock.settle()
  await hide($)

  await $.session.end({ ...END, reason: 'clear' })
  world.sessionId = 's-0002'
  await $.session.start(START)
  await $.turn.start(START_TURN)
  await clock.settle()
  expect([...panes]).toEqual(['cockpit'])
  expect(pulse('s-0002').pane).toBe('full')
})

test('a pane nothing draws at the start is shown once a surface draws it', async ($, on) => {
  const { clock, panes, pulse, world } = host($, on, { ...REPO, unplaced: 'no-surface' })
  await $.session.start(START)
  await clock.settle()
  // Open in the engine, but on no screen: the record says so, and the row stays.
  expect([...panes]).toEqual(['cockpit'])
  expect(pulse().pane).toBe('closed')
  expect(await rowOn($)).toMatch(/^◆ lumen/)

  delete world.unplaced
  await $.turn.start(START_TURN)
  await clock.settle()
  expect(pulse().pane).toBe('full')
  expect(await rowOn($)).toBe('')
})
