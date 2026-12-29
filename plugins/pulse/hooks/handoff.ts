import type { EngineInterface } from 'claude-code'

// The handoff's own reckoning, each step tested alone: where a chat's note is
// kept, the note in the turn that wrote it, the prompt the new chat starts
// from, and how that prompt reaches the person.

/** What the starter prompt is by default; `{note}` stands for the note's path. */
export const STARTER = 'Continue from {note}'

// A chat id as it may go into a file name; any other has no note.
const SAFE_ID = /^[A-Za-z0-9_-]+$/
// The note's first line, and the one section it must carry: the step to take next.
const HEAD = /^# Handoff\b[^\n]*$/m
const NEXT = /^## Next[ \t]*$/m
// A fence line, which a note wrapped in a code block ends on.
const FENCE = /^\s*(```|~~~)/

/** Where a chat's handoff note is kept, one per chat; none for an id unfit for a file name. */
export const notePathOf = (home: string | undefined, sessionId: string) =>
  home === undefined || !home.startsWith('/') || !SAFE_ID.test(sessionId)
    ? undefined
    : `${home.replace(/\/+$/, '')}/.claude/pulse/handoff/${sessionId}.md`

/**
 * The note in the answer of the turn that wrote it: from its `# Handoff`
 * heading to the end, with a fence it was wrapped in taken off. None where
 * the answer has no such heading, or no `## Next` section with a line in it.
 */
export const noteIn = (answer: unknown) => {
  if (typeof answer !== 'string') return undefined
  const head = HEAD.exec(answer)
  if (head === null) return undefined
  const isFenced = answer.slice(0, head.index).split('\n').some(line => FENCE.test(line))
  const lines = answer.slice(head.index).trimEnd().split('\n')
  if (isFenced && FENCE.test(lines.at(-1) ?? '')) lines.pop()
  const note = lines.join('\n').trimEnd()
  const next = NEXT.exec(note)
  if (next === null) return undefined
  // The next step is the one thing a new chat cannot do without.
  const after = (note.slice(next.index + next[0].length).split(/^## /m)[0] ?? '').trim()
  if (after === '' || /^[-*]?\s*none\.?$/i.test(after)) return undefined

  return `${note}\n`
}

/**
 * The new chat's starter prompt: the template the person set (the default
 * where none is set, or it is blank), its `{note}` the note's path; a
 * template with no `{note}` has the path after it.
 */
export const starterOf = (template: unknown, path: string) => {
  const text = typeof template === 'string' && template.trim() !== '' ? template.trim() : STARTER

  return text.includes('{note}') ? text.replaceAll('{note}', path) : `${text} ${path}`
}

/**
 * Puts the starter where the person can send it (a declaration, so the
 * engine can follow `$` into it from the hooks module): in the new chat's prompt
 * box while it is empty, else on the clipboard through `copy`, so nothing the
 * person typed meanwhile is written over. Says which: `filled`, `copied`,
 * or `shown` where neither took it and it must be shown to copy by hand.
 * A mod can submit a prompt too, but the person's press went on the turn
 * that wrote the note, so a starter sent now would not be theirs: it is
 * left for them to send.
 */
export async function seed(
  $: EngineInterface,
  starter: string,
  copy: (text: string) => Promise<boolean>,
): Promise<'filled' | 'copied' | 'shown'> {
  const box = await $.prompt.read().catch(() => ({ text: '' }))
  const filled = box.text.trim() === '' ? await $.prompt.fill({ text: starter }).catch(() => undefined) : undefined
  if (filled?.isFilled === true) return 'filled'

  return (await copy(starter)) ? 'copied' : 'shown'
}
