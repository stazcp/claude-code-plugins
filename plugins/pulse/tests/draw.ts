import type { TestBody } from 'claude-code/testing'

import { BOARD, SESSION } from './host'

// What the tests of the drawings share: the band and the pane as a surface
// mounts them, and how each reads once drawn.

export const BAND = {
  plugin: 'pulse',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const
export const PANE = {
  plugin: 'pulse',
  component: 'Pane',
  requestId: 'cockpit',
  props: {
    title: 'Cockpit',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const
// A prompt the person typed and sent with Enter, as the engine stamps it.
export const TYPED = { kind: 'composer' } as const
export const RUN = {
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 100 },
} as const
export const END = { sessionId: SESSION, resume: {} as never } as const
export const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
// A board in the middle of its work, written as the turn ended.
export const BUSY = {
  ...BOARD,
  steps: [
    { name: 'build', sym: '✔', fact: 'done' },
    { name: 'tests', sym: '✔', fact: '40 passing' },
    { name: 'browser', sym: '✔', fact: 'results load in 1s' },
    { name: 'review', sym: '✖', fact: 'results ignore the locale' },
    { name: 'PR', sym: '▶', fact: 'being raised' },
    { name: 'merge', sym: '·', fact: '—' },
  ],
  writtenAt: '2026-01-01T12:00:00Z',
}

export type Engine = Parameters<TestBody>[0]

/** What the row reads as on a surface: its text, or '' when it is not drawn. */
export const rowOn = async (
  $: Engine,
  props: { hasSurvey?: boolean; isWorking?: boolean; bodyColumns?: number } = {},
  surface: (typeof SURFACES)[number] = 'terminal',
) => {
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, ...props }, surface })
  const text = (await ui.find({ type: 'Box' }))?.text ?? ''
  await ui.unmount()

  return text
}

// The band's own controls, which are not read as part of a line.
const CONTROLS = new Set(['size', 'all', 'refresh', 'handoff'])

type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

/**
 * A drawn element as a person reads it: its texts, a link by its label, an
 * answer's button as `[1: here]`. The pane's own control is told apart.
 */
const read = (node: unknown): string => {
  if (typeof node === 'string') return node
  const { type, props = {}, children = [] } = (node ?? {}) as Drawn
  if (type === 'Link') return String(props.label)
  // The refresh greyed out is a text, not a button: a control all the same.
  if (type === 'Box' && props.key === 'refresh') return ''
  if (type === 'Button') return CONTROLS.has(String(props.key)) ? '' : `[${String(props.hotkey)}: ${String(props.label)}]`

  return children.map(read).join(type === 'Box' ? '  ' : '')
}

/** The pane's lines top to bottom: a framed callout's own, in their place. */
const linesOf = (root: unknown): Drawn[] =>
  ((root as Drawn | undefined)?.children ?? []).flatMap(child => {
    const line = child as Drawn

    return line.props?.borderStyle === undefined ? [line] : ((line.children ?? []) as Drawn[])
  })

/** The lines of a pane still mounted, as a person reads them now. */
export const linesIn = async (ui: { find: (match: { type: string }) => Promise<unknown> }) =>
  linesOf(await ui.find({ type: 'Box' })).map(line => read(line).trimEnd())

/** A section's rule as the pane draws it across `width` cells. */
export const rule = (label: string, width: number = PANE.props.bodyColumns) =>
  `─ ${label} ${'─'.repeat(width - label.length - 3)}`

/**
 * What the pane draws on a surface: every line top to bottom, its links, its
 * own control, and the frames it draws (the band, a callout) by their colour.
 */
export const paneOn = async (
  $: Engine,
  props: { bodyColumns?: number; placement?: 'dock' | 'inline' | 'widget' } = {},
  surface: (typeof SURFACES)[number] = 'terminal',
) => {
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, ...props }, surface })
  const lines = linesOf(await ui.find({ type: 'Box' }))
  const boxes = await ui.findAll({ type: 'Box' })
  const links = await ui.findAll({ type: 'Link' })
  const control = await ui.find({ type: 'Button', key: 'size' })
  const all = await ui.find({ type: 'Button', key: 'all' })
  const refresh = await ui.find({ type: 'Button', key: 'refresh' })
  const greyed = await ui.find({ type: 'Box', key: 'refresh' })
  await ui.unmount()

  return {
    lines: lines.map(line => read(line).trimEnd()),
    links: links.map(link => [link.text, link.props.href]),
    control: control?.props.label,
    all: all?.props.label,
    /** The refresh as drawn: its label while it can be pressed, `off` while greyed out. */
    refresh: refresh?.props.label ?? (greyed === undefined ? undefined : 'off'),
    band: boxes.find(box => box.props.backgroundColor !== undefined)?.props.backgroundColor,
    callout: boxes.find(box => box.props.borderStyle !== undefined)?.props.borderColor,
  }
}

/** `/cockpit`, with whatever follows it. */
export const command = ($: Engine, args = '') =>
  $.command.run({ command: 'cockpit', args, ...RUN }).then(ran => ran.text)

