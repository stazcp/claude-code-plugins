import { expect, test } from 'claude-code/testing'

import { BUSY, RUN, paneOn, rowOn } from './draw'
import type { Engine } from './draw'
import { CLOSED, REPO, START, TURN, host } from './host'

// `/pulse` with one of the pane's flags works the pane here and now, with no
// skill run and no model turn; anything else goes on to the skill. Invented
// names only: this repository is public.
const SKILL_RAN = 'the pulse skill ran'
const ASKING = {
  ...BUSY,
  needsYou: { question: 'Ship filters behind a flag?', answers: ['Yes, behind a flag', 'no'] },
}

/** `/pulse` with whatever follows it, as the engine names the skill's command. */
const pulseCommand = ($: Engine, args = '') =>
  $.command.run({ command: 'pulse:pulse', args, ...RUN }).then(ran => ran.text)

/** Stands in for the skill beneath this mod: what runs when the mod passes the command on. */
const skill = (on: Parameters<typeof host>[1]) => {
  const ran: string[] = []
  on('command.run', { command: 'pulse:pulse' }, (_, e) => {
    ran.push(e.args)

    return { text: SKILL_RAN }
  })

  return ran
}

test('/pulse alone, -r, --refresh and words go on to the skill', CLOSED, async ($, on) => {
  const ran = skill(on)
  const { panes, prompts } = host($, on, REPO)
  await $.session.start(START)
  for (const args of ['', '-r', '--refresh', 'for the search work', '--bogus']) {
    expect(await pulseCommand($, args)).toBe(SKILL_RAN)
  }
  expect(ran).toEqual(['', '-r', '--refresh', 'for the search work', '--bogus'])
  expect([...panes]).toEqual([])
  expect(prompts).toEqual([])
})

test('--open, --min and --hide work the pane, with no skill run and nothing sent', CLOSED, async ($, on) => {
  const ran = skill(on)
  const { panes, prompts, pulse } = host($, on, REPO)
  await $.session.start(START)
  await $.turn.complete(TURN)

  expect(await pulseCommand($, '--open')).toBe('Cockpit shown.')
  expect([...panes]).toEqual(['cockpit'])
  expect(pulse().pane).toBe('full')
  expect(await rowOn($)).toBe('')
  expect(await pulseCommand($, '--open')).toBe('Cockpit already open.')

  expect(await pulseCommand($, '--min')).toBe('Cockpit minimized. /pulse --open shows it whole, /pulse --hide hides it.')
  expect(pulse().pane).toBe('compact')
  expect(await pulseCommand($, '--minimize')).toBe('Cockpit already minimized.')
  expect(await pulseCommand($, '--open')).toBe('Cockpit shown.')
  expect(pulse().pane).toBe('full')

  expect(await pulseCommand($, '--hide')).toBe('Cockpit hidden. /pulse --open shows it.')
  expect([...panes]).toEqual([])
  expect(pulse().pane).toBe('closed')
  expect(await rowOn($)).toMatch(/^◆ lumen/)
  expect(await pulseCommand($, '--hide')).toBe('Cockpit is not shown. /pulse --open shows it.')

  // Minimizing a hidden pane opens it minimized.
  expect(await pulseCommand($, '--MIN')).toBe('Cockpit minimized. /pulse --open shows it whole, /pulse --hide hides it.')
  expect(pulse().pane).toBe('compact')

  expect(ran).toEqual([])
  expect(prompts).toEqual([])
})

test('--open on a chat with no board asks the model for none', CLOSED, async ($, on) => {
  skill(on)
  const { prompts, clock } = host($, on, { ...REPO, board: undefined })
  await $.session.start(START)
  await $.turn.complete(TURN)
  expect(await pulseCommand($, '--open')).toBe('Cockpit shown. /pulse prints a board into it.')
  await clock.settle()
  expect(prompts).toEqual([])
})

test('a flag with words after it is told how the flags go', CLOSED, async ($, on) => {
  const ran = skill(on)
  const { panes } = host($, on, REPO)
  await $.session.start(START)
  const usage =
    'Usage: /pulse --open, --min, --hide, --all, --answer <number or answer>, --switch <number or chat id>, --tab <number or chat id>, --copy <number or chat id>, --new, or --handoff; /pulse alone prints the board.'
  expect(await pulseCommand($, '--hide now')).toBe(usage)
  expect(await pulseCommand($, '--answer')).toBe(usage)
  expect([...panes]).toEqual([])
  expect(ran).toEqual([])
})

test('--all shows every chat in the pane, and again goes back', CLOSED, async ($, on) => {
  skill(on)
  const { panes } = host($, on, REPO)
  await $.session.start(START)
  await $.turn.complete(TURN)

  expect(await pulseCommand($, '--all')).toBe('Cockpit shows every chat. /pulse --all again for this one.')
  expect([...panes]).toEqual(['cockpit'])
  expect((await paneOn($, { bodyColumns: 100 })).all).toBe('this chat')
  expect(await pulseCommand($, '--all')).toBe("Cockpit shows this chat's board.")
  // Its own button says it can go to every chat again, in the room it has.
  expect((await paneOn($)).all).toMatch(/^all/)
})

test('--answer sends an offered answer as the person, once the command has answered', CLOSED, async ($, on) => {
  const ran = skill(on)
  const { clock, prompts } = host($, on, { ...REPO, board: JSON.stringify(ASKING) })
  await $.session.start(START)
  await $.turn.complete(TURN)

  expect(await pulseCommand($, '--answer maybe')).toBe(
    'Not an answer the board offers. It offers: 1: Yes, behind a flag, 2: no.',
  )
  expect(await pulseCommand($, '--answer 2')).toBe('sending: no')
  await clock.settle()
  expect(prompts).toEqual([{ text: 'no', origin: { kind: 'plugin', name: 'pulse', asUser: true } }])
  expect(ran).toEqual([])
})

test("a flag the person typed does not close the board's question", CLOSED, async ($, on) => {
  skill(on)
  const { clock } = host($, on, { ...REPO, board: JSON.stringify(ASKING) })
  await $.session.start(START)
  await $.turn.complete(TURN)
  expect(await rowOn($)).toMatch(/needs you: Ship filters/)

  await $.prompt.submit({
    text: '/pulse --min',
    command: { name: 'pulse:pulse', args: '--min' },
    origin: { kind: 'composer' },
    wait: false,
  } as never)
  await clock.settle()
  // Minimized, the row is back, question and all.
  expect(await rowOn($)).toMatch(/needs you: Ship filters/)
})

test('on a Claude Code older than 2.1.332 the cockpit stays off, and the flags go to the skill', async ($, on) => {
  const ran = skill(on)
  const { asked, clock, commands, panes, pulse } = host($, on, { ...REPO, engine: '2.1.331' })
  await $.session.start(START)
  // A turn's start is where a pane no surface drew is shown: none here either.
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(TURN)
  await clock.settle()
  expect(await pulseCommand($, '--open')).toBe(SKILL_RAN)
  expect(await pulseCommand($, '--handoff')).toBe(SKILL_RAN)
  expect(ran).toEqual(['--open', '--handoff'])
  expect(commands).toEqual([])
  expect([...panes]).toEqual([])
  expect(await rowOn($)).toBe('')
  expect(pulse()).toBeUndefined()
  // A subagent's tool call is not looked into either: nothing is run for it.
  await $.tool.call({ tool: 'Bash', command: 'make test', agentId: 'a1' } as never)
  await clock.settle()
  expect([asked('git'), asked('gh'), asked('ls'), asked('id')]).toEqual([0, 0, 0, 0])
})
