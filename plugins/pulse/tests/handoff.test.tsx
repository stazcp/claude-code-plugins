import { expect, test } from 'claude-code/testing'

import { notePathOf, noteIn, seed, starterOf } from '../hooks/handoff'
import { bandOf } from '../hooks/lines'
import { PANE, RUN, paneOn } from './draw'
import type { Engine } from './draw'
import { CLOSED, HOME, LOADED, REPO, SESSION, START, TURN, host } from './host'

// The handoff: `h` in the pane, or `/pulse --handoff`, has the model write
// this chat's note in the turn the skill runs, saves it, and starts a new
// chat here with a starter prompt that points to it. Invented names only:
// this repository is public.

const NOTE_PATH = `${HOME}/.claude/pulse/handoff/${SESSION}.md`
const NOTE = [
  '# Handoff: Search rework',
  '',
  '## Done',
  '- Search ranks by recency, tests pass (40)',
  '',
  '## Open',
  '- Results ignore the locale',
  '',
  '## Decisions',
  '- Locale fix goes in a follow-up',
  '',
  '## State',
  '- /work/lumen/.git/run-ledger.json: the run ledger',
  '',
  '## Next',
  'Raise the PR for Search.',
].join('\n')

type On = Parameters<typeof host>[1]

/** A chat whose skill runs are taken by the test: what the skill was run with, in order. */
const seeded = ($: Engine, on: On, more: Parameters<typeof host>[2] = {}) => {
  const made = host($, on, { ...REPO, agents: [], ...more })
  const skill: string[] = []
  on('command.run', { command: 'pulse:pulse' }, (_, e) => {
    skill.push(e.args)

    return { text: '' }
  })

  return { ...made, skill }
}

/** `/pulse` with whatever follows it. */
const pulse = ($: Engine, args: string) => $.command.run({ command: 'pulse:pulse', args, ...RUN }).then(ran => ran.text)

/** The pane beside the transcript, wide enough for every control at its full length. */
const mounted = async ($: Engine) => {
  await pulse($, '--open')

  return $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 160 }, surface: 'terminal' })
}

/** The skill's run for the note, as the session takes it in: a prompt that runs the command. */
const submitted = ($: Engine) =>
  $.prompt.submit({
    text: '/pulse:pulse --handoff-note',
    command: { name: 'pulse:pulse', args: '--handoff-note' },
    origin: { kind: 'plugin', name: 'pulse' },
  } as never)

/** The turn the skill's run starts, ending with `answer`. */
const written = async ($: Engine, answer: string, more: { reason?: 'aborted'; isAborted?: true } = {}) => {
  await submitted($)
  await $.turn.start({ text: '/pulse --handoff-note', turnId: 'th' })
  await $.turn.complete({ ...TURN, turnId: 'th', answer, ...more } as never)
}

test('a note is kept per chat under pulse’s own folder, and none for an id unfit for a file name', () => {
  expect(notePathOf(HOME, SESSION)).toBe(NOTE_PATH)
  expect(notePathOf(`${HOME}/`, SESSION)).toBe(NOTE_PATH)
  expect(notePathOf(HOME, '../x')).toBeUndefined()
  expect(notePathOf(undefined, SESSION)).toBeUndefined()
  expect(notePathOf('home', SESSION)).toBeUndefined()
})

test('the note is the answer from its heading on, and none without a next step', () => {
  expect(noteIn(NOTE)).toBe(`${NOTE}\n`)
  // A line before the heading, or a fence around the note, is not the note's.
  expect(noteIn(`Here it is.\n\n${NOTE}`)).toBe(`${NOTE}\n`)
  expect(noteIn(`\`\`\`markdown\n${NOTE}\n\`\`\`\n`)).toBe(`${NOTE}\n`)
  expect(noteIn('All done.')).toBeUndefined()
  expect(noteIn('')).toBeUndefined()
  expect(noteIn(undefined)).toBeUndefined()
  expect(noteIn(NOTE.replace('## Next\nRaise the PR for Search.', '## Next\n'))).toBeUndefined()
  expect(noteIn(NOTE.replace('## Next', '## Later'))).toBeUndefined()
  expect(noteIn(NOTE.replace('Raise the PR for Search.', '- none'))).toBeUndefined()
})

test('the starter is the template with the note’s path in it, the default where none is set', () => {
  expect(starterOf(undefined, NOTE_PATH)).toBe(`Continue from ${NOTE_PATH}`)
  expect(starterOf('  ', NOTE_PATH)).toBe(`Continue from ${NOTE_PATH}`)
  expect(starterOf('/go Continue from {note}', NOTE_PATH)).toBe(`/go Continue from ${NOTE_PATH}`)
  expect(starterOf('/go', NOTE_PATH)).toBe(`/go ${NOTE_PATH}`)
})

test('the band’s handoff control shortens with the others, and is left out where they are', () => {
  const head = { spans: [{ text: '◆ lumen  Search rework' }], isHead: true as const }
  expect(bandOf(head, 120, true, true, true, true)).toMatchObject({ handoff: 'full', control: 'full' })
  expect(bandOf(head, 60, true, true, true, true)).toMatchObject({ handoff: 'short', control: 'short' })
  expect(bandOf(head, 30, false, true, true, true)).toMatchObject({ handoff: 'none' })
  expect(bandOf(head, 120, true, true, true)).toMatchObject({ handoff: 'none' })
})

test('h asks the skill for the note, saves it, then starts a new chat here', CLOSED, async ($, on) => {
  const { clock, loads, writes, skill, toasts } = seeded($, on)
  await $.session.start(START)
  const ui = await mounted($)
  expect((await ui.find({ type: 'Button', key: 'handoff' }))?.props).toMatchObject({ label: 'handoff', hotkey: 'h' })
  await ui.press({ key: 'handoff' })
  await clock.settle()
  // The skill is run as pulse's own, with the flag that has its turn write the note.
  expect(skill).toEqual(['--handoff-note'])
  expect(toasts).toContain('Writing the handoff note…')
  expect(loads).toEqual([])

  await written($, NOTE)
  await clock.settle()
  expect(writes.get(NOTE_PATH)).toBe(`${NOTE}\n`)
  expect(writes.has(`${NOTE_PATH}.tmp`)).toBe(false)
  // A clear: the kit has no swap, so the load is taken by the test, and the note stays where it is said to be.
  expect(loads).toEqual([{ messages: [] }])
  expect(toasts.at(-1)).toBe(`Not handed off: ${LOADED}. The note is at ${NOTE_PATH}.`)
  await ui.unmount()
})

test('/pulse --handoff goes once the command has answered, and a second one waits for the first', CLOSED, async ($, on) => {
  const { clock, loads, skill, writes } = seeded($, on)
  await $.session.start(START)
  expect(await pulse($, '--handoff')).toBe('Writing the handoff note…')
  expect(skill).toEqual([])
  await clock.settle()
  expect(skill).toEqual(['--handoff-note'])
  expect(await pulse($, '--handoff')).toBe('A handoff is under way: its note is being written.')
  expect(await pulse($, '--handoff now')).toMatch(/^Usage: /)
  // Words the model put before the note are not the note's.
  await written($, `Checked the ledger.\n\n${NOTE}`)
  await clock.settle()
  expect(writes.get(NOTE_PATH)).toBe(`${NOTE}\n`)
  expect(loads).toEqual([{ messages: [] }])
})

test('the starter goes in an empty prompt box, else on the clipboard, else is shown', async () => {
  // The prompt box as a session has it: a draft, and whether a fill lands.
  const box = { draft: '', isRefused: false, filled: [] as string[] }
  const fake = {
    prompt: {
      read: async () => ({ text: box.draft, cursor: box.draft.length }),
      fill: async ({ text }: { text: string }) => (box.isRefused ? { isFilled: false, text: box.draft } : (box.filled.push(text), { isFilled: true, text })),
    },
  }
  const copies: string[] = []
  let canCopy = true
  const copy = async (text: string) => (copies.push(text), canCopy)
  const starter = starterOf('/go Continue from {note}', NOTE_PATH)
  expect(await seed(fake as never, starter, copy)).toBe('filled')
  expect(box.filled).toEqual([`/go Continue from ${NOTE_PATH}`])
  expect(copies).toEqual([])
  // A draft the person typed meanwhile is never written over: the starter is copied.
  box.draft = 'half a thought'
  expect(await seed(fake as never, starter, copy)).toBe('copied')
  expect(box.filled).toHaveLength(1)
  box.draft = ''
  box.isRefused = true
  expect(await seed(fake as never, starter, copy)).toBe('copied')
  expect(copies).toEqual([starter, starter])
  canCopy = false
  expect(await seed(fake as never, starter, copy)).toBe('shown')
})

test('no note, an empty one or a turn cut short leaves this chat as it is', CLOSED, async ($, on) => {
  const { clock, loads, writes, toasts } = seeded($, on)
  await $.session.start(START)

  await pulse($, '--handoff')
  await clock.settle()
  await written($, 'I could not work out where things stand.')
  await clock.settle()
  expect(toasts.at(-1)).toBe('No handoff note came back: still here.')

  await pulse($, '--handoff')
  await clock.settle()
  await written($, '')
  await clock.settle()
  expect(toasts.at(-1)).toBe('No handoff note came back: still here.')

  await pulse($, '--handoff')
  await clock.settle()
  await written($, NOTE, { reason: 'aborted', isAborted: true })
  await clock.settle()
  expect(toasts.at(-1)).toBe('Handoff stopped: its turn ended before the note (aborted). Still here.')

  expect(writes.has(NOTE_PATH)).toBe(false)
  expect(loads).toEqual([])
})

test('a note the disk does not take starts no new chat', CLOSED, async ($, on) => {
  const { clock, loads, world, toasts } = seeded($, on)
  await $.session.start(START)
  await pulse($, '--handoff')
  await clock.settle()
  world.isReadOnly = true
  await written($, NOTE)
  await clock.settle()
  expect(loads).toEqual([])
  expect(toasts.at(-1)).toBe(`Could not save the handoff note to ${NOTE_PATH}: still here.`)
})

test('with work running here it asks first, and a yes asks for the note; nothing more may start meanwhile', CLOSED, async ($, on) => {
  const { clock, loads, skill, world, toasts } = seeded($, on, { agents: ['running'] })
  await $.session.start(START)
  expect(await pulse($, '--handoff')).toBe(
    'Write a handoff note and start a new chat here? This chat has 1 subagent running; leaving it may stop them.\nPress y in the pane, or run the same command again, to go ahead; n leaves things as they are.',
  )
  await clock.settle()
  expect(skill).toEqual([])
  // `y` in the pane is the yes.
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 160 }, surface: 'terminal' })
  await ui.press({ key: 'switch-yes' })
  await clock.settle()
  await ui.unmount()
  expect(skill).toEqual(['--handoff-note'])

  // A second subagent started while the note was written: this chat stays.
  world.agents = ['running', 'running']
  await written($, NOTE)
  await clock.settle()
  expect(loads).toEqual([])
  expect(toasts.at(-1)).toBe(`2 subagents running here now: still here. The note is at ${NOTE_PATH}. /pulse --handoff asks again.`)
})

test('a turn a notice starts before the skill’s run is not the note’s, and a note’s turn holds off another handoff only while it runs', CLOSED, async ($, on) => {
  const { clock, loads, toasts, writes } = seeded($, on)
  await $.session.start(START)
  await pulse($, '--handoff')
  await clock.settle()
  // A background task's notice starts a turn first: it is not the note's.
  await $.turn.start({ text: '', turnId: 'tn' })
  await $.turn.complete({ ...TURN, turnId: 'tn', answer: 'The shell finished.' })
  await clock.settle()
  expect(toasts.at(-1)).toBe('Writing the handoff note…')
  // The note's own turn, while it runs, holds off a second handoff.
  await submitted($)
  await $.turn.start({ text: '/pulse --handoff-note', turnId: 'th' })
  expect(await pulse($, '--handoff')).toBe('A handoff is under way: its note is being written.')
  await $.turn.complete({ ...TURN, turnId: 'th', answer: NOTE })
  await clock.settle()
  expect(writes.get(NOTE_PATH)).toBe(`${NOTE}\n`)
  expect(loads).toEqual([{ messages: [] }])
})

test('an agent that starts as another ends while the note is written keeps this chat', CLOSED, async ($, on) => {
  const { clock, loads, world, toasts } = seeded($, on, { agents: [{ id: 'a1', status: 'running' }] })
  await $.session.start(START)
  await pulse($, '--handoff')
  await pulse($, '--handoff')
  await clock.settle()
  world.agents = [{ id: 'a2', status: 'running' }]
  await written($, NOTE)
  await clock.settle()
  expect(loads).toEqual([])
  expect(toasts.at(-1)).toBe(`1 subagent running here now: still here. The note is at ${NOTE_PATH}. /pulse --handoff asks again.`)
})

test('a workflow run out at the yes that learns its run id meanwhile is not new work', CLOSED, async ($, on) => {
  const { clock, loads, world, toasts } = seeded($, on, { workflow: { status: 'async_launched', taskId: 'task-1', workflowName: 'review-changes' } })
  await $.session.start(START)
  await $.tool.call({ tool: 'Workflow', name: 'review-changes', tool_use_id: 'tu-wf' } as never)
  expect(await pulse($, '--handoff')).toMatch(/^Write a handoff note and start a new chat here\? This chat has 1 workflow run running/)
  await pulse($, '--handoff')
  await clock.settle()
  // The run's first agent names its run id: the same run, now known by two ids.
  await $.agent.spawn({
    tool_use_id: 'tu-wf',
    prompt: 'p',
    description: 'd',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    background: true,
    fork: false,
    workflow: { runId: 'wf_1', agentIndex: 1 },
  } as never)
  world.agents = []
  await written($, NOTE)
  await clock.settle()
  expect(loads).toEqual([{ messages: [] }])
  expect(toasts.at(-1)).toBe(`Not handed off: ${LOADED}. The note is at ${NOTE_PATH}.`)
})

test('the command again is the yes to a handoff’s question, and says what it does now', CLOSED, async ($, on) => {
  const { clock, skill } = seeded($, on, { agents: ['running'] })
  await $.session.start(START)
  await pulse($, '--handoff')
  expect(await pulse($, '--handoff')).toBe('Going ahead: Writing the handoff note…')
  expect(skill).toEqual([])
  await clock.settle()
  expect(skill).toEqual(['--handoff-note'])
})

test('a load the engine refuses leaves the note, and says where it is', CLOSED, async ($, on) => {
  const { clock, loads, writes, toasts } = seeded($, on)
  await $.session.start(START)
  await pulse($, '--handoff')
  await clock.settle()
  await written($, NOTE)
  await clock.settle()
  expect(loads).toEqual([{ messages: [] }])
  expect(writes.get(NOTE_PATH)).toBe(`${NOTE}\n`)
  expect(toasts.at(-1)).toBe(`Not handed off: ${LOADED}. The note is at ${NOTE_PATH}.`)
})

test('a turn that is not the note’s neither saves a note nor starts a chat', CLOSED, async ($, on) => {
  const { clock, loads, writes } = seeded($, on)
  await $.session.start(START)
  await $.turn.complete({ ...TURN, answer: NOTE })
  await clock.settle()
  expect(writes.has(NOTE_PATH)).toBe(false)
  expect(loads).toEqual([])
  // Asked for, but more than two minutes before any turn started: that turn is not the note's.
  await pulse($, '--handoff')
  await clock.settle()
  await clock.advance(3 * 60_000)
  await written($, NOTE)
  await clock.settle()
  expect(loads).toEqual([])
  expect((await paneOn($)).lines.length).toBeGreaterThan(0)
})
