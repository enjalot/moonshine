import type { Plugin } from 'unified'
import type { Root, Element, ElementContent, RootContent, Text } from 'hast'
import type { SlopSpan } from './slop'

// Dev-only: wrap flagged slop spans inside rendered prose text nodes in
// `<mn-slop>` elements so SlopMark can draw wavy-red underlines on Moonshine's
// Source Serif 4 body type without changing block structure or interfering
// with EditableBlock, BlockReorderLayer, or open SuggestionInline diffs.

type Options = { body: string; spans: SlopSpan[] }
type Parent = Root | Element
type Child = RootContent | ElementContent

export type SlopMarkData = {
  kind: SlopSpan['kind']
  rule: string
  label: string
  start: number
  end: number
}

const SKIP_TAGS = new Set([
  'mn-figure',
  'mn-inline-viz',
  'mn-cite',
  'mn-suggestion',
  'mn-slop',
  'code',
  'pre',
  'kbd',
  'samp',
  'script',
  'style',
  'math',
  'svg',
])

function isElement(node: Child | undefined): node is Element {
  return node?.type === 'element'
}

function hasKatexClass(el: Element): boolean {
  const cls = el.properties?.className
  if (Array.isArray(cls)) return cls.some((c) => String(c).includes('katex'))
  if (typeof cls === 'string') return cls.includes('katex')
  return false
}

function at(start: number, end: number): Element['position'] {
  return { start: { offset: start }, end: { offset: end } } as Element['position']
}

function splitTextNode(textNode: Text, body: string, sortedSpans: SlopSpan[]): ElementContent[] | null {
  const ns = textNode.position?.start?.offset
  const ne = textNode.position?.end?.offset
  if (typeof ns !== 'number' || typeof ne !== 'number' || ns >= ne) return null

  const overlapping = sortedSpans.filter((sp) => sp.start < ne && sp.end > ns)
  if (overlapping.length === 0) return null

  const val = textNode.value
  const rawSlice = body.slice(ns, ne)

  // Fast path: 1:1 offset correspondence between hast Text.value and markdown slice.
  if (val === rawSlice) {
    const out: ElementContent[] = []
    let cursor = ns
    for (const sp of overlapping) {
      const a = Math.max(ns, sp.start)
      const b = Math.min(ne, sp.end)
      if (a < cursor || a >= b) continue
      if (a > cursor) {
        out.push({
          type: 'text',
          value: val.slice(cursor - ns, a - ns),
          position: at(cursor, a),
        })
      }
      const el: Element = {
        type: 'element',
        tagName: 'mn-slop',
        properties: {},
        children: [{ type: 'text', value: val.slice(a - ns, b - ns), position: at(a, b) }],
        position: at(a, b),
      }
      ;(el as { data?: unknown }).data = {
        mnSlop: { kind: sp.kind, rule: sp.rule, label: sp.label, start: sp.start, end: sp.end } satisfies SlopMarkData,
      }
      out.push(el)
      cursor = b
    }
    if (cursor === ns) return null
    if (cursor < ne) {
      out.push({
        type: 'text',
        value: val.slice(cursor - ns),
        position: at(cursor, ne),
      })
    }
    return out
  }

  // Fallback for escaped/wrapped text nodes (e.g. wrapped list lines where indent spaces
  // collapse): locate each span's literal text sequentially in `val`.
  const out: ElementContent[] = []
  let valCursor = 0
  let matchedAny = false
  for (const sp of overlapping) {
    if (sp.start < ns || sp.end > ne) continue
    const needle = sp.text.replace(/\r?\n\s*/g, '\n')
    let idx = val.indexOf(sp.text, valCursor)
    let len = sp.text.length
    if (idx === -1 && needle !== sp.text) {
      idx = val.indexOf(needle, valCursor)
      len = needle.length
    }
    if (idx === -1) continue
    if (idx > valCursor) {
      out.push({ type: 'text', value: val.slice(valCursor, idx) })
    }
    const el: Element = {
      type: 'element',
      tagName: 'mn-slop',
      properties: {},
      children: [{ type: 'text', value: val.slice(idx, idx + len) }],
      position: at(sp.start, sp.end),
    }
    ;(el as { data?: unknown }).data = {
      mnSlop: { kind: sp.kind, rule: sp.rule, label: sp.label, start: sp.start, end: sp.end } satisfies SlopMarkData,
    }
    out.push(el)
    valCursor = idx + len
    matchedAny = true
  }
  if (!matchedAny) return null
  if (valCursor < val.length) {
    out.push({ type: 'text', value: val.slice(valCursor) })
  }
  return out
}

function walk(parent: Parent, body: string, spans: SlopSpan[]) {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i]
    if (isElement(child)) {
      if (SKIP_TAGS.has(child.tagName) || hasKatexClass(child)) continue
      walk(child, body, spans)
    } else if (child.type === 'text') {
      const replacement = splitTextNode(child, body, spans)
      if (replacement) {
        parent.children.splice(i, 1, ...(replacement as RootContent[]))
        i += replacement.length - 1
      }
    }
  }
}

const rehypeSlop: Plugin<[Options], Root> =
  ({ body, spans }) =>
  (tree) => {
    if (!spans.length) return
    const sorted = [...spans].sort((a, b) => a.start - b.start)
    walk(tree, body, sorted)
  }

export default rehypeSlop
