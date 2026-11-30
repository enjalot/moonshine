import type { Plugin } from 'unified'
import type { Root, Element, ElementContent, RootContent, Text } from 'hast'

// Dev-only: put each open suggestion where its passage is. The nodes that
// render the passage are swapped for one <mn-suggestion> element, which
// SuggestionInline draws as the proposed change (or, for a remark, as the
// passage itself, marked), so the rest of the block reads on around it.
//
// What cannot be shown in place falls back to a card under the block
// (SuggestionCards): a passage that crosses top-level blocks (the article's
// children must stay one-to-one with markdown blocks, see BlockReorderLayer),
// one that overlaps another suggestion, and one whose text renders nothing.
// Those ids are left on the top-level node as `data.mnSgCards`. Suggestions
// on a figure are the figure's to show and are skipped here.

export type SuggestionItem = { id: string; range: [number, number]; hasChange: boolean }

export type SuggestionMark = {
  id: string
  // The suggestion's own source range.
  range: [number, number]
  // The source range the element stands in for: `range`, widened to whole
  // nodes where it starts or ends inside inline markup.
  shown: [number, number]
  // Stands in for block-level content (a list, a table, several paragraphs
  // of a quote) rather than a run of text.
  block: boolean
  // Stands in for everything in its paragraph, heading or list item.
  whole: boolean
}

type Options = { body: string; items: SuggestionItem[] }
type Parent = Root | Element
type Child = RootContent | ElementContent

const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']
const TEXT_BLOCKS = new Set(['p', 'li', ...HEADINGS])
// Elements a suggestion can sit inside.
const CONTAINERS = new Set(['p', 'li', 'ul', 'ol', 'blockquote', ...HEADINGS])
// Top-level blocks a suggestion can stand in for outright.
const REPLACEABLE = new Set(['ul', 'ol', 'blockquote', 'pre', 'table'])
const BLOCK_TAGS = new Set(['p', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'div', 'hr', ...HEADINGS])

function span(node: Child): [number, number] | null {
  const s = node.position?.start?.offset
  const e = node.position?.end?.offset
  return typeof s === 'number' && typeof e === 'number' ? [s, e] : null
}

function isElement(node: Child | undefined): node is Element {
  return node?.type === 'element'
}

function holds(node: Child, tag: string): boolean {
  if (!isElement(node)) return false
  return node.tagName === tag || node.children.some((c) => holds(c, tag))
}

function at(start: number, end: number): Element['position'] {
  // Only the offsets are read (here and by EditableBlock).
  return { start: { offset: start }, end: { offset: end } } as Element['position']
}

function place(tree: Root, body: string, item: SuggestionItem): boolean {
  const [a, b] = item.range
  const overlapping = (parent: Parent) =>
    parent.children.flatMap((c, i) => {
      const sp = span(c)
      return sp && sp[0] < b && sp[1] > a ? [i] : []
    })

  // Walk down to the innermost container that holds the whole passage.
  let parent: Parent = tree
  let hits = overlapping(parent)
  for (;;) {
    if (hits.length !== 1) break
    const child: Child = parent.children[hits[0]]
    const sp = span(child) as [number, number]
    if (!isElement(child) || !CONTAINERS.has(child.tagName) || sp[0] > a || sp[1] < b) break
    const inside = overlapping(child)
    if (inside.length === 0) break
    // A list is only entered for a passage inside one of its items; a
    // stand-in for several items would not be a list item itself.
    if ((child.tagName === 'ul' || child.tagName === 'ol') && inside.length !== 1) break
    parent = child
    hits = inside
  }
  if (hits.length === 0) return false
  const i0 = hits[0]
  const i1 = hits[hits.length - 1]
  if (parent.type === 'root') {
    const only = parent.children[i0]
    if (i0 !== i1 || !isElement(only) || !REPLACEABLE.has(only.tagName)) return false
  } else if (parent.tagName === 'ul' || parent.tagName === 'ol') {
    return false
  }
  const taken = parent.children.slice(i0, i1 + 1) as ElementContent[]
  if (taken.some((c) => holds(c, 'mn-suggestion') || holds(c, 'mn-figure'))) return false

  // Where the passage starts or ends inside a text node, split the node so
  // only the passage is taken. The source is compared, not just measured: a
  // text node's value can differ from its source (escapes, entities, the
  // indent of a wrapped list line), and then the whole node is taken.
  const before: Text[] = []
  const after: Text[] = []
  let shownStart = Math.min(a, (span(taken[0]) as [number, number])[0])
  let shownEnd = Math.max(b, (span(taken[taken.length - 1]) as [number, number])[1])
  const first = taken[0]
  if (first.type === 'text') {
    const s = (span(first) as [number, number])[0]
    const pre = body.slice(s, a)
    if (s < a && first.value.startsWith(pre)) {
      before.push({ type: 'text', value: pre, position: at(s, a) })
      taken[0] = { type: 'text', value: first.value.slice(pre.length), position: at(a, shownEnd) }
      shownStart = a
    }
  }
  const last = taken[taken.length - 1]
  if (last.type === 'text') {
    const [s, e] = span(last) as [number, number]
    const post = body.slice(b, e)
    if (b < e && post.length < last.value.length && last.value.endsWith(post)) {
      after.push({ type: 'text', value: post, position: at(b, e) })
      taken[taken.length - 1] = {
        type: 'text',
        value: last.value.slice(0, last.value.length - post.length),
        position: at(s, b),
      }
      shownEnd = b
    }
  }

  const block = parent.type === 'root' || taken.some((c) => isElement(c) && BLOCK_TAGS.has(c.tagName))
  const whole =
    !block &&
    parent.type === 'element' &&
    TEXT_BLOCKS.has(parent.tagName) &&
    before.length === 0 &&
    after.length === 0 &&
    !parent.children.some((c, i) => (i < i0 || i > i1) && span(c))
  const mark: SuggestionMark = { id: item.id, range: [a, b], shown: [shownStart, shownEnd], block, whole }
  const el: Element = {
    type: 'element',
    tagName: 'mn-suggestion',
    properties: {},
    // A remark keeps the passage as rendered; a change is drawn as a diff.
    children: item.hasChange ? [] : taken,
    position: at(shownStart, shownEnd),
  }
  ;(el as { data?: unknown }).data = { mnSg: mark }
  parent.children.splice(i0, i1 - i0 + 1, ...before, el, ...after)
  return true
}

const rehypeSuggestions: Plugin<[Options], Root> =
  ({ body, items }) =>
  (tree) => {
    const cards = new Map<number, string[]>()
    for (const item of [...items].sort((x, y) => x.range[0] - y.range[0])) {
      // The top-level node the passage starts in (else the nearest before).
      let home = -1
      tree.children.forEach((c, i) => {
        const sp = span(c)
        if (sp && sp[0] <= item.range[0]) home = i
      })
      const top = tree.children[home]
      if (isElement(top) && top.tagName === 'mn-figure') continue
      if (place(tree, body, item)) continue
      if (home >= 0) cards.set(home, [...(cards.get(home) ?? []), item.id])
    }
    for (const [i, ids] of cards) {
      const node = tree.children[i] as { data?: Record<string, unknown> }
      node.data = { ...node.data, mnSgCards: ids }
    }
  }

export default rehypeSuggestions
