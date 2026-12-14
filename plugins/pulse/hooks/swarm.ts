import type { Agent, Run, Runs, Swarm } from '../types'

// What this chat's swarm is, worked out from the engine's events alone: the
// workflow runs it started (no engine call lists them) and the counts its
// record carries for other readers. Pure, so each step is tested alone.

/** A run that has ended stays in view this long, then folds into `+N earlier runs`. */
export const RECENT_MS = 5 * 60_000
// The most runs kept for a chat; past it the oldest ended ones are let go and counted.
const KEPT = 20
// The most failed agents a run names.
const FAILURES = 2
// The most agent types, and runs, the record lists.
const TYPES = 10
const RECORD_RUNS = 5
// An agent in one of these is out; `idle` and the ended ones are not.
const OUT: readonly string[] = ['pending', 'running', 'waiting']

/** How a run ends, as its notification says. */
export type Ending = 'completed' | 'failed' | 'killed'
const ENDINGS: readonly string[] = ['completed', 'failed', 'killed'] satisfies Ending[]
export const isEnding = (status: unknown): status is Ending => typeof status === 'string' && ENDINGS.includes(status)

/** One piece of background work in flight, as `background_tasks` lists it. */
export type Task = { id?: unknown; type?: unknown; name?: unknown }

/** This chat's runs; another chat's (before a /clear) are not carried over. */
export const runsOf = (was: Runs | null | undefined, sessionId: string): Runs =>
  was?.sessionId === sessionId ? was : { sessionId, at: 0, rows: [], earlier: 0 }

const isRunning = (run: Run) => run.status === 'running'

/** The runs to draw at `now`: those running, and those ended in the last five minutes. */
export const isRecent = (run: Run, now: number) => isRunning(run) || now - (run.endedAt ?? now) < RECENT_MS

/** At most `KEPT` runs: past that, the ones that ended first are let go, and counted. */
const trimmed = (runs: Runs): Runs => {
  const over = runs.rows.length - KEPT
  if (over <= 0) return runs
  const gone = runs.rows
    .filter(run => !isRunning(run))
    .sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0))
    .slice(0, over)

  return { ...runs, rows: runs.rows.filter(run => !gone.includes(run)), earlier: runs.earlier + gone.length }
}

const fresh = (at: number): Run => ({
  name: 'workflow',
  startedAt: at,
  status: 'running',
  agents: 0,
  done: 0,
  failed: 0,
  failures: [],
  pending: {},
})

/** A run reopened by a call that resumes it, or by an agent it starts after it ended. */
const reopened = (run: Run): Run => {
  if (isRunning(run)) return run
  const { endedAt: _, ...rest } = run

  return { ...rest, status: 'running' }
}

const isId = (value: unknown): value is string => typeof value === 'string' && value !== ''

/** The run `ids` name: by its run id first, else by the Workflow call that started it. */
const findRun = (rows: readonly Run[], { runId, toolUseId }: { runId?: string; toolUseId?: string }) => {
  const byRun = isId(runId) ? rows.findIndex(run => run.runId === runId) : -1
  if (byRun !== -1) return byRun

  return isId(toolUseId) ? rows.findIndex(run => run.toolUseId === toolUseId && (run.runId === undefined || !isId(runId))) : -1
}

const withRun = (runs: Runs, at: number, ids: { runId?: string; toolUseId?: string }, change: (run: Run) => Run) => {
  const i = findRun(runs.rows, ids)
  const rows = i === -1 ? [...runs.rows, change(fresh(at))] : runs.rows.map((run, j) => (j === i ? change(run) : run))

  return trimmed({ ...runs, at, rows })
}

/**
 * A Workflow call answered that its run started in the background: the run
 * is known by its task (which its end names) and its run id (which its
 * agents' spawns carry), whichever came first.
 */
export const launched = (
  runs: Runs,
  at: number,
  { taskId, runId, toolUseId, name }: { taskId: string; runId?: string; toolUseId?: string; name?: string },
): Runs =>
  withRun(runs, at, { runId, toolUseId }, run => ({
    ...reopened(run),
    taskId,
    ...(isId(runId) ? { runId } : {}),
    ...(isId(toolUseId) ? { toolUseId } : {}),
    ...(isId(name) ? { name } : {}),
  }))

/** A run's script started an agent: one more out, known by its id where it has one. */
export const spawned = (
  runs: Runs,
  at: number,
  { runId, toolUseId, index, agentId }: { runId?: string; toolUseId?: string; index: number; agentId?: string },
): Runs =>
  withRun(runs, at, { runId, toolUseId }, run => {
    const open = reopened(run)

    return {
      ...open,
      ...(isId(runId) ? { runId } : {}),
      ...(run.toolUseId === undefined && isId(toolUseId) ? { toolUseId } : {}),
      agents: open.agents + 1,
      pending: isId(agentId) ? { ...open.pending, [agentId]: index } : open.pending,
    }
  })

/**
 * A turn ended in some loop. Where it is one of a run's agents, that agent
 * is done when it answered and failed on an error or a refusal; one stopped
 * midway (a stalled agent the run starts again under a new id, or the run
 * stopped) is neither. Anything else leaves the runs as they were, the same
 * object, so nothing is written for it.
 */
export const agentEnded = (runs: Runs, at: number, agentId: string, reason: string): Runs => {
  const i = runs.rows.findIndex(run => Object.hasOwn(run.pending, agentId))
  const run = runs.rows[i]
  if (run === undefined) return runs
  const { [agentId]: index = 0, ...pending } = run.pending
  const isFailed = reason === 'error' || reason === 'refusal'
  const next: Run = {
    ...run,
    pending,
    done: run.done + (reason === 'answer' ? 1 : 0),
    failed: run.failed + (isFailed ? 1 : 0),
    failures: isFailed ? [...run.failures, { index, at }].slice(-FAILURES) : run.failures,
  }

  return { ...runs, at, rows: runs.rows.map((one, j) => (j === i ? next : one)) }
}

const ended = (run: Run, at: number, status: Ending): Run => ({ ...run, status, endedAt: at, pending: {} })

/**
 * The run's notification said how it ended. It is the word on that: a run a
 * Stop already took as ended (`completed`, since the list says no more) keeps
 * when it ended and takes the notice's status. Unchanged where no run has
 * that task, or it already says so.
 */
export const runEnded = (runs: Runs, at: number, taskId: string, status: Ending): Runs => {
  const i = runs.rows.findIndex(run => run.taskId === taskId)
  const run = runs.rows[i]
  if (run === undefined || run.status === status) return runs
  const next = isRunning(run) ? ended(run, at, status) : { ...run, status }

  return { ...runs, at, rows: runs.rows.map((one, j) => (j === i ? next : one)) }
}

/**
 * The session's background work in flight, as a Stop or SubagentStop hook
 * hears it: a running run that is no longer listed has ended. With no
 * workflow listed, every one has. A run is matched by its task id; where
 * some listed workflow has an id no known run has (one started before this
 * mod, or ids that do not match), a run of the same name is taken as still
 * running, and a run whose task is not known (only its spawns were seen) may
 * be that one, so it stands; with no such stranger listed, it has ended too.
 * Unchanged (the same object) where nothing ended.
 */
export const stillOut = (runs: Runs, at: number, tasks: readonly Task[]): Runs => {
  const flows = tasks.filter(task => task.type === 'workflow')
  const ids = new Set(flows.map(task => task.id))
  const known = new Set(runs.rows.map(run => run.taskId).filter(isId))
  const strangers = flows.filter(task => !known.has(task.id as string))
  const isOver = (run: Run) => {
    if (!isRunning(run)) return false
    if (flows.length === 0) return true
    if (run.taskId === undefined) return strangers.length === 0
    if (ids.has(run.taskId)) return false

    return !strangers.some(task => task.name === run.name)
  }
  if (!runs.rows.some(isOver)) return runs

  return { ...runs, at, rows: runs.rows.map(run => (isOver(run) ? ended(run, at, 'completed') : run)) }
}

// A background task's notification, as the session is handed it: its task's
// id and how it ended, in tags of their own.
const NOTICE = /<task-notification>([\s\S]*?)<\/task-notification>/g
const TAG = (name: string) => new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`)

/** The tasks a notification prompt says have ended, and how. */
export const noticesOf = (text: string): { taskId: string; status: Ending }[] =>
  [...text.matchAll(NOTICE)].flatMap(([, body = '']) => {
    const taskId = TAG('task-id').exec(body)?.[1]
    const status = TAG('status').exec(body)?.[1]

    return isId(taskId) && isEnding(status) ? [{ taskId, status }] : []
  })

/** An agent type without its plugin: `orc:tier-max` is `tier-max`. */
export const typeOf = (type: string) => type.replace(/\s+/g, ' ').trim().split(':').at(-1) || 'agent'

/** The record's count of the chat's swarm, at `at`; none while it has no agent and no run. */
export const swarmOf = (
  agents: readonly Pick<Agent, 'status' | 'type'>[],
  runs: Runs | undefined,
  at: number,
): Swarm | undefined => {
  const counted = agents.filter(agent => OUT.includes(agent.status) || agent.status === 'completed' || agent.status === 'failed')
  const rows = runs?.rows ?? []
  if (counted.length === 0 && rows.length === 0) return undefined
  const tally = (some: readonly Pick<Agent, 'status'>[]) => ({
    out: some.filter(agent => OUT.includes(agent.status)).length,
    done: some.filter(agent => agent.status === 'completed').length,
    failed: some.filter(agent => agent.status === 'failed').length,
  })
  const types = [...new Set(counted.map(agent => typeOf(agent.type)))]
    .map(type => ({ type, ...tally(counted.filter(agent => typeOf(agent.type) === type)) }))
    .sort((a, b) => b.out - a.out || b.failed - a.failed || b.done - a.done || (a.type < b.type ? -1 : 1))
    .slice(0, TYPES)
  const running = rows.filter(isRunning)
  const sum = (key: 'agents' | 'done' | 'failed') => running.reduce((n, run) => n + run[key], 0)
  const iso = (ms: number) => new Date(ms).toISOString()

  return {
    ...tally(counted),
    waiting: counted.filter(agent => agent.status === 'waiting').length,
    types,
    workflows: running.length,
    workflowAgents: sum('agents'),
    workflowDone: sum('done'),
    workflowFailed: sum('failed'),
    runs: rows
      .filter(run => isRecent(run, at))
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, RECORD_RUNS)
      .map(run => ({
        name: run.name,
        status: run.status,
        agents: run.agents,
        done: run.done,
        failed: run.failed,
        startedAt: iso(run.startedAt),
        ...(run.endedAt === undefined ? {} : { endedAt: iso(run.endedAt) }),
      })),
  }
}
