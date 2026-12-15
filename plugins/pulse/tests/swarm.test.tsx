import { expect, test } from 'claude-code/testing'

import { chatOf, chatsOf, paneOf } from '../hooks/lines'
import { agentEnded, launched, noticesOf, runEnded, runsOf, spawned, stillOut } from '../hooks/swarm'
import type { Agent, Run, Runs } from '../types'
import { BOARD, CLOSED, CWD, FILE, NOON, REPO, SESSION, START, TURN, host } from './host'
import { command, paneOn } from './draw'

// The swarm beside the board: the agents the engine lists, folded by type
// past a few, and the workflow runs this chat started, which no engine call
// lists. Invented names only: this repository is public.

const MINUTE = 60_000
const HELD = {
  v: 1,
  sessionId: SESSION,
  product: 'lumen',
  cwd: CWD,
  transcriptPath: '',
  updatedAt: '2026-01-01T12:00:00Z',
  auto: { turn: 'idle', agentsOut: 0, lastTurnAt: '2026-01-01T12:00:00Z' },
  board: BOARD,
} as const

/** The lines from a rule's label to the next rule or the end. */
const section = (lines: readonly string[], label: string) => {
  const from = lines.findIndex(line => line.startsWith(`─ ${label}`))
  if (from === -1) return []
  const rest = lines.slice(from + 1)
  const to = rest.findIndex(line => line.startsWith('─ '))

  return to === -1 ? rest : rest.slice(0, to)
}

const textOf = (lines: ReturnType<typeof paneOf>) =>
  lines.map(line => line.spans.map(span => span.text).join('').trimEnd())

const agentOf = (id: string, status: string, type: string, what = id): Agent => ({
  id,
  status,
  type,
  what,
  startTime: NOON - MINUTE,
})

const runOf = (name: string, more: Partial<Run> = {}): Run => ({
  name,
  startedAt: NOON - 4 * MINUTE,
  status: 'running',
  agents: 0,
  done: 0,
  failed: 0,
  failures: [],
  pending: {},
  ...more,
})

const runsAt = (rows: Run[], earlier = 0): Runs => ({ sessionId: SESSION, at: NOON, rows, earlier })

/** What the Workflow tool's `agent()` raises for the agent at `index` of a run. */
const spawnOf = (index: number, runId = 'wf_1') =>
  ({
    tool_use_id: 'tu-wf',
    prompt: 'p',
    description: 'd',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    background: true,
    fork: false,
    workflow: { runId, agentIndex: index },
  }) as never

const LAUNCHED = { status: 'async_launched', taskId: 'task-1', runId: 'wf_1', workflowName: 'review-changes' }

test('up to three agents out each have a row, and the failed ones too; the rule counts them all', () => {
  const agents = [
    agentOf('a1', 'running', 'orc:tier-strong', 'fix flaky stale test'),
    agentOf('a2', 'running', 'orc:tier-fast', 'gh pr checks'),
    agentOf('a3', 'completed', 'orc:tier-fast'),
    agentOf('a4', 'failed', 'Explore', 'find the locale code'),
  ]
  const lines = textOf(paneOf(HELD as never, { width: 60, isCompact: false, isShort: false, agents, seenAt: NOON }))
  expect(lines.find(line => line.startsWith('─ Agents'))).toBe(`─ Agents ${'─'.repeat(40)} ▶2 ✔1 ✖1 ─`)
  expect(section(lines, 'Agents')).toEqual([
    '▶ tier-strong  1m  fix flaky stale test',
    '▶ tier-fast    1m  gh pr checks',
    '✖ Explore      1m  find the locale code',
  ])
})

test('past three agents out, they fold into a line per type, and only those in trouble keep a row, two at most', () => {
  const agents = [
    ...Array.from({ length: 40 }, (_, i) => agentOf(`f${i}`, 'running', 'orc:tier-fast')),
    ...Array.from({ length: 58 }, (_, i) => agentOf(`d${i}`, 'completed', 'orc:tier-fast')),
    agentOf('x1', 'failed', 'orc:tier-fast', 'lint the parser'),
    agentOf('x2', 'failed', 'orc:tier-fast', 'lint the lexer'),
    // Nested: an agent's own subagents are folded in with the rest.
    ...Array.from({ length: 5 }, (_, i) => ({ ...agentOf(`s${i}`, 'running', 'orc:tier-strong'), parentId: 'f0' })),
    agentOf('w1', 'waiting', 'orc:tier-strong', 'asks which locale'),
    agentOf('e1', 'running', 'Explore'),
    agentOf('e2', 'running', 'general-purpose'),
    agentOf('e3', 'running', 'Plan'),
  ]
  const lines = textOf(paneOf(HELD as never, { width: 60, isCompact: false, isShort: false, agents, seenAt: NOON }))
  expect(lines.find(line => line.startsWith('─ Agents'))).toMatch(/ ▶48 ◆1 ✔58 ✖2 ─$/)
  expect(section(lines, 'Agents')).toEqual([
    '▶ tier-fast    ×40 · ✔58 ✖2',
    '▶ tier-strong  ×6',
    '▶ Explore      ×1',
    '+2 more out, of 2 more types',
    '◆ tier-strong  1m  asks which locale',
    '✖ tier-fast    1m  lint the parser',
  ])
  // However narrow, no line of it runs past the pane.
  const narrow = textOf(paneOf(HELD as never, { width: 24, isCompact: false, isShort: false, agents, seenAt: NOON }))
  for (const line of section(narrow, 'Agents')) expect([...line].length).toBeLessThanOrEqual(24)
})

test('the workflow runs: agents started, done when countable, failures named, ended ones for five minutes', () => {
  const runs = runsAt(
    [
      runOf('review-changes', { agents: 12, done: 9 }),
      runOf('migrate-imports', {
        startedAt: NOON - 11 * MINUTE,
        agents: 100,
        done: 61,
        failed: 2,
        failures: [
          { index: 12, at: NOON - 5 * MINUTE },
          { index: 37, at: NOON - MINUTE },
        ],
      }),
      // No agent's end seen yet: the fallback says it runs.
      runOf('scan-deps', { startedAt: NOON - 30_000, agents: 4 }),
      runOf('eval-sweep', { status: 'completed', agents: 8, done: 8, endedAt: NOON - 2 * MINUTE }),
      runOf('old-sweep', { status: 'completed', agents: 3, endedAt: NOON - 6 * MINUTE }),
    ],
    2,
  )
  const lines = textOf(paneOf(HELD as never, { width: 60, isCompact: false, isShort: false, runs, now: NOON }))
  const flows = section(lines, 'Workflows')
  // Three runs at most, the running first: the one ended two minutes ago, the
  // one ended six, and the two let go before are folded.
  expect(flows).toEqual([
    '▶ scan-deps        4 agents · running                    30s',
    '▶ review-changes   12 agents · 9 done                     4m',
    '▶ migrate-imports  100 agents · 61 done · ✖2             11m',
    '    ✖ agent 37  failed                                1m ago',
    '    ✖ agent 12  failed                                5m ago',
    '                                             +4 earlier runs',
  ])
  for (const line of lines) expect([...line].length).toBeLessThanOrEqual(60)

  // With room, an ended run shows how long ago, and what it ran.
  const ended = runsAt([
    runOf('review-changes', { agents: 12, done: 9 }),
    runOf('eval-sweep', { status: 'completed', agents: 8, done: 8, endedAt: NOON - 2 * MINUTE }),
    runOf('lint-all', { status: 'killed', agents: 2, endedAt: NOON - MINUTE }),
    runOf('old-sweep', { status: 'completed', agents: 3, endedAt: NOON - 6 * MINUTE }),
  ])
  expect(section(textOf(paneOf(HELD as never, { width: 60, isCompact: false, isShort: false, runs: ended, now: NOON })), 'Workflows')).toEqual([
    '▶ review-changes  12 agents · 9 done                      4m',
    '· lint-all        2 agents                    stopped 1m ago',
    '✔ eval-sweep      8 agents                       done 2m ago',
    '                                              +1 earlier run',
  ])

  // However narrow, the fold keeps to the pane.
  const many = runsAt(Array.from({ length: 4 }, (_, i) => runOf(`run-${i}`, { agents: 2 })), 2)
  for (const width of [20, 30]) {
    const flows = section(textOf(paneOf(HELD as never, { width, isCompact: false, isShort: false, runs: many, now: NOON })), 'Workflows')
    for (const line of flows) expect([...line].length).toBeLessThanOrEqual(width)
  }

  // Five minutes after the last one ended, the section goes.
  const gone = runsAt([runOf('eval-sweep', { status: 'completed', agents: 8, endedAt: NOON - 5 * MINUTE })], 3)
  expect(textOf(paneOf(HELD as never, { width: 60, isCompact: false, isShort: false, runs: gone, now: NOON })).some(line => line.startsWith('─ Workflows'))).toBe(false)
})

test('a swarm never takes the pane: its sections are capped, and the board keeps its own', () => {
  const types = ['tier-fast', 'tier-strong', 'Explore', 'Plan', 'general-purpose', 'tier-max', 'tier-cheap']
  const agents = Array.from({ length: 140 }, (_, i) =>
    agentOf(`a${i}`, ['running', 'waiting', 'failed', 'completed'][i % 4] ?? 'running', `orc:${types[i % types.length]}`),
  )
  const runs = runsAt(
    Array.from({ length: 12 }, (_, i) =>
      runOf(`run-${i}`, {
        agents: 10,
        done: 3,
        failed: 2,
        failures: [
          { index: 1, at: NOON - i },
          { index: 2, at: NOON - i },
        ],
      }),
    ),
  )
  const lines = textOf(paneOf(HELD as never, { width: 60, isCompact: false, isShort: false, agents, seenAt: NOON, runs, now: NOON }))
  // The rule and at most four lines of types, and two in trouble.
  expect(section(lines, 'Agents').length).toBeLessThanOrEqual(6)
  // At most three runs, two failures and the fold.
  expect(section(lines, 'Workflows').length).toBeLessThanOrEqual(6)
  expect(section(lines, 'Workflows').at(-1)).toMatch(/\+9 more running$/)
  expect(lines.some(line => line.startsWith('─ Queue'))).toBe(true)
  expect(lines.some(line => line.startsWith('─ Steps'))).toBe(true)
  // Minimized: counted on the head, no section.
  const small = textOf(paneOf(HELD as never, { width: 80, isCompact: true, isShort: false, agents, seenAt: NOON, runs, now: NOON }))
  expect(small[0]).toMatch(/ {2}70 agents {2}wf 12$/)
  expect(small.some(line => line.startsWith('─'))).toBe(false)
})

test('a run is counted from its events: the call, each spawn and turn end, and its end by list or notice', () => {
  const at = NOON
  let runs = runsOf(null, SESSION)
  // A spawn may come before the call's answer: both are the one run.
  runs = spawned(runs, at, { runId: 'wf_1', toolUseId: 'tu-1', index: 1, agentId: 'w1' })
  runs = launched(runs, at, { taskId: 'task-1', runId: 'wf_1', toolUseId: 'tu-1', name: 'review-changes' })
  runs = spawned(runs, at, { runId: 'wf_1', toolUseId: 'tu-1', index: 2, agentId: 'w2' })
  runs = spawned(runs, at, { runId: 'wf_1', toolUseId: 'tu-1', index: 3, agentId: 'w3' })
  expect(runs.rows).toHaveLength(1)
  expect(runs.rows[0]).toMatchObject({ name: 'review-changes', taskId: 'task-1', agents: 3, status: 'running' })

  runs = agentEnded(runs, at, 'w1', 'answer')
  runs = agentEnded(runs, at + 1, 'w2', 'error')
  // Stopped midway: neither done nor failed.
  runs = agentEnded(runs, at, 'w3', 'aborted')
  expect(runs.rows[0]).toMatchObject({ done: 1, failed: 1, failures: [{ index: 2, at: at + 1 }], pending: {} })
  // Another loop's turn end changes nothing, not even the object.
  expect(agentEnded(runs, at, 'other', 'answer')).toBe(runs)

  // Still listed: running. Listed under an id no run has, of another name: this one has ended.
  expect(stillOut(runs, at, [{ id: 'task-1', type: 'workflow', name: 'review-changes' }])).toBe(runs)
  expect(stillOut(runs, at, [{ id: 'task-9', type: 'workflow', name: 'review-changes' }])).toBe(runs)
  expect(stillOut(runs, at, [{ id: 'task-9', type: 'workflow', name: 'other' }]).rows[0]?.status).toBe('completed')
  // A shell in flight is not a workflow: with none listed, every run has ended.
  expect(stillOut(runs, at, [{ id: 'b1', type: 'shell' }]).rows[0]).toMatchObject({ status: 'completed', endedAt: at })

  // The notice says how it ended.
  const notice = '<task-notification>\n<task-id>task-1</task-id>\n<status>failed</status>\n<summary>x</summary>\n</task-notification>'
  expect(noticesOf(notice)).toEqual([{ taskId: 'task-1', status: 'failed' }])
  expect(noticesOf('<task-notification><task-id>t</task-id><status>running</status></task-notification>')).toEqual([])
  expect(runEnded(runs, at, 'task-1', 'failed').rows[0]?.status).toBe('failed')
  expect(runEnded(runs, at, 'task-2', 'failed')).toBe(runs)
  // A notice after a Stop already ended it still says how: failed, not done.
  const listedOut = stillOut(runs, at, [])
  expect(runEnded(listedOut, at + 5, 'task-1', 'failed').rows[0]).toMatchObject({ status: 'failed', endedAt: at })
  expect(runEnded(listedOut, at + 5, 'task-1', 'completed')).toBe(listedOut)
  // Another chat's runs are not this one's.
  expect(runsOf(runs, 'other').rows).toEqual([])
})

test('a run known only from its spawns ends once every workflow listed is another run', () => {
  let runs = runsOf(null, SESSION)
  runs = launched(runs, NOON, { taskId: 'task-1', runId: 'wf_1', name: 'review-changes' })
  // Its call was never seen (a remote run, say): no task to match it by.
  runs = spawned(runs, NOON, { runId: 'wf_2', index: 1 })
  const known = [{ id: 'task-1', type: 'workflow', name: 'review-changes' }]
  expect(stillOut(runs, NOON, known).rows.map(run => run.status)).toEqual(['running', 'completed'])
  // A workflow listed that no run is known by may be it: it stands.
  expect(stillOut(runs, NOON, [...known, { id: 'task-9', type: 'workflow', name: 'other' }])).toBe(runs)
})

test('a workflow run is drawn live from its events, written into the record, and folds away once ended', CLOSED, async ($, on) => {
  const { clock, writes } = host($, on, { ...REPO, agents: [], workflow: LAUNCHED })
  await $.session.start(START)
  await command($)
  await $.tool.call({ tool: 'Workflow', name: 'review-changes' } as never)
  for (const index of [1, 2, 3]) await $.agent.spawn(spawnOf(index))
  const flows = async () => section((await paneOn($, { bodyColumns: 60 })).lines, 'Workflows')
  // No agent's end seen yet.
  expect(await flows()).toEqual(['▶ review-changes  3 agents · running                      0s'])

  await $.turn.complete({ ...TURN, agentId: 'wa-1' })
  await $.turn.complete({ ...TURN, agentId: 'wa-2', reason: 'error' })
  await clock.advance(MINUTE)
  expect(await flows()).toEqual([
    '▶ review-changes  3 agents · 1 done · ✖1                  1m',
    '    ✖ agent 2  failed                                 1m ago',
  ])
  // The record has the counts, for the all-chats view and recon.
  const swarm = JSON.parse(writes.get(FILE) ?? '{}').agents
  expect(swarm).toMatchObject({ workflows: 1, workflowAgents: 3, workflowDone: 1, workflowFailed: 1 })
  expect(swarm.runs).toEqual([
    { name: 'review-changes', status: 'running', agents: 3, done: 1, failed: 1, startedAt: '2026-01-01T12:00:00.000Z' },
  ])

  // The turn ends with no workflow in flight: the run has ended.
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] } as never)
  expect(await flows()).toEqual([
    '✔ review-changes  3 agents · ✖1                  done 0s ago',
    '    ✖ agent 2  failed                                 1m ago',
  ])
  await clock.advance(3_000)
  expect(JSON.parse(writes.get(FILE) ?? '{}').agents).toMatchObject({ workflows: 0, workflowAgents: 0 })

  // Five minutes on, it folds away, and the section with it.
  await clock.advance(5 * MINUTE)
  expect(await flows()).toEqual([])
  // The record lets it go too, with no turn to write it.
  await clock.advance(3_000)
  expect(JSON.parse(writes.get(FILE) ?? '{}').agents.runs).toEqual([])
})

test("with the pane hidden, an ended run still leaves the record's recent runs after five minutes", CLOSED, async ($, on) => {
  const { clock, writes } = host($, on, { ...REPO, agents: [], workflow: LAUNCHED })
  await $.session.start(START)
  await $.tool.call({ tool: 'Workflow', name: 'review-changes' } as never)
  await $.agent.spawn(spawnOf(1))
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] } as never)
  await clock.advance(3_000)
  expect(JSON.parse(writes.get(FILE) ?? '{}').agents.runs).toHaveLength(1)
  await clock.advance(5 * MINUTE)
  expect(JSON.parse(writes.get(FILE) ?? '{}').agents.runs).toEqual([])
})

test("a run's notice says how it ended, and an engine with no list of background work leaves it running", CLOSED, async ($, on) => {
  host($, on, { ...REPO, agents: [], workflow: { ...LAUNCHED, taskId: 'task-7' } })
  await $.session.start(START)
  await command($)
  await $.tool.call({ tool: 'Workflow', name: 'review-changes' } as never)
  await $.agent.spawn(spawnOf(1))
  await $.classic.Stop({ stop_hook_active: false } as never)
  const flows = async () => section((await paneOn($, { bodyColumns: 60 })).lines, 'Workflows')
  expect((await flows())[0]).toMatch(/^▶ review-changes/)

  await $.prompt.submit({
    text: '<task-notification>\n<task-id>task-7</task-id>\n<status>killed</status>\n</task-notification>',
    origin: { kind: 'task-notification' },
    wait: false,
  } as never)
  expect((await flows())[0]).toMatch(/^· review-changes {2}1 agent {2,}stopped 0s ago$/)
})

test('another chat shows its agents out and its workflow runs on its line, from its record', () => {
  const at = '2026-01-01T11:59:00Z'
  const raw = {
    ...HELD,
    sessionId: 's-skillz',
    product: 'skillz',
    name: 'pulse: one plugin',
    board: undefined,
    auto: { turn: 'idle', agentsOut: 2, lastTurnAt: at },
    agents: { out: 2, workflows: 2, workflowAgents: 112, workflowFailed: 0 },
  }
  const chat = chatOf(raw)
  expect(chat).toMatchObject({ agentsOut: 2, workflows: 2, workflowAgents: 112 })
  const line = (one: unknown) =>
    chatsOf([{ place: 2, chat: chatOf(one)!, where: 'unknown', isSameProject: true }], { width: 80, now: NOON })[0]?.spans
      .map(span => span.text)
      .join('')
  expect(line(raw)).toBe('          ▶ skillz  pulse: one plugin  ▶2 · wf 2 (112 agents)')
  expect(line({ ...raw, auto: { ...raw.auto, agentsOut: 0 }, agents: { workflows: 1, workflowAgents: 40, workflowFailed: 2 } })).toBe(
    '          ▶ skillz  pulse: one plugin  wf 1 (40 agents, ✖2)',
  )
  // An older record, or one that does not count, has no swarm.
  expect(chatOf({ ...raw, agents: { workflows: -1 } })?.workflows).toBeUndefined()
  expect(chatOf({ ...raw, agents: 'many' })?.workflows).toBeUndefined()
})
