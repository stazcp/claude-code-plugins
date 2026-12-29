import { expect, test } from 'claude-code/testing'

import { BOARD, CLOSED, EVENTS, HOME, NOON, PR, REPO, START, STATUS, TURN, host } from './host'

// The chat's events: facts with their times, one JSON object a line beside
// its record, for a reader's history. Invented names only: this repository
// is public.

const USAGE = { startedAt: NOON - 60_000, context: { tokens: 50_000, window: 200_000, percent: 25 }, cost: { usd: 1.5 } }
const SNAPSHOT = {
  contextPercent: 25,
  contextTokens: 50_000,
  contextWindow: 200_000,
  costUsd: 1.5,
  since: '2026-01-01T11:59:00.000Z',
}
const PERSON = { origin: { kind: 'composer' }, wait: false } as const
const URL = 'https://github.com/acme/lumen/pull/13'
const TRANSCRIPT = [{ role: 'user', text: 'go', toolUses: [] }]

/** An Agent call's spawn, not a workflow's: the engine answers `sa-1`. */
const SPAWN = {
  tool_use_id: 'tu-1',
  prompt: 'p',
  description: 'fix the flaky test',
  subagentType: 'orc:tier-strong',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'claude-parent',
  background: true,
  fork: false,
} as never

test('each main turn has its start and end, with the usage as it stood', CLOSED, async ($, on) => {
  const { clock, events } = host($, on, { ...REPO, usage: USAGE })
  await $.session.start(START)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await clock.advance(2_000)
  await $.turn.complete({ ...TURN, durationMs: 2_000 })
  await clock.settle()

  const turns = () => events().filter(one => String(one.type).startsWith('turn.'))
  expect(turns()).toEqual([
    { v: 1, at: '2026-01-01T12:00:00.000Z', type: 'turn.start', usage: SNAPSHOT },
    { v: 1, at: '2026-01-01T12:00:02.000Z', type: 'turn.end', reason: 'answer', durationMs: 2_000, usage: SNAPSHOT },
  ])
  // A subagent's turn is not the chat's.
  await $.turn.start({ text: 'p', turnId: 't2', agentId: 'x1' })
  await $.turn.complete({ ...TURN, agentId: 'x1' })
  await clock.settle()
  expect(turns()).toHaveLength(2)
})

test('a question is asked when the board asks it, and answered by the person’s next prompt', CLOSED, async ($, on) => {
  const { clock, events } = host($, on, REPO)
  await $.session.start(START)
  await $.turn.complete(TURN)
  await clock.settle()
  const asked = events().filter(one => String(one.type).startsWith('question.'))
  expect(asked).toEqual([{ v: 1, at: '2026-01-01T12:00:00.000Z', type: 'question.asked', question: BOARD.needsYou.question }])

  // Written again with the same question: still the one ask.
  await $.turn.complete(TURN)
  await clock.advance(1_000)
  await $.prompt.submit({ text: 'here', ...PERSON } as never)
  await clock.settle()
  expect(events().filter(one => String(one.type).startsWith('question.'))).toEqual([
    asked[0],
    { v: 1, at: '2026-01-01T12:00:01.000Z', type: 'question.answered', question: BOARD.needsYou.question },
  ])
})

test('a prompt that lands while the record is being written answers the question once, and asks it no more', CLOSED, async ($, on) => {
  const { clock, events, world } = host($, on, REPO)
  await $.session.start(START)
  await $.turn.complete(TURN)
  await clock.settle()

  // A write that has read the board, its question still open, and is slow to finish.
  world.grepMs = 2_000
  const writing = $.turn.complete(TURN)
  await clock.advance(1_000)
  await $.prompt.submit({ text: 'here', ...PERSON } as never)
  await clock.advance(2_000)
  await writing
  world.grepMs = undefined
  await clock.advance(1_000)
  await $.prompt.submit({ text: 'and now this', ...PERSON } as never)
  await clock.settle()

  expect(events().filter(one => String(one.type).startsWith('question.')).map(one => one.type)).toEqual([
    'question.asked',
    'question.answered',
  ])
})

test('an agent has its start and its end: type, model, outcome and cost', CLOSED, async ($, on) => {
  const { clock, events, world } = host($, on, REPO)
  await $.session.start(START)
  await $.agent.spawn(SPAWN)
  world.agents = [{ id: 'sa-1', status: 'completed', type: 'orc:tier-strong', model: 'claude-strong', cost: { usd: 0.42 } }]
  await clock.advance(3_000)
  await $.turn.complete({ ...TURN, agentId: 'sa-1', durationMs: 3_000, answer: 'Tried twice.\nSTUCK: the fixture is gone' })
  await clock.settle()

  expect(events().filter(one => String(one.type).startsWith('agent.'))).toEqual([
    {
      v: 1,
      at: '2026-01-01T12:00:00.000Z',
      type: 'agent.start',
      id: 'sa-1',
      agentType: 'orc:tier-strong',
      description: 'fix the flaky test',
      model: 'claude-test',
    },
    {
      v: 1,
      at: '2026-01-01T12:00:03.000Z',
      type: 'agent.end',
      id: 'sa-1',
      agentType: 'orc:tier-strong',
      model: 'claude-strong',
      outcome: 'STUCK',
      costUsd: 0.42,
      durationMs: 3_000,
    },
  ])
})

test('an agent woken again runs on untold: one start, one end', CLOSED, async ($, on) => {
  const { clock, events } = host($, on, REPO)
  await $.session.start(START)
  await $.agent.spawn(SPAWN)
  await $.turn.complete({ ...TURN, agentId: 'sa-1' })
  // A message wakes it: the engine raises the spawn again, as a resume of the same id.
  await $.agent.spawn({ ...(SPAWN as object), resume: { agentId: 'sa-1' } } as never)
  await $.turn.complete({ ...TURN, agentId: 'sa-1' })
  await clock.settle()
  expect(events().filter(one => String(one.type).startsWith('agent.')).map(one => one.type)).toEqual([
    'agent.start',
    'agent.end',
  ])
})

test('an agent another agent spawned names its parent', CLOSED, async ($, on) => {
  const { clock, events } = host($, on, REPO)
  await $.session.start(START)
  await $.agent.spawn({ ...(SPAWN as object), parentAgentId: 'sa-0' } as never)
  await clock.settle()
  expect(events().find(one => one.type === 'agent.start')?.parentId).toBe('sa-0')
})

test('events are written in the order they happened, whatever each waits on', CLOSED, async ($, on) => {
  const { clock, events, world } = host($, on, { ...REPO, usage: USAGE })
  await $.session.start(START)
  await $.agent.spawn(SPAWN)
  // The agent's end waits on a slow agent list; the turn's start, told after it, waits on nothing.
  world.listMs = 1_000
  await $.turn.complete({ ...TURN, agentId: 'sa-1' })
  const starting = $.turn.start({ text: 'go', turnId: 't2' })
  await clock.advance(5_000)
  await starting
  await clock.settle()
  expect(events().map(one => one.type).filter(type => type !== 'question.asked')).toEqual([
    'agent.start',
    'agent.end',
    'turn.start',
  ])
})

test('a workflow agent carries its run; a loop pulse never saw start has no end', CLOSED, async ($, on) => {
  const { clock, events } = host($, on, REPO)
  await $.session.start(START)
  await $.agent.spawn({ ...(SPAWN as object), workflow: { runId: 'wf_1', agentIndex: 2 } } as never)
  await $.turn.complete({ ...TURN, agentId: 'wa-2', reason: 'error' })
  // The engine's own fork (a compaction, say): no agent of the chat's.
  await $.turn.complete({ ...TURN, agentId: 'fork-9' })
  await clock.settle()

  const agents = events().filter(one => String(one.type).startsWith('agent.'))
  expect(agents.map(one => [one.type, one.id, one.runId, one.index, one.outcome])).toEqual([
    ['agent.start', 'wa-2', 'wf_1', 2, undefined],
    ['agent.end', 'wa-2', 'wf_1', 2, 'failed'],
  ])
})

test('a PR is opened when gh pr create prints it, and merged when gh first says so', CLOSED, async ($, on) => {
  const { clock, events, world } = host($, on, REPO)
  await $.session.start(START)
  world.stdout = `Creating pull request\n${URL}\n`
  await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill', agentId: 'a1' } as never)
  await $.turn.complete(TURN)
  await clock.settle()

  // The branch's PR, open when first seen, then merged.
  world.pr = JSON.stringify({ ...PR, state: 'MERGED' })
  await clock.advance(61_000)
  await $.turn.complete(TURN)
  await clock.settle()
  await clock.advance(61_000)
  await $.turn.complete(TURN)
  await clock.settle()

  expect(events().filter(one => String(one.type).startsWith('pr.'))).toEqual([
    { v: 1, at: '2026-01-01T12:00:00.000Z', type: 'pr.opened', url: URL },
    { v: 1, at: '2026-01-01T12:01:01.000Z', type: 'pr.merged', url: PR.url },
  ])
})

test('a PR first seen merged was not merged here', CLOSED, async ($, on) => {
  const { clock, events } = host($, on, { ...REPO, pr: JSON.stringify({ ...PR, state: 'MERGED' }) })
  await $.session.start(START)
  await $.turn.complete(TURN)
  await clock.settle()
  expect(events().filter(one => String(one.type).startsWith('pr.'))).toEqual([])
})

test('a compaction of the conversation says how full the context was before it', CLOSED, async ($, on) => {
  const { clock, events } = host($, on, { ...REPO, usage: USAGE })
  await $.session.start(START)
  await $.session.compact({ trigger: 'manual', messages: TRANSCRIPT } as never)
  // A subagent's own, and one computed ahead of time, are not the chat's.
  await $.session.compact({ trigger: 'auto', messages: TRANSCRIPT, agentId: 'a1' } as never)
  await $.session.compact({ trigger: 'precompute', messages: TRANSCRIPT } as never)
  await clock.settle()

  expect(events().filter(one => one.type === 'compact')).toEqual([
    {
      v: 1,
      at: '2026-01-01T12:00:00.000Z',
      type: 'compact',
      trigger: 'manual',
      contextPercent: 25,
      tokensBefore: 150_000,
      tokensAfter: 20_000,
    },
  ])
})

test('past about 1 MB the file keeps its newest half, cut at a line', CLOSED, async ($, on) => {
  const old = (i: number) => JSON.stringify({ v: 1, at: '2025-12-31T00:00:00.000Z', type: 'turn.start', pad: `${i}`.padEnd(90, 'x') })
  const lines = Array.from({ length: 10_500 }, (_, i) => old(i))
  const { clock, events, writes } = host($, on, REPO)
  writes.set(EVENTS, `${lines.join('\n')}\n`)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await clock.settle()

  const text = writes.get(EVENTS) ?? ''
  expect(text.length).toBeLessThanOrEqual(500_000)
  expect(text.length).toBeGreaterThan(450_000)
  // Every line whole, the newest last.
  const kept = events()
  expect(kept.at(-1)?.type).toBe('turn.start')
  expect(kept.at(-1)?.at).toBe('2026-01-01T12:00:00.000Z')
  expect(kept.at(-2)).toEqual(JSON.parse(old(10_499)))
})

test('a write cut off partway loses only what it was adding, never the history before it', CLOSED, async ($, on) => {
  const { clock, events, world, writes } = host($, on, { status: STATUS })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await clock.settle()
  world.isCut = true
  await $.turn.complete(TURN)
  await clock.settle()
  await $.turn.start({ text: 'again', turnId: 't2' })
  await clock.settle()

  // Every line whole: the cut write is gone, the first turn's start kept.
  expect(events().map(one => one.type)).toEqual(['turn.start', 'turn.start'])
  expect([...writes.keys()].filter(path => path.includes('.events.jsonl'))).toEqual([EVENTS])
})

test('an engine with no rename writes the events file in place', CLOSED, async ($, on) => {
  const { clock, events } = host($, on, { status: STATUS, isRenameless: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(TURN)
  await clock.settle()
  expect(events().map(one => one.type)).toEqual(['turn.start', 'turn.end'])
})

test('a turn never waits on an events write', CLOSED, async ($, on) => {
  const { events } = host($, on, { ...REPO, eventsMs: 60_000 })
  // The clock is never moved on: a turn that waited on the write would never return.
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(TURN)
  expect(events()).toEqual([])
})

test('a hosted session keeps no events', CLOSED, async ($, on) => {
  const { clock, writes } = host($, on, { ...REPO, isHosted: true })
  await $.session.start(START)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(TURN)
  await clock.settle()
  expect([...writes.keys()].filter(path => path.startsWith(`${HOME}/`))).toEqual([])
})
