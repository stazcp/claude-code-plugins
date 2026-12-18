import type { Color } from 'claude-code'

import type { Agent, Auto, Chat, Pr, PulseRecord, Run, Runs, Step, Switching, Unit, Usage, Worktree } from '../types'
import { isRecent } from './swarm'
import { isCopyable } from './switch'
import type { Pick } from './switch'

/** A run of text in one style; with `href`, a link where the site draws them. */
export type Span = { text: string; color?: Color; isDim?: true; isBold?: true; href?: string }

/** One answer the board offers, as a button: its place among them, and its text on one line. */
export type Choice = { index: number; label: string }

/**
 * One line of the pane. A line that wraps is drawn whole; any other is cut
 * at the edge. The head line is drawn on a band of its own, where the pane's
 * own control sits; a line of choices is drawn as buttons; and a callout is
 * lines of its own in a frame, which stand out from the rest. The head's
 * `trail` is drawn at the band's right, before the pane's own control, and
 * is the last of it to be cut.
 */
export type Line = {
  spans: Span[]
  isWrapped?: true
  isHead?: true
  trail?: Span[]
  /** The trail in fewer cells (the context fill as a figure), for a band short of room. */
  trailShort?: Span[]
  choices?: Choice[]
  callout?: Line[]
  /** A chat's row in the all-chats view: the button that picks it, drawn before the spans. */
  pick?: { key: string; label: string; hotkey?: string; isDim?: true }
  /** The chat switcher's own buttons: yes, no, copy, a new chat. */
  actions?: Action[]
}

/** One of the chat switcher's buttons, by the key its press is known by. */
export type Action = { key: 'switch-yes' | 'switch-no' | 'switch-copy' | 'switch-new' | 'switch-tab'; label: string; hotkey: string }

/** What became of the board's question: the answer sent for it, or why none was. */
export type Answered = { key: string; sent?: string; note?: string }

const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
// A board written this long before the record's other facts were read is
// drawn with its age, so a summary that lags is seen to lag.
const LAG_MS = MINUTE_MS
// The longest a product or a title is in the row, so the question after it
// keeps some room.
const NAMED = 40
// The most rows of one table the pane draws beside the transcript, where
// there is room, and above the prompt, where there is not; and the widest
// its columns go.
const ROWS = 30
const SHORT = 3
// The longest an answer may be, in cells: one that would not show whole on
// its button is not offered.
const ANSWER = 40
const HINT = '/pulse --open to answer'
const WITHHELD = 'too long for a button, or not safe to send as a prompt.'
const REF = 10
// The share of a table's width its name column keeps where the column after
// it is long too; where that one is short, the name has the rest.
const NAME_SHARE = 0.45
const GAP = '  '
const NO_BOARD = 'No board: pulse writes one when asked for /pulse.'
// A context window this full is drawn in the warning colour, and this full in the error one.
const FILLING = 80
const FULL = 95
// The cells of the pane's context meter, `▰▰▱▱▱▱▱▱`, and the narrowest pane
// that draws it: a narrower one has the figure alone.
const METER = 8
const METERED = 30
// The cells the pane's own control takes at the right of its band, the gap
// before it counted, as `m: minimize` and as `m: −`; and the narrowest pane
// that has the room for one.
export const CONTROL = 13
const CONTROL_SHORT = 6
export const ROOMY = 40
// The same for the all-chats control, as `a: all chats` and as `a: back`;
// and the fewest cells the head keeps before the band gives up the meter.
const ALL = 14
const ALL_SHORT = 9
// The same for the refresh control, as `r: refresh` and as `r: ↻`.
const REFRESH = 12
const REFRESH_SHORT = 6
// The handoff control, `h: handoff` and `h: ↪`, the gap before it counted.
const HANDOFF = 12
const HANDOFF_SHORT = 6
const HEAD_LEAST = 8
// The longest an agent's type and a worktree's folder are in their tables,
// and the most lines the summary takes.
const TYPED = 16
const FOLDER = 24
const SUMMARY_LINES = 2
// The longest a short tool input is: a command's first words, a file's name.
const TOOL_WORDS = 3
const TOOL_INPUT = 40
// Where recon, the board app, shows a chat: its own page, by the chat's id.
const RECON = 'http://127.0.0.1:4747/#/s/'
const SAFE_ID = /^[A-Za-z0-9_-]+$/
const TURNS: readonly string[] = ['idle', 'working', 'aborted', 'error', 'refusal']
// What parts the pane's facts, the context fill from the cost in the band,
// and what draws a section's rule.
const SEGMENT = ' │ '
const DOT = ' · '
const RULE = '─'
// The board's symbols in the order the row counts them, each in a theme
// colour so the drawing follows the person's theme.
const SYMBOLS: readonly (readonly [string, Color | undefined])[] = [
  ['✔', 'success'],
  ['▶', 'claude'],
  ['✖', 'error'],
  ['◆', 'warning'],
  ['·', undefined],
]
// The only address every surface is sure to open, in plain characters and
// within the length a link may hold.
const LINKED = /^https:\/\/[\x21-\x7e]{1,2000}$/

// What a terminal draws two cells wide: the East Asian wide and fullwidth
// blocks, and every character Unicode says is drawn as an emoji by default
// (✅ and ⏳ are; the board's own ✔ ▶ ✖ ◆ · are not).
const WIDE: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f],
  [0x2e80, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe4f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x20000, 0x3fffd],
]
const EMOJI = /^\p{Emoji_Presentation}$/u
// What takes no cell of its own: marks that join the character before them.
const JOINED = /^[\p{Mn}\p{Me}\u200b-\u200f\ufe00-\ufe0e]$/u
// The mark that asks for the character before it as an emoji, which widens
// one that is otherwise a single cell (⚠ then this is two).
const AS_EMOJI = '\ufe0f'

/**
 * The cells one character takes on a terminal, as near as a rule can say:
 * terminals differ at the edges, and the surface cuts a line at its own edge
 * whatever is counted here. Where it is unsure it counts more, never less.
 */
const cellsOf = (char: string) => {
  if (char === AS_EMOJI) return 1
  if (JOINED.test(char)) return 0
  if (EMOJI.test(char)) return 2
  const code = char.codePointAt(0) ?? 0

  return WIDE.some(([from, to]) => code >= from && code <= to) ? 2 : 1
}

/** The cells a text takes: its width as drawn, not its length. */
const sized = (text: string) => [...text].reduce((cells, char) => cells + cellsOf(char), 0)

/** The cells some spans take, side by side. */
const spanned = (spans: readonly Span[]) => spans.reduce((cells, span) => cells + sized(span.text), 0)

/** As much of the start of `text` as fits in `room` cells. */
const head = (text: string, room: number) => {
  let cells = 0
  let kept = ''
  for (const char of text) {
    cells += cellsOf(char)
    if (cells > room) break
    kept += char
  }

  return kept
}

/**
 * Text the model wrote, on one line: no control characters (bidi ones
 * included, which could reorder a row), no runs of spaces.
 */
const flat = (text: string) =>
  text.replace(/[\s\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim()

/** `text` in at most `room` cells, ending in an ellipsis when it is cut. */
const cut = (text: string, room: number) => {
  if (sized(text) <= room) return text

  return room <= 0 ? '' : `${head(text, room - 1)}…`
}

const pad = (text: string, room: number) => `${text}${' '.repeat(Math.max(0, room - sized(text)))}`

const widest = (texts: readonly string[], most: number) =>
  Math.min(most, Math.max(0, ...texts.map(sized)))

const colored = (sym: string): Span => {
  const color = SYMBOLS.find(([known]) => known === sym)?.[1]

  return { text: sym, ...(color === undefined ? {} : { color }) }
}

/** The spans in at most `width` cells: what crosses the edge ends in an ellipsis. */
export const fit = (spans: readonly Span[], width: number): Span[] => {
  if (spanned(spans) <= width) return [...spans]
  const kept: Span[] = []
  // One cell is the ellipsis's.
  let room = Math.max(0, width - 1)
  for (const span of spans) {
    if (room <= 0) break
    const text = head(span.text, room)
    kept.push({ ...span, text })
    room -= sized(text)
  }
  const last = kept.at(-1)
  if (last === undefined) return []

  return [...kept.slice(0, -1), { ...last, text: `${last.text.trimEnd()}…` }]
}

/**
 * How old the board was when the record's other facts were read, once that
 * is long enough to say: `12m old`. A board with no time, or one from the
 * future, says nothing.
 */
const ageOf = ({ board, updatedAt }: PulseRecord) => {
  const lag = Date.parse(updatedAt) - Date.parse(board?.writtenAt ?? '')
  // Not a number when either time does not read.
  if (!(lag >= LAG_MS)) return undefined
  const [n, unit] =
    lag < HOUR_MS ? [lag / MINUTE_MS, 'm'] : lag < DAY_MS ? [lag / HOUR_MS, 'h'] : [lag / DAY_MS, 'd']

  return `${Math.floor(n)}${unit} old`
}

/** The PR as `#12 ✔2/3`: its checks while it is open, how it ended after. */
const prOf = (pr: Pr): Span[] => {
  const [passed, total] = pr.checks.split('/')
  const ref: Span = { text: `#${pr.number}`, ...(LINKED.test(pr.url) ? { href: pr.url } : {}) }
  if (pr.state !== 'open') return [ref, { text: ` ${flat(pr.state)}`, isDim: true }]
  if (total === undefined || total === '0') return [ref]

  return [ref, { text: ` ✔${pr.checks}`, ...(passed === total ? { color: 'success' } : {}) }]
}

/**
 * The turn: `working` while one runs, or how the last one ended. The site's
 * own word on whether one runs comes first (the band has one); where it has
 * none (a pane, `isWorking` undefined) the record's does, and an idle chat
 * is not remarked on.
 */
const turnOf = (turn: Auto['turn'], isWorking: boolean | undefined): Span | undefined => {
  const isRunning = isWorking ?? turn === 'working'
  if (isRunning) return { text: 'working', color: 'claude' }
  if (turn === 'idle' || turn === 'working') {
    return isWorking === undefined ? undefined : { text: 'idle', isDim: true }
  }

  return {
    text: isWorking === undefined ? `last turn ${turn}` : turn,
    color: turn === 'aborted' ? 'warning' : 'error',
  }
}

/**
 * What code read for free, one group of spans to a fact: branch, PR, turn
 * and agents out; with `isFull` the changed files and commits ahead too.
 * Whatever the record does not have is left out, so outside git only the
 * turn and the agents are left.
 */
const factsOf = (auto: Auto, isWorking: boolean | undefined, isFull: boolean): Span[][] => {
  const turn = turnOf(auto.turn, isWorking)

  return [
    ...(auto.branch === undefined ? [] : [[{ text: flat(auto.branch) }]]),
    ...(isFull && (auto.dirty ?? 0) > 0 ? [[{ text: `${auto.dirty} changed` }]] : []),
    ...(isFull && (auto.ahead ?? 0) > 0 ? [[{ text: `${auto.ahead} ahead` }]] : []),
    ...(auto.pr === undefined ? [] : [prOf(auto.pr)]),
    ...(turn === undefined ? [] : [[turn]]),
    ...(auto.agentsOut > 0 ? [[{ text: `${agentsCount(auto.agentsOut)} out` }]] : []),
  ]
}

/**
 * The session's context fill and cost, as `ctx 42%` and `~$1.87`: the cost is
 * the engine's estimate, and says so. Whatever the record does not have is
 * left out.
 */
const usageSpans = (usage: Usage | undefined, isMetered = false): Span[][] => {
  const { contextPercent: percent, costUsd: usd } = usage ?? {}
  const color: Color | undefined =
    percent === undefined ? undefined : percent >= FULL ? 'error' : percent >= FILLING ? 'warning' : undefined
  const dollars = usd === undefined ? '' : usd < 100 ? usd.toFixed(2) : String(Math.round(usd))
  const hue = color === undefined ? {} : { color }

  return [
    ...(percent === undefined
      ? []
      : isMetered
        ? [meterOf(percent, color)]
        : [[{ text: `ctx ${percent}%`, ...hue }]]),
    ...(usd === undefined ? [] : [[{ text: `~$${dollars}`, isDim: true as const }]]),
  ]
}

/**
 * The context fill as a meter, `ctx ▰▰▱▱▱▱▱▱ 15%`: a fill under the warning
 * line is drawn green, and past it in the warning or error colour, as the
 * figure is. Any fill at all shows one cell.
 */
const meterOf = (percent: number, color: Color | undefined): Span[] => {
  const filled = Math.min(METER, Math.max(percent > 0 ? 1 : 0, Math.round((percent / 100) * METER)))

  return [
    { text: 'ctx ', isDim: true },
    { text: '▰'.repeat(filled), color: color ?? 'success' },
    { text: '▱'.repeat(METER - filled), isDim: true },
    { text: ` ${percent}%`, ...(color === undefined ? {} : { color }) },
  ]
}

/**
 * A section's rule across the pane, its label at the left: `─ Queue ──────`;
 * with a `trail`, that at the right, `─ Agents ──── ▶5 ✔2 ✖1 ─`, where it fits.
 */
const ruleOf = (label: string, width: number, trail: readonly Span[] = []): Line => {
  const rest = width - sized(label) - 3
  const ruled = rest - spanned(trail) - 3
  const isTrailed = trail.length > 0 && ruled >= 2

  return {
    spans: [
      { text: `${RULE} `, color: 'subtle' },
      { text: label, isDim: true, isBold: true },
      { text: ` ${RULE.repeat(Math.max(0, isTrailed ? ruled : rest))}`, color: 'subtle' },
      ...(isTrailed ? [{ text: ' ' }, ...trail, { text: ` ${RULE}`, color: 'subtle' as const }] : []),
    ],
  }
}

/**
 * A line with `right` at the pane's right edge, as far from `left` as room
 * allows; where both do not fit, `left` is cut to leave `right` whole, and
 * where `right` alone does not, it goes.
 */
const flushed = (left: readonly Span[], right: readonly Span[], width: number): Span[] => {
  const room = width - spanned(right)
  if (left.length === 0) return room < 0 ? fit(right, width) : [{ text: ' '.repeat(room) }, ...right]
  if (right.length === 0 || room < 8) return fit(left, width)
  const shown = fit(left, room - 1)

  return [...shown, { text: ' '.repeat(Math.max(1, room - spanned(shown))) }, ...right]
}

const agentsCount = (n: number) => `${n} agent${n === 1 ? '' : 's'}`

const joined = (groups: readonly Span[][], between: Span) =>
  groups.flatMap((group, i) => (i === 0 ? group : [between, ...group]))

/**
 * The board's symbols counted, as `✔3 ▶1 ✖1`: over the steps when the board
 * has them (the work in hand), over the queue when it does not.
 */
const countsOf = (rows: readonly { sym: string }[]) =>
  SYMBOLS.flatMap(([sym]) => {
    const n = rows.filter(row => row.sym === sym).length

    return n > 0 ? [[{ ...colored(sym), text: `${sym}${n}` }]] : []
  })

const headOf = (held: PulseRecord): Span => ({
  text: `◆ ${cut(flat(held.product), NAMED)}`,
  color: 'claude',
  isBold: true,
})

/**
 * The chat's name as the person last set it, else the board's title, unless
 * it only says the product over again.
 */
const titleOf = (held: PulseRecord) => {
  const title = flat(held.name ?? held.board?.title ?? '')

  return title.toLowerCase() === flat(held.product).toLowerCase() ? '' : title
}

// An answer is sent as the person's own prompt, and the model wrote the
// list. So none is offered that could be more than the words on its button:
// one opening with `!` (a shell command), `/` (a slash command) or `#`, or
// holding anything a person cannot see or that moves what they do see: a
// control character, a line or paragraph separator, a format character (the
// marks that reorder text, zero-width ones, tags), a private-use or lone
// surrogate code point, or anything Unicode says to draw as nothing.
const UNSAFE =
  /^\s*[!/#]|[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}\p{Default_Ignorable_Code_Point}]/u

/** The answers the board wrote that are not blank. */
const listed = (held: PulseRecord | null) =>
  (held?.board?.needsYou?.answers ?? []).filter(answer => answer.trim() !== '')

/**
 * The answers that may be sent: those the board wrote, less any that would
 * go out as more than the words a person reads on its button.
 */
export const offered = (held: PulseRecord | null) =>
  listed(held).filter(answer => !UNSAFE.test(answer) && sized(flat(answer)) <= ANSWER)

/** Names the board's question and its answers, so one that changed is told from one that did not. */
export const askedOf = (held: PulseRecord | null) => {
  const asked = held?.board?.needsYou

  return asked === undefined ? undefined : JSON.stringify([asked.question, asked.answers])
}

/** A text on one line and short enough for a button or a message: an answer whole, a question cut. */
export const labelOf = (text: string) => cut(flat(text), ANSWER)

/** The row to look at first: one waiting on the person, else failed, else running, else not done. */
const activeAt = (rows: readonly { sym: string }[]) => {
  const at = ['◆', '✖', '▶']
    .map(sym => rows.findIndex(row => row.sym === sym))
    .find(index => index >= 0)

  return at ?? Math.max(0, rows.findIndex(row => row.sym !== '✔'))
}

/**
 * The one row above the prompt. With a board: its title, its symbols
 * counted, its age when it lags, and the question it has for the person.
 * Without one: what code read for free. Where the question has answers to
 * pick from and `width` has the room, it ends in how to give one.
 *   ◆ lumen  Search rework  ✔3 ▶1 ✖1  needs you: Fix locale here or later?
 *   ◆ lumen  feat/search  #12 ✔2/3  idle  1 agent out
 */
export const rowOf = (held: PulseRecord, isWorking: boolean | undefined, width = 0): Span[] => {
  const { board } = held
  const gap: Span = { text: GAP }
  const usage = usageSpans(held.usage)
  if (board === undefined) {
    return joined([[headOf(held)], ...factsOf(held.auto, isWorking, false), ...usage], gap)
  }

  const title = cut(titleOf(held), NAMED)
  const counts = joined(countsOf(board.steps.length > 0 ? board.steps : board.units), { text: ' ' })
  const age = ageOf(held)
  const question = flat(board.needsYou?.question ?? '')
  const row = joined(
    [
      [headOf(held)],
      ...(title === '' ? [] : [[{ text: title }]]),
      ...(counts.length === 0 ? [] : [counts]),
      ...(age === undefined ? [] : [[{ text: age, isDim: true as const }]]),
      ...(question === ''
        ? []
        : [[{ text: 'needs you: ', color: 'warning', isBold: true as const }, { text: question }]]),
      // Last, so a row cut at its edge loses these before the question.
      ...usage,
    ],
    gap,
  )
  const hinted = [...row, gap, { text: HINT, isDim: true as const }]
  const fits = spanned(hinted) <= width

  return question !== '' && offered(held).length > 0 && fits ? hinted : row
}

/**
 * The rows of one table the pane draws, and a line for the rest. Where room
 * is short that is the row to look at first and the two after it.
 */
const capped = <Row extends { sym: string }>(
  rows: readonly Row[],
  isShort: boolean,
  drawn: (shown: readonly Row[]) => Line[],
): Line[] => {
  const most = isShort ? SHORT : ROWS
  const from = isShort ? Math.max(0, Math.min(activeAt(rows), rows.length - most)) : 0

  return [
    ...drawn(rows.slice(from, from + most)),
    ...(rows.length > most
      ? [{ spans: [{ text: `+${rows.length - most} more`, isDim: true as const }] }]
      : []),
  ]
}

/**
 * The queue table: symbol, name, state, and the reference, a link when it
 * has an address. The reference is last so that a terminal with no links of
 * its own, which spells the address out after it, leaves the columns alone.
 */
const unitsOf = (units: readonly Unit[], width: number, isShort: boolean): Line[] =>
  capped(units, isShort, shown => {
    const refs = widest(shown.map(unit => flat(unit.ref ?? '')), REF)
    const [names, states] = shared(
      shown.map(unit => flat(unit.name)),
      shown.map(unit => flat(unit.state)),
      width,
      width - 2 - GAP.length - (refs > 0 ? GAP.length + refs : 0),
    )

    return shown.map(unit => {
      const ref = cut(flat(unit.ref ?? ''), refs)
      const href = unit.url !== undefined && LINKED.test(unit.url) ? unit.url : undefined
      const state = cut(flat(unit.state), states)

      return {
        spans: [
          { ...colored(unit.sym), text: `${pad(cut(flat(unit.sym), 1), 1)} ` },
          { text: pad(cut(flat(unit.name), names), names) },
          { text: `${GAP}${ref === '' ? state : pad(state, states)}`, isDim: true as const },
          ...(ref === '' ? [] : [{ text: GAP }, { text: ref, ...(href === undefined ? {} : { href }) }]),
        ],
      }
    })
  })

/**
 * How a table's name column and the column after it share `room` cells: the
 * name as wide as its longest, unless both will not fit, when it keeps the
 * rest after the other's longest or its share of the pane's `width`,
 * whichever is more, but never so much that the other has under 4 cells
 * (or under its longest, where that is less). The other is as wide as its
 * longest, or what is left; whatever is still too long is cut.
 */
const shared = (names: readonly string[], others: readonly string[], width: number, room: number) => {
  const longest = widest(names, room)
  const other = widest(others, room)
  const name = Math.max(
    4,
    Math.min(longest, room - Math.min(4, other), Math.max(Math.floor(width * NAME_SHARE), room - other)),
  )

  return [name, Math.min(other, Math.max(4, room - name))] as const
}

/** The steps table: symbol, step, fact. */
const stepsOf = (steps: readonly Step[], width: number, isShort: boolean): Line[] =>
  capped(steps, isShort, shown => {
    const [names, facts] = shared(
      shown.map(step => flat(step.name)),
      shown.map(step => flat(step.fact)),
      width,
      width - 2 - GAP.length,
    )

    return shown.map(step => ({
      spans: [
        { ...colored(step.sym), text: `${pad(cut(flat(step.sym), 1), 1)} ` },
        { text: pad(cut(flat(step.name), names), names) },
        { text: `${GAP}${cut(flat(step.fact), facts)}`, isDim: true as const },
      ],
    }))
  })

/**
 * The board's question and what answers it: a button for each answer it
 * offers, or the one already sent, and under them why a press sent nothing.
 */
const askedLines = (held: PulseRecord, answered: Answered | undefined): Line[] => {
  const asked = held.board?.needsYou
  if (asked === undefined) return []
  const was = answered?.key === askedOf(held) ? answered : undefined
  const choices = offered(held).map((answer, index) => ({ index, label: labelOf(answer) }))
  const withheld = listed(held).length - choices.length

  return [
    {
      spans: [{ text: 'Needs you: ', color: 'warning', isBold: true }, { text: flat(asked.question) }],
      isWrapped: true,
    },
    ...(was?.sent !== undefined
      ? [{ spans: [{ text: `sent: ${labelOf(was.sent)}`, color: 'success' }] }]
      : choices.length > 0
        ? [{ spans: [], choices }]
        : []),
    ...(withheld === 0
      ? []
      : [
          {
            spans: [
              {
                text: `${withheld} ${withheld === 1 ? 'answer' : 'answers'} not offered: ${WITHHELD}`,
                isDim: true as const,
              },
            ],
            isWrapped: true as const,
          },
        ]),
    ...(was?.note === undefined
      ? []
      : [{ spans: [{ text: was.note, color: 'warning' }], isWrapped: true as const }]),
  ]
}

/**
 * The segments of a strip, as many to a line as fit in `width`, parted by a
 * separator that never ends or starts a line. A segment wider than a line
 * has one of its own, cut at the edge.
 */
const stripOf = (segments: readonly Span[][], width: number): Line[] => {
  const lines: Span[][] = []
  for (const segment of segments) {
    const last = lines.at(-1)
    if (last !== undefined && spanned(last) + sized(SEGMENT) + spanned(segment) <= width) {
      last.push({ text: SEGMENT, isDim: true }, ...segment)
    } else {
      lines.push([...segment])
    }
  }

  return lines.map(spans => ({ spans }))
}

/** How a band control is drawn: its whole label, its short one, or not at all. */
export type Control = 'full' | 'short' | 'none'

/** How the band draws its head: what is left of it, the trail, and the controls as it has room for. */
export type Band = { spans: Span[]; trail: Span[]; control: Control; all: Control; refresh: Control; handoff: Control }

/**
 * The head line laid out across a band `room` cells wide, a cell of padding
 * each side. The pane's control is `m: minimize` where the head fits beside
 * it, else the short `m: −`; with `hasAll`, the all-chats control beside it,
 * `a: all chats` or `a: all`, follows suit, and with `hasRefresh` the
 * refresh control, `r: refresh` or `r: ↻`, and with `hasHandoff` the
 * handoff control, `h: handoff` or `h: ↪`. The trail is kept whole, save
 * that with the controls short and under `HEAD_LEAST` cells left for the
 * head it gives way to its short form. The head is cut to what is left. A
 * pane narrower than `ROOMY` draws no control.
 */
export const bandOf = (
  { spans, trail = [], trailShort }: Line,
  room: number,
  hasControl: boolean,
  hasAll = false,
  hasRefresh = false,
  hasHandoff = false,
): Band => {
  const inner = room - 2
  const trailedOf = (shown: readonly Span[]) => (shown.length === 0 ? 0 : sized(GAP) + spanned(shown))
  const trailed = trailedOf(trail)
  const full = CONTROL + (hasAll ? ALL : 0) + (hasRefresh ? REFRESH : 0) + (hasHandoff ? HANDOFF : 0)
  const short = CONTROL_SHORT + (hasAll ? ALL_SHORT : 0) + (hasRefresh ? REFRESH_SHORT : 0) + (hasHandoff ? HANDOFF_SHORT : 0)
  const control: Control = !hasControl ? 'none' : spanned(spans) + trailed + full <= inner ? 'full' : 'short'
  const all: Control = hasControl && hasAll ? control : 'none'
  const refresh: Control = hasControl && hasRefresh ? control : 'none'
  const handoff: Control = hasControl && hasHandoff ? control : 'none'
  const isTight = (hasAll || hasRefresh || hasHandoff) && control === 'short' && inner - trailed - short < HEAD_LEAST
  const shown = isTight && trailShort !== undefined ? trailShort : trail
  const taken = trailedOf(shown) + (control === 'full' ? full : control === 'short' ? short : 0)

  return { spans: fit(spans, Math.max(0, inner - taken)), trail: shown, control, all, refresh, handoff }
}

/** How the pane is to draw the board. */
export type Pane = {
  /** The cells its tables are sized to. */
  width: number
  /** True for the few lines of a minimized pane. */
  isCompact: boolean
  /** True where rows are scarce, above the prompt: tables are cut to what matters now. */
  isShort: boolean
  /** What became of the board's question, when a press or a command has tried to answer it. */
  answered?: Answered
  /** What became of the ask for a board `/cockpit` made, while there is none. */
  asking?: string
  /** This chat's agents, out and finished, as last looked at. */
  agents?: readonly Agent[]
  /** When the agents were looked at, which their time out is counted to. */
  seenAt?: number
  /** This chat's workflow runs, as their events told them. */
  runs?: Runs
  /** The time the runs' ages are counted to; `seenAt` where left out. */
  now?: number
  /** The worktrees this chat and its agents work in, its own first. */
  worktrees?: readonly Worktree[]
}

/**
 * The board for the pane. Whole, top to bottom: product and title, what
 * code read for free, then the queue, the steps and the question as pulse
 * printed them, the question's answers as buttons. Minimized: the head with
 * the symbols counted, the row to look at first, and the question.
 */
export const paneOf = (
  held: PulseRecord,
  { width, isCompact, isShort, answered, asking, agents = [], seenAt = 0, runs, now = seenAt, worktrees = [] }: Pane,
): Line[] => {
  const { board, auto } = held
  const blank: Line = { spans: [] }
  const title = titleOf(held)
  const age = ageOf(held)
  const head: Span[] = [
    headOf(held),
    ...(title === '' ? [] : [{ text: `${GAP}${title}`, isBold: true as const }]),
  ]
  // The context fill and cost stay at the band's right, where nothing else
  // moves them: the fill a meter wherever the pane is wide enough for one.
  const usage = joined(usageSpans(held.usage, width >= METERED), { text: DOT, isDim: true })
  const usageShort = joined(usageSpans(held.usage), { text: DOT, isDim: true })
  const headLine = (spans: Span[]): Line => ({
    spans,
    isHead: true,
    ...(usage.length === 0 ? {} : { trail: usage }),
    ...(spanned(usageShort) < spanned(usage) ? { trailShort: usageShort } : {}),
  })
  // Beside the transcript, whole, the agents, the workflow runs and the
  // worktrees have sections of their own, and the summary its lines under the
  // strip. Each section is capped, so a swarm never pushes the board's own
  // sections off the pane.
  const isWhole = !isCompact && !isShort
  const out = isWhole ? agentsLines(agents, seenAt, width) : []
  const flows = isWhole ? runsLines(runs?.rows ?? [], runs?.earlier ?? 0, now, width) : []
  const flowing = (runs?.rows ?? []).filter(run => run.status === 'running').length
  // A pane is not told whether a turn is running. Its facts are segments of
  // a strip, which wraps between them. The agents out are counted in it
  // unless a section lists them.
  const factLine = stripOf(
    [
      ...factsOf(out.length > 0 ? { ...auto, agentsOut: 0 } : auto, undefined, true),
      ...(age === undefined ? [] : [[{ text: `board ${age}`, isDim: true as const }]]),
    ],
    width,
  )
  // The chat's own worktree alone says nothing the strip does not.
  const trees = isWhole && worktrees.length > 1 ? treesLines(worktrees, width) : []
  const sections = [
    ...out,
    ...(flows.length === 0 ? [] : [ruleOf('Workflows', width), ...flows]),
    ...(trees.length === 0 ? [] : [ruleOf('Worktrees', width), ...trees]),
  ]
  const summary = isWhole && board?.summary !== undefined ? summaryLines(board.summary, width) : []
  if (board === undefined) {
    return [
      headLine(head),
      ...factLine,
      ...sections,
      // An ask for a board says how it stands, minimized too; with none,
      // the whole pane says how to get one.
      ...(asking !== undefined
        ? [...(isCompact ? [] : [blank]), { spans: [{ text: asking, isDim: true as const }], isWrapped: true as const }]
        : isCompact
          ? []
          : [blank, { spans: [{ text: NO_BOARD, isDim: true as const }], isWrapped: true as const }]),
    ]
  }
  const asked = askedLines(held, answered)
  if (isCompact) {
    const counts = joined(countsOf(board.steps.length > 0 ? board.steps : board.units), { text: ' ' })
    const active = board.units[activeAt(board.units)]

    return [
      headLine(
        joined(
          [
            head,
            ...(counts.length === 0 ? [] : [counts]),
            ...(age === undefined ? [] : [[{ text: age, isDim: true as const }]]),
            ...(outOf(agents).length === 0 ? [] : [[{ text: agentsCount(outOf(agents).length), isDim: true as const }]]),
            ...(flowing === 0 ? [] : [[{ text: `wf ${flowing}`, isDim: true as const }]]),
          ],
          { text: GAP },
        ),
      ),
      ...(active === undefined ? [] : unitsOf([active], width, true)),
      ...asked,
    ]
  }
  // Where rows are scarce the parts follow one another with no line between.
  // Beside the transcript each table has a labelled rule over it, and the
  // question is a callout, framed so it stands out.
  const rule = (label: string) => (isShort ? [] : [ruleOf(label, width)])

  return [
    headLine(head),
    ...factLine,
    ...summary,
    ...sections,
    ...(board.units.length === 0 ? [] : [...rule('Queue'), ...unitsOf(board.units, width, isShort)]),
    ...(board.steps.length === 0 ? [] : [...rule('Steps'), ...stepsOf(board.steps, width, isShort)]),
    ...(asked.length === 0 ? [] : isShort ? asked : [{ spans: [], callout: asked }]),
  ]
}

/** A time gone by, in its largest whole unit: `42s`, `4m`, `3h`, `2d`. */
export const spanOf = (ms: number) => {
  const gone = Math.max(0, ms)
  const [n, unit] =
    gone < MINUTE_MS
      ? [gone / 1000, 's']
      : gone < HOUR_MS
        ? [gone / MINUTE_MS, 'm']
        : gone < DAY_MS
          ? [gone / HOUR_MS, 'h']
          : [gone / DAY_MS, 'd']

  return `${Math.floor(n)}${unit}`
}

/**
 * A text the model wrote in at most `most` lines of `width` cells, broken
 * between words; what does not fit ends the last line in an ellipsis.
 */
export const wrapped = (text: string, width: number, most: number): string[] => {
  const lines: string[] = []
  let line = ''
  for (const word of flat(text).split(' ').filter(one => one !== '')) {
    const next = line === '' ? word : `${line} ${word}`
    if (sized(next) <= width) {
      line = next
      continue
    }
    if (line !== '') lines.push(line)
    line = word
  }
  if (line !== '') lines.push(line)
  const kept = lines.slice(0, most).map(one => cut(one, width))
  if (lines.length > most && kept.length > 0) {
    const last = kept.length - 1
    kept[last] = sized(`${kept[last]}…`) <= width ? `${kept[last]}…` : cut(`${kept[last]}…`, width)
  }

  return kept
}

/** The board's summary, in at most two lines under the strip. */
const summaryLines = (summary: string, width: number): Line[] =>
  wrapped(summary, width, SUMMARY_LINES).map(text => ({ spans: [{ text }] }))

/** An agent type without its plugin: `orc:tier-max` is `tier-max`. */
const typeOf = (type: string) => flat(type).split(':').at(-1) || 'agent'

const basenameOf = (path: string) => path.replace(/\/+$/, '').split('/').at(-1) || path

/**
 * A tool call, short: its name and a little of its input, as `Bash git
 * status -s`, `Read lines.ts`, `Grep agentsOf`. A tool whose input says
 * nothing short is its name alone; an MCP tool, its own name.
 */
export const toolOf = (tool: string, input: Record<string, unknown>) => {
  const text = (key: string) => (typeof input[key] === 'string' ? flat(input[key] as string) : '')
  const words = (said: string) => said.split(' ').slice(0, TOOL_WORDS).join(' ')
  const host = (url: string) => /^[a-z]+:\/\/([^/?#]+)/i.exec(url)?.[1] ?? ''
  const name = tool.startsWith('mcp__') ? (tool.split('__').at(-1) ?? tool) : tool
  const said =
    tool === 'Bash' || tool === 'PowerShell'
      ? words(text('command'))
      : ['Read', 'Edit', 'Write', 'MultiEdit'].includes(tool)
        ? basenameOf(text('file_path'))
        : tool === 'NotebookEdit'
          ? basenameOf(text('notebook_path'))
          : tool === 'Grep' || tool === 'Glob'
            ? text('pattern')
            : tool === 'WebFetch'
              ? host(text('url'))
              : tool === 'WebSearch'
                ? text('query')
                : tool === 'Agent' || tool === 'Task'
                  ? text('description')
                  : tool === 'Skill'
                    ? text('skill')
                    : ''

  return cut(flat(said === '' ? name : `${name} ${said}`), TOOL_INPUT)
}

const AGENT_SYMS: Record<string, Span> = {
  running: { text: '▶', color: 'claude' },
  waiting: { text: '◆', color: 'warning' },
  failed: { text: '✖', color: 'error' },
  completed: { text: '✔', color: 'success' },
}
// An agent in one of these is out; `idle` and the ended ones are not.
const OUT: readonly string[] = ['pending', 'running', 'waiting']
// Up to this many agents out, each has a row of its own; past it they are
// grouped by type, a line to a type, at most `GROUPS` of them.
const AGENT_ROWS = 3
const GROUPS = 3
// The most agents in trouble (failed, or waiting on the person) with rows of
// their own beside the groups, or beside the agents out.
const PROBLEMS = 2
// The most workflow runs with a line each, and failed agents named under them.
const RUN_ROWS = 3
const RUN_FAILURES = 2

const outOf = (agents: readonly Agent[]) => agents.filter(agent => OUT.includes(agent.status))

/** The agents counted by how they stand, as the Agents rule's right end says: `▶5 ◆1 ✔2 ✖1`. */
const tallyOf = (agents: readonly Agent[]): Span[] =>
  joined(
    (
      [
        ['▶', agents.filter(agent => agent.status === 'running' || agent.status === 'pending').length],
        ['◆', agents.filter(agent => agent.status === 'waiting').length],
        ['✔', agents.filter(agent => agent.status === 'completed').length],
        ['✖', agents.filter(agent => agent.status === 'failed').length],
      ] as const
    ).flatMap(([sym, n]) => (n > 0 ? [[{ ...colored(sym), text: `${sym}${n}` }]] : [])),
    { text: ' ' },
  )

/**
 * Agents, a row each: how it stands, its type, how long it has been out,
 * what it is doing and the tool it last called.
 *   ▶ tier-max  4m  Review the parser         Bash git diff
 */
const agentRows = (shown: readonly Agent[], seenAt: number, width: number): Line[] => {
  const types = widest(shown.map(agent => typeOf(agent.type)), TYPED)
  const ages = shown.map(agent => (agent.startTime > 0 ? spanOf(seenAt - agent.startTime) : ''))
  const aged = widest(ages, 4)
  const tools = shown.map(agent => flat(agent.tool ?? ''))
  const hasTools = tools.some(tool => tool !== '')
  const room = width - 2 - types - GAP.length - (aged > 0 ? aged + GAP.length : 0) - (hasTools ? GAP.length : 0)
  const [whats, tooled] = shared(
    shown.map(agent => flat(agent.what)),
    tools,
    width,
    room,
  )

  return shown.map((agent, i) => ({
    spans: [
      { ...(AGENT_SYMS[agent.status] ?? { text: '·' }), text: `${AGENT_SYMS[agent.status]?.text ?? '·'} ` },
      { text: pad(cut(typeOf(agent.type), types), types), isBold: true as const },
      ...(aged > 0 ? [{ text: `${GAP}${pad(ages[i] ?? '', aged)}`, isDim: true as const }] : []),
      { text: `${GAP}${hasTools ? pad(cut(flat(agent.what), whats), whats) : cut(flat(agent.what), Math.max(4, room))}` },
      ...(hasTools ? [{ text: `${GAP}${cut(tools[i] ?? '', tooled)}`, isDim: true as const }] : []),
    ],
  }))
}

/**
 * The Agents section: its rule, counted at the right, then the agents out a
 * row each while there are at most `AGENT_ROWS`, and the failed ones under
 * them. Past that, the agents out (nested ones too: an agent's own
 * subagents are listed as any other) fold into a line per type, the most
 * out first, each with how many of its type finished and failed,
 *   ▶ tier-fast ×40 · ✔58 ✖2
 * and only the agents in trouble (waiting on the person, then failed) keep
 * a row, at most `PROBLEMS`. Nothing while none is out and none failed.
 */
const agentsLines = (agents: readonly Agent[], seenAt: number, width: number): Line[] => {
  const out = outOf(agents)
  const failed = agents.filter(agent => agent.status === 'failed')
  if (out.length === 0 && failed.length === 0) return []
  const rule = ruleOf('Agents', width, tallyOf(agents))
  const more = (n: number, what: string): Line[] =>
    n > 0 ? [{ spans: fit([{ text: `+${n} more ${what}`, isDim: true as const }], width) }] : []
  if (out.length <= AGENT_ROWS) {
    return [
      rule,
      ...agentRows([...out, ...failed.slice(0, PROBLEMS)], seenAt, width),
      ...more(failed.length - PROBLEMS, 'failed'),
    ]
  }
  const groups = [...new Set(out.map(agent => typeOf(agent.type)))]
    .map(type => {
      const all = agents.filter(agent => typeOf(agent.type) === type)

      return {
        type,
        out: all.filter(agent => OUT.includes(agent.status)).length,
        done: all.filter(agent => agent.status === 'completed').length,
        failed: all.filter(agent => agent.status === 'failed').length,
      }
    })
    .sort((a, b) => b.out - a.out || (a.type < b.type ? -1 : 1))
  // A last group that would only be a `+1 more` line is drawn instead.
  const listed = groups.length === GROUPS + 1 ? groups : groups.slice(0, GROUPS)
  const typed = widest(listed.map(group => group.type), TYPED)
  const rest = groups.slice(listed.length)
  const problems = [...out.filter(agent => agent.status === 'waiting'), ...failed]

  return [
    rule,
    ...listed.map(group => ({
      spans: fit(
        [
          { ...colored('▶'), text: '▶ ' },
          { text: pad(cut(group.type, typed), typed), isBold: true as const },
          { text: `${GAP}×${group.out}` },
          ...(group.done + group.failed === 0 ? [] : [{ text: DOT, isDim: true as const }]),
          ...joined(
            [
              ...(group.done === 0 ? [] : [[{ ...colored('✔'), text: `✔${group.done}` }]]),
              ...(group.failed === 0 ? [] : [[{ ...colored('✖'), text: `✖${group.failed}` }]]),
            ],
            { text: ' ' },
          ),
        ],
        width,
      ),
    })),
    ...(rest.length === 0
      ? []
      : [
          {
            spans: fit(
              [{ text: `+${rest.reduce((n, group) => n + group.out, 0)} more out, of ${rest.length} more types`, isDim: true }],
              width,
            ),
          },
        ]),
    ...agentRows(problems.slice(0, PROBLEMS), seenAt, width),
  ]
}

const RUN_SYMS: Record<Run['status'], Span> = {
  running: { text: '▶', color: 'claude' },
  completed: { text: '✔', color: 'success' },
  failed: { text: '✖', color: 'error' },
  killed: { text: '·' },
}
const RUN_ENDS: Record<Run['status'], string> = { running: '', completed: 'done', failed: 'failed', killed: 'stopped' }

/**
 * What a run has to show for itself: the agents it started, then, while it
 * runs, how many are done, once any agent's end has been seen (before that,
 * or where the engine never says, `running`), and how many failed.
 *   12 agents · 9 done · ✖2
 */
const runFacts = (run: Run): Span[] => {
  const isRunning = run.status === 'running'
  const started = run.agents === 0 ? (isRunning ? 'starting' : 'no agents') : agentsCount(run.agents)
  const counted = run.done + run.failed > 0

  return [
    { text: started },
    ...(isRunning && run.agents > 0
      ? [{ text: DOT, isDim: true as const }, counted ? { text: `${run.done} done` } : { text: 'running', isDim: true as const }]
      : []),
    ...(run.failed > 0 ? [{ text: DOT, isDim: true as const }, { ...colored('✖'), text: `✖${run.failed}` }] : []),
  ]
}

/**
 * The Workflows section's lines under its rule: the runs running, the newest
 * first, then those ended in the last five minutes, a line each, at most
 * `RUN_ROWS`; under a run, the agents of it seen to fail, at most
 * `RUN_FAILURES` in all; and a line at the right for the rest.
 *   ▶ review-changes   12 agents · 9 done            4m
 *       ✖ agent 37  failed                        1m ago
 *   ✔ eval-sweep       8 agents             done 2m ago
 *                                  +3 earlier runs
 * Nothing while no run is running or ended lately.
 */
const runsLines = (runs: readonly Run[], earlier: number, now: number, width: number): Line[] => {
  const recent = runs.filter(run => isRecent(run, now))
  if (recent.length === 0) return []
  const running = recent.filter(run => run.status === 'running').sort((a, b) => b.startedAt - a.startedAt)
  const done = recent.filter(run => run.status !== 'running').sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
  const shown = [...running, ...done].slice(0, RUN_ROWS)
  const named = widest(shown.map(run => flat(run.name)), FOLDER)
  const failures = shown
    .flatMap(run => run.failures.map(failure => ({ run, ...failure })))
    .sort((a, b) => b.at - a.at)
    .slice(0, RUN_FAILURES)
  const hidden = running.length - shown.filter(run => run.status === 'running').length
  const older = earlier + runs.filter(run => !isRecent(run, now)).length + done.filter(run => !shown.includes(run)).length
  const ago = (at: number) => `${spanOf(now - at)} ago`
  const fold = joined(
    [
      ...(hidden > 0 ? [[{ text: `+${hidden} more running`, isDim: true as const }]] : []),
      ...(older > 0 ? [[{ text: `+${older} earlier ${older === 1 ? 'run' : 'runs'}`, isDim: true as const }]] : []),
    ],
    { text: DOT, isDim: true },
  )

  return [
    ...shown.flatMap(run => {
      const sym = RUN_SYMS[run.status]
      const age =
        run.status === 'running'
          ? spanOf(now - run.startedAt)
          : `${RUN_ENDS[run.status]} ${ago(run.endedAt ?? now)}`

      return [
        {
          spans: flushed(
            [
              { ...sym, text: `${sym.text} ` },
              { text: pad(cut(flat(run.name), named), named), isBold: true as const },
              { text: GAP },
              ...runFacts(run),
            ],
            [{ text: age, isDim: true }],
            width,
          ),
        },
        ...failures
          .filter(failure => failure.run === run)
          .map(failure => ({
            spans: flushed(
              [{ text: '    ' }, { ...colored('✖'), text: '✖ ' }, { text: `agent ${failure.index}` }, { text: `${GAP}failed`, isDim: true as const }],
              [{ text: ago(failure.at), isDim: true }],
              width,
            ),
          })),
      ]
    }),
    ...(fold.length === 0 ? [] : [{ spans: flushed([], fold, width) }]),
  ]
}

/**
 * The worktrees, a row each: its folder, its branch, and its changed files.
 *   lumen-wt     feat/search       2 changed
 */
const treesLines = (worktrees: readonly Worktree[], width: number): Line[] => {
  if (worktrees.length === 0) return []
  const names = worktrees.map(tree => cut(flat(basenameOf(tree.top)), FOLDER))
  const branches = worktrees.map(tree => flat(tree.branch ?? '(detached)'))
  const dirties = worktrees.map(tree => (tree.dirty > 0 ? `${tree.dirty} changed` : 'clean'))
  const dirtied = widest(dirties, width)
  const [named, branched] = shared(names, branches, width, width - GAP.length * 2 - dirtied)

  return worktrees.map((tree, i) => ({
    spans: [
      { text: pad(cut(names[i] ?? '', named), named), isBold: true as const },
      { text: `${GAP}${pad(cut(branches[i] ?? '', branched), branched)}` },
      {
        text: `${GAP}${dirties[i] ?? ''}`,
        ...(tree.dirty > 0 ? { color: 'warning' as const } : { isDim: true as const }),
      },
    ],
  }))
}

/**
 * One chat from its record as read from disk, or none for a record that is
 * not one. A chat that has ended is one still, marked so, with no question.
 */
export const chatOf = (raw: unknown): Chat | undefined => {
  const record = (raw ?? {}) as Record<string, unknown>
  const auto = (record.auto ?? {}) as Record<string, unknown>
  const board = (record.board ?? undefined) as Record<string, unknown> | undefined
  const { sessionId, product, name, updatedAt } = record
  const isText = (value: unknown): value is string => typeof value === 'string'
  if (record.v !== 1 || !isText(sessionId) || sessionId === '' || !isText(product)) return undefined
  if (typeof auto !== 'object' || auto === null) return undefined
  const isEnded = auto.endedAt !== undefined
  const turn = (isText(auto.turn) && TURNS.includes(auto.turn) ? auto.turn : 'idle') as Chat['turn']
  const lastTurnAt = isText(auto.lastTurnAt) ? auto.lastTurnAt : ''
  const at = (value: unknown) => (isText(value) ? Date.parse(value) || 0 : 0)
  const rowsOf = (value: unknown) =>
    (Array.isArray(value) ? value : []).flatMap(row => {
      const sym = (row as { sym?: unknown } | null)?.sym

      return isText(sym) ? [sym] : []
    })
  const steps = rowsOf(board?.steps)
  const asked = (board?.needsYou ?? undefined) as { question?: unknown } | undefined
  const title = flat(isText(name) ? name : isText(board?.title) ? board.title : '')
  const percent = ((record.usage ?? {}) as { contextPercent?: unknown }).contextPercent
  const count = (value: unknown) => (Number.isInteger(value) && (value as number) > 0 ? (value as number) : 0)
  const agentsOut = count(auto.agentsOut)
  // Its swarm, from pulse 0.10.0 on; an older record's has none.
  const swarm = (typeof record.agents === 'object' && record.agents !== null ? record.agents : {}) as Record<string, unknown>
  const workflows = count(swarm.workflows)
  const { cwd, transcriptPath } = record
  const project = isText(transcriptPath) && transcriptPath.startsWith('/') ? transcriptPath.slice(0, transcriptPath.lastIndexOf('/')) : ''

  return {
    sessionId,
    product,
    title: title.toLowerCase() === flat(product).toLowerCase() ? '' : title,
    turn,
    syms: steps.length > 0 ? steps : rowsOf(board?.units),
    ...(!isEnded && isText(asked?.question) && asked.question.trim() !== '' ? { question: asked.question } : {}),
    ...(typeof percent === 'number' && Number.isFinite(percent) ? { contextPercent: Math.round(percent) } : {}),
    agentsOut,
    ...(workflows === 0
      ? {}
      : { workflows, workflowAgents: count(swarm.workflowAgents), workflowFailed: count(swarm.workflowFailed) }),
    lastTurnAt,
    lastAt: Math.max(at(updatedAt), at(auto.lastTurnAt), at(auto.turnStartedAt)),
    ...(isText(cwd) && cwd.startsWith('/') ? { cwd } : {}),
    ...(project === '' ? {} : { project }),
    ...(isEnded ? { isEnded: true as const } : {}),
    ...(Number.isInteger(auto.shells) && (auto.shells as number) >= 0 ? { shells: auto.shells as number } : {}),
  }
}

/** As recon sorts them: the chats that need you first, then the latest active, then by id. */
export const sortChats = (chats: readonly Chat[]): Chat[] =>
  [...chats].sort((a, b) => {
    const asked = Number(b.question !== undefined) - Number(a.question !== undefined)
    if (asked !== 0) return asked
    if (b.lastAt !== a.lastAt) return b.lastAt - a.lastAt

    return a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0
  })

/** How a chat stands, as one symbol: needs you, working, failed, else quiet. */
const chatSym = (chat: Chat): Span =>
  chat.question !== undefined
    ? colored('◆')
    : chat.turn === 'working' || chat.agentsOut > 0 || (chat.workflows ?? 0) > 0
      ? colored('▶')
      : chat.turn === 'idle'
        ? colored('·')
        : colored('✖')

/**
 * A chat's swarm on one line: its agents out, then its workflow runs
 * running and the agents they started, `▶2 · wf 2 (112 agents)`, with the
 * agents seen to fail, `wf 1 (40 agents, ✖2)`. None while it has neither.
 */
const swarmSpans = (chat: Chat): Span[] => {
  const workflows = chat.workflows ?? 0
  const failed = chat.workflowFailed ?? 0

  return joined(
    [
      ...(chat.agentsOut > 0 ? [[{ ...colored('▶'), text: `▶${chat.agentsOut}` }]] : []),
      ...(workflows > 0
        ? [
            [
              { text: `wf ${workflows} (${agentsCount(chat.workflowAgents ?? 0)}` },
              ...(failed > 0 ? [{ text: ', ' }, { ...colored('✖'), text: `✖${failed}` }] : []),
              { text: ')' },
            ],
          ]
        : []),
    ],
    { text: DOT, isDim: true },
  )
}

// The most ended chats the all-chats view lists, under their own rule.
const ENDED_ROWS = 10
// The where of a chat as its row's button says it, and the cells the widest takes.
const WHERE: Record<Pick['where'], string> = { here: 'here', open: 'open', ended: 'ended', unknown: '?' }
const WHERE_CELLS = 5
// How a live chat stands, in a word, and the cells the widest takes.
const STATE_CELLS = 5
// The most digits that pick a chat by its number.
const PICKED = 9

/**
 * Every chat, a row each: a button that picks it, saying where it runs (here,
 * open in another terminal, ended, `?` where that is not known) with its
 * number as its key, then how a live one stands (busy, idle, waits), how it
 * stands on its board, its product and title (a link to its page in recon),
 * its symbols counted, then its question, else its swarm (agents out and
 * workflow runs), else how long it has been quiet, and its context fill
 * last, so a narrow row loses the fill before the question. A chat of
 * another project, which this terminal cannot load, has its button dim.
 *   1: here   busy  ◆ lumen  Search rework  ✔3 ▶1  needs you: Fix locale here or later?  ctx 42%
 *   2: open   idle  ▶ skillz  pulse: one plugin  ▶2 · wf 2 (112 agents)
 *   3: ended        · shop  CSV export  ✔4  2h ago  ctx 12%
 */
export const chatsOf = (
  picks: readonly Pick[],
  { width, now, isHereBusy = false }: { width: number; now: number; isHereBusy?: boolean },
): Line[] =>
  picks.map((pick): Line => {
    const { chat, where, place, isSameProject } = pick
    const href = SAFE_ID.test(chat.sessionId) ? `${RECON}${chat.sessionId}` : undefined
    const linked = (text: string): Span => ({ text, ...(href === undefined ? {} : { href }) })
    const title = cut(chat.title, NAMED)
    const product = cut(flat(chat.product), NAMED / 2)
    const counts = joined(countsOf(chat.syms.map(sym => ({ sym }))), { text: ' ' })
    const percent = chat.contextPercent
    const age = Date.parse(chat.lastTurnAt)
    const isEnded = where === 'ended'
    const quiet = isEnded
      ? spanOf(now - chat.lastAt) === '' ? '' : `${spanOf(now - chat.lastAt)} ago`
      : `${chat.turn === 'idle' ? 'idle' : `last turn ${chat.turn}`}${Number.isNaN(age) ? '' : ` ${spanOf(now - age)}`}`
    const swarm = isEnded ? [] : swarmSpans(chat)
    const tail: Span[] =
      chat.question !== undefined && !isEnded
        ? [{ text: 'needs you: ', color: 'warning', isBold: true }, { text: flat(chat.question) }]
        : swarm.length > 0
          ? swarm
          : chat.turn === 'working' && !isEnded
            ? [{ text: 'working', color: 'claude' }]
            : quiet === ''
              ? []
              : [{ text: quiet, isDim: true }]
    const state =
      where === 'here'
        ? isHereBusy ? 'busy' : 'idle'
        : where === 'open'
          ? pick.live?.status === 'idle' ? 'idle' : pick.live?.status === 'waiting' ? 'waits' : 'busy'
          : ''
    const sym = isEnded ? { ...chatSym(chat), color: undefined, isDim: true as const } : chatSym(chat)
    const hotkey = place <= PICKED ? String(place) : undefined
    const label = hotkey === undefined ? `${place}: ${WHERE[where]}` : WHERE[where]
    // The button's own cells (`1: ` before a label with a hotkey), and the gap after it.
    const taken = (hotkey === undefined ? 0 : 3) + sized(label) + 1
    const row = joined(
      [
        [title === '' ? { ...linked(product), isBold: true } : { text: product, isBold: true }],
        ...(title === '' ? [] : [[linked(title)]]),
        ...(counts.length === 0 ? [] : [counts]),
        ...(tail.length === 0 ? [] : [tail]),
        ...usageSpans(percent === undefined ? undefined : { contextPercent: percent }),
      ],
      { text: GAP },
    )

    return {
      pick: {
        key: `chat-${chat.sessionId}`,
        label,
        ...(hotkey === undefined ? {} : { hotkey }),
        ...(isSameProject || where === 'here' ? {} : { isDim: true as const }),
      },
      spans: fit(
        [
          { text: ' '.repeat(Math.max(0, WHERE_CELLS - sized(WHERE[where]))) },
          { text: pad(state, STATE_CELLS), isDim: true },
          { text: ' ' },
          { ...sym, text: `${sym.text} ` },
          ...row,
        ],
        Math.max(0, width - taken),
      ),
    }
  })

/**
 * The chats the all-chats view draws a row for: the live ones up to `ROWS`
 * (a few above the prompt), then the ended ones up to `ENDED_ROWS` (none
 * above the prompt). A number past those picks nothing.
 */
export const shownOf = (picks: readonly Pick[], isShort = false) => {
  const live = picks.filter(pick => pick.where !== 'ended')
  const ended = picks.filter(pick => pick.where === 'ended')
  const shownLive = isShort ? live.slice(0, SHORT + 2) : live.slice(0, ROWS)
  const shownEnded = isShort ? [] : ended.slice(0, ENDED_ROWS)

  return { live, ended, shownLive, shownEnded, shown: [...shownLive, ...shownEnded] }
}

/**
 * The switcher's lines, spaced out: its status line and any more, then, after
 * a blank line, the command to copy where it offers one, and after another
 * its keys, and a blank line after. A question stands in a frame with its
 * yes and no. The blank lines stand above the prompt too: the note is short
 * and goes at `n`.
 */
export const switchingOf = (switching: Switching): Line[] => {
  const said: Line[] = switching.text.split('\n').map(text => ({ spans: [{ text }], isWrapped: true }))
  const gap: Line[] = [{ spans: [] }]
  if (switching.step === 'going') return said.map(line => ({ ...line, spans: line.spans.map(span => ({ ...span, isDim: true as const })) }))
  if (switching.step === 'asked') {
    return [
      {
        spans: [],
        callout: [
          ...said,
          ...gap,
          {
            spans: [],
            actions: [
              { key: 'switch-yes', label: 'yes', hotkey: 'y' },
              { key: 'switch-no', label: 'no', hotkey: 'n' },
            ],
          },
        ],
      },
    ]
  }
  const { command } = switching

  return [
    ...said,
    ...(command === undefined ? [] : [...gap, { spans: [{ text: command, color: 'claude' as const }], isWrapped: true as const }]),
    ...gap,
    {
      spans: [],
      actions: [
        ...(switching.canTab === true && switching.target !== undefined ? [{ key: 'switch-tab' as const, label: 'new tab', hotkey: 't' }] : []),
        ...(isCopyable(command) ? [{ key: 'switch-copy' as const, label: switching.isCopied === true ? 'copied' : 'copy', hotkey: 'c' }] : []),
        { key: 'switch-no', label: 'ok', hotkey: 'n' },
      ],
    },
    ...gap,
  ]
}

/**
 * The all-chats view: the head on its band, the switcher's question or note,
 * then every live chat (or one not known to be ended) under a rule, the ended
 * ones under their own, and the
 * new-chat button. Above the prompt, where rows are scarce, the ended ones
 * are left out.
 */
export const allOf = (
  held: PulseRecord,
  picks: readonly Pick[],
  {
    width,
    now,
    isShort,
    switching,
    isHereBusy = false,
  }: { width: number; now: number; isShort: boolean; switching?: Switching; isHereBusy?: boolean },
): Line[] => {
  const [head] = paneOf(held, { width, isCompact: false, isShort })
  const { live, ended, shownLive, shownEnded } = shownOf(picks, isShort)
  const more = (all: readonly Pick[], shown: readonly Pick[]): Line[] =>
    all.length > shown.length ? [{ spans: [{ text: `+${all.length - shown.length} more`, isDim: true }] }] : []
  const rows = (shown: readonly Pick[]) => chatsOf(shown, { width, now, isHereBusy })

  return [
    ...(head === undefined ? [] : [head]),
    ...(switching === undefined ? [] : switchingOf(switching)),
    ...(isShort ? [] : [ruleOf(`Chats (${live.length})`, width)]),
    ...(live.length === 0
      ? [{ spans: [{ text: 'No chats in the last 7 days.', isDim: true as const }] }]
      : [...rows(shownLive), ...more(live, shownLive)]),
    ...(shownEnded.length === 0
      ? []
      : [ruleOf(`Ended (${ended.length})`, width), ...rows(shownEnded), ...more(ended, shownEnded)]),
    { spans: [], actions: [{ key: 'switch-new', label: 'new chat', hotkey: '+' }] },
  ]
}
