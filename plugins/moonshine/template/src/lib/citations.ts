import { createContext, useContext } from 'react'

// Citations: `:cite[key]` in the prose, the work it names in
// content/references.json, and a numbered References list at the end of
// the article that the template writes itself.
//
//   { "umap": { "authors": "Leland McInnes, John Healy, James Melville",
//               "title": "UMAP: Uniform Manifold Approximation and Projection",
//               "venue": "arXiv:1802.03426", "year": 2018,
//               "url": "https://arxiv.org/abs/1802.03426" } }
//
// Only `title` is required. A project that cites nothing has no file.
export type Reference = {
  title: string
  authors?: string
  venue?: string
  year?: number | string
  url?: string
  // Anything worth saying about the source: which section, what it shows.
  note?: string
}

const files = import.meta.glob<Record<string, Reference>>('../../content/references.json', {
  eager: true,
  import: 'default',
})
export const references: Record<string, Reference> = Object.values(files)[0] ?? {}

// The keys in a `:cite[a;b]` label.
export function citeKeys(label: string): string[] {
  return label
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

// Numbers follow first appearance in the article body. Cite and References
// read the same order, so [3] in the prose is entry 3 in the list and the
// two cannot drift apart.
export function citeOrder(body: string): string[] {
  const order: string[] = []
  // A `:cite[...]` shown as code (an article about citing) is not one.
  const prose = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
  for (const m of prose.matchAll(/:cite\[([^\]]+)\]/g)) {
    for (const k of citeKeys(m[1])) if (!order.includes(k)) order.push(k)
  }
  return order
}

export const CiteOrderContext = createContext<string[]>([])

export function useCiteNumber(key: string): number | null {
  const i = useContext(CiteOrderContext).indexOf(key)
  return i === -1 ? null : i + 1
}

// The id of a reference's entry in the list (the target of its numbers).
export const refId = (key: string) => `ref-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`
