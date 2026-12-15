import { expect, test } from 'claude-code/testing'

import { command } from './draw'
import { BOARD, CLOSED, PR, REPO, SESSION, START, TURN, host } from './host'

// The record's sections: what the pane shows, as generic rows a reader draws
// without knowing them. Invented names only: this repository is public.

const SUMMARY = 'Reworking search; the locale question is open.'
const AT = '2026-01-01T12:00:00.000Z'
const AGENT_TREE = '/work/lumen-parser'

test('the record carries the summary, the board and the worktrees as sections, pane closed', CLOSED, async ($, on) => {
  const { clock, pulse } = host($, on, { ...REPO, board: JSON.stringify({ ...BOARD, summary: SUMMARY }) })
  await $.session.start(START)
  await $.turn.complete(TURN)
  await clock.settle()

  expect(pulse().sections).toEqual([
    { id: 'summary', title: 'Summary', text: SUMMARY, at: AT },
    {
      id: 'board',
      title: 'Board',
      text: 'Search rework',
      rows: [
        { sym: '◆', name: 'Search', fact: 'needs you · #12', url: PR.url },
        { sym: '·', name: 'Filters', fact: 'queued' },
        { sym: '✔', name: 'tests', fact: '40 passing' },
      ],
      at: AT,
    },
  ])

  // The worktrees are looked at on pulse's own beat, the pane closed or not.
  await clock.advance(5_000)
  expect(pulse().sections.at(-1)).toEqual({
    id: 'trees',
    title: 'Worktrees',
    rows: [{ sym: '·', name: 'lumen-wt', fact: 'feat/search · 2 changed · 2 ahead' }],
    at: '2026-01-01T12:00:05.000Z',
  })
  // The swarm stays its own field, `agents`: no section of its own.
  expect(pulse().sections.map((one: { id: string }) => one.id)).toEqual(['summary', 'board', 'trees'])
})

test('nothing changed, nothing is written; a section keeps the time its content last changed', CLOSED, async ($, on) => {
  const { clock, pulse, world } = host($, on, REPO)
  await $.session.start(START)
  await clock.advance(5_000)
  const written = pulse().updatedAt
  expect(written).toBe('2026-01-01T12:00:05.000Z')

  await clock.advance(30_000)
  expect(pulse().updatedAt).toBe(written)

  // A turn end writes the record; the sections it did not change keep their time.
  await $.turn.complete(TURN)
  await clock.settle()
  expect(pulse().updatedAt).toBe('2026-01-01T12:00:35.000Z')
  const board = pulse().sections.find((one: { id: string }) => one.id === 'board')
  expect(board.at).toBe(AT)

  // An agent at work in another worktree: on the next beat, a row of its own.
  world.agents = [{ id: 'a1', status: 'running', type: 'orc:tier-strong', cwd: AGENT_TREE }]
  world.trees = { [AGENT_TREE]: { top: AGENT_TREE, status: '# branch.oid def\n# branch.head agent/parser\n' } }
  await clock.advance(5_000)
  const trees = pulse().sections.find((one: { id: string }) => one.id === 'trees')
  expect(trees.rows).toEqual([
    { sym: '·', name: 'lumen-wt', fact: 'feat/search · 2 changed · 2 ahead' },
    { sym: '·', name: 'lumen-parser', fact: 'agent/parser · clean' },
  ])
  expect(trees.at).toBe('2026-01-01T12:00:40.000Z')
  expect(pulse().updatedAt).toBe('2026-01-01T12:00:40.000Z')
})

test('a new process keeps the time of a section whose content has not changed', CLOSED, async ($, on) => {
  const earlier = '2026-01-01T11:00:00.000Z'
  const sections = [
    {
      id: 'board',
      title: 'Board',
      text: 'Search rework',
      rows: [
        { sym: '◆', name: 'Search', fact: 'needs you · #12', url: PR.url },
        { sym: '·', name: 'Filters', fact: 'queued' },
        { sym: '✔', name: 'tests', fact: '40 passing' },
      ],
      at: earlier,
    },
    { id: 'summary', title: 'Summary', text: 'Gone since', at: earlier },
  ]
  const record = JSON.stringify({ v: 1, sessionId: SESSION, auto: { turn: 'idle', agentsOut: 0, lastTurnAt: earlier }, sections })
  // A resumed chat: the record on disk is all that knows the sections.
  const { pulse } = host($, on, { ...REPO, record })
  await $.session.start(START)
  expect(pulse().sections).toEqual([{ ...sections[0], at: earlier }])
})

test('an older, slower worktree read never lands over a newer one', CLOSED, async ($, on) => {
  const { clock, pulse, world } = host($, on, REPO)
  await $.session.start(START)
  // The pane up: it looks every 3 s, pulse's own look every 5 s.
  await command($)
  await clock.advance(4_000)

  // An agent at work in another worktree; pulse's own look (at 5 s) reads it, slowly.
  world.agents = [{ id: 'a1', status: 'running', type: 'orc:tier-strong', cwd: AGENT_TREE }]
  world.trees = { [AGENT_TREE]: { top: AGENT_TREE, status: '# branch.oid def\n# branch.head agent/parser\n' } }
  world.treeMs = [3_000]
  await clock.advance(2_500)

  // Meanwhile the agent changes a file and the turn ends: the pane reads the worktrees afresh.
  world.trees = { [AGENT_TREE]: { top: AGENT_TREE, status: '# branch.oid def\n# branch.head agent/parser\n1 .M N... x.ts\n' } }
  await $.turn.complete(TURN)
  await clock.advance(6_000)

  const trees = pulse().sections.find((one: { id: string }) => one.id === 'trees')
  expect(trees.rows.at(-1)).toEqual({ sym: '·', name: 'lumen-parser', fact: 'agent/parser · 1 changed' })
})

test('another chat in the process has sections of its own, never the last one’s', CLOSED, async ($, on) => {
  const { clock, pulse, world } = host($, on, { ...REPO, board: JSON.stringify({ ...BOARD, summary: SUMMARY }) })
  await $.session.start(START)
  await $.turn.complete(TURN)
  await clock.advance(5_000)
  expect(pulse().sections).toHaveLength(3)

  // A /clear: the new chat wrote no board.
  await $.session.end({ sessionId: SESSION, reason: 'clear' } as never)
  world.sessionId = 's-0002'
  await $.turn.complete(TURN)
  await clock.advance(5_000)
  expect(pulse('s-0002').sections.map((one: { id: string }) => one.id)).toEqual(['trees'])
})

test('a hosted session writes no sections, and no beat reads git for them', CLOSED, async ($, on) => {
  const { asked, clock, writes } = host($, on, { ...REPO, isHosted: true })
  await $.session.start(START)
  const before = asked('git')
  await clock.advance(20_000)
  expect(writes.size).toBe(0)
  expect(asked('git')).toBe(before)
})
