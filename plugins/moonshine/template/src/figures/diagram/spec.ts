// The agent-facing diagram spec, and the author-owned bake it pairs with.
//
// An agent (or a person typing) writes a DiagramSpec in a figure file:
// node ids, labels, kinds, groups, edges. That is the machine-owned
// SEMANTICS. Ids are stable handles: they are the keys the author's
// arrangement is merged on, and the part ids that
// `:term[word]{to=figure-id.node-id}` highlights. Rename one only when you
// mean "this is a different thing now".
//
// The author arranges it in the dev-only diagram editor: positions,
// sizes, which side an edge attaches to, where its label sits,
// text/note annotations, and the crop frame readers see. Saving writes
// that ARRANGEMENT to content/figures/<figure-id>.json; readers get a live
// SVG diagram built from spec + arrangement. Never hand-edit the arrangement; it is
// the author's surface, like their prose.
//
// The author can change the structure too (add, rename, connect, delete
// boxes) in the same editor. That saves the whole spec into the JSON
// (`spec`), and from then on the JSON copy is the one drawn: the spec in
// code is ignored. `specFrom` records which code spec it started from, so
// the dev bar can say when the code has changed since. A diagram added in
// the browser ("+" → Diagram, built-in `kind=diagram`) has no figure file
// and keeps its spec in the JSON from the start. Either way, an agent
// answering a comment edits that `spec`.

export type NodeKind = 'process' | 'data' | 'store' | 'external' | 'decision' | 'accent' | 'note'

export type SpecNode = {
  id: string
  label: string
  kind?: NodeKind
  group?: string
  // Optional reader-facing detail, shown when a reader hovers or focuses
  // the node.
  detail?: string
  // What the tile shows: a built-in glyph name (see glyphs.tsx), any
  // Tabler icon as `tabler:<name>` (tabler.io/icons), or any other text,
  // which is drawn as written (an emoji). With one, the node is a tile:
  // a rounded square holding the glyph, with the label outside it. The
  // label is part of the node and moves with it. Use one glyph per kind of
  // thing, so two nodes with the same glyph differ only by their label.
  icon?: string
  // Where a tile's label sits (default below).
  labelSide?: 'below' | 'above' | 'left' | 'right'
  // The glyph's hue: one of the families in tokens.css (`flow`, `data`,
  // `control`, `access`), saying what kind of thing this is.
  tone?: string
  // A short mark on the tile's corner, such as a count ("4").
  badge?: string
  // Dashed outline: not there yet, or proposed. Say which in the caption.
  dashed?: boolean
  // Optional row index (e.g. 1, 2) for multi-row left-to-right layouts.
  // Inherits its group's row when unset.
  row?: number
}

export type SpecEdge = {
  // Defaults to `${from}--${to}`; set one when two edges join the same pair.
  id?: string
  from: string
  to: string
  label?: string
  dashed?: boolean
  // Marching-ants animation, for edges that carry a flow the prose is about.
  animated?: boolean
  // What the link carries, as a colour family from tokens.css (`flow`,
  // `data`, `control`, `access`). Leave unset for a plain link.
  family?: string
  // Which ends have an arrowhead (default `end`). `both` is a two-way
  // link; `none` is an undirected one. The label's direction marks follow.
  arrows?: 'end' | 'start' | 'both' | 'none'
}

export type SpecGroup = {
  id: string
  label: string
  // How the boundary is drawn: an outline (default), four corner marks, a
  // tinted area, or a dashed outline.
  style?: 'box' | 'corners' | 'tint' | 'dashed'
  // A colour family for the boundary and its label (see SpecNode.tone).
  tone?: string
  // Optional row index (e.g. 1, 2) to stack phase groups or before/after
  // tracks into separate horizontal rows.
  row?: number
}

export type DiagramSpec = {
  // Flow direction for the automatic layout.
  direction?: 'RIGHT' | 'DOWN'
  groups?: SpecGroup[]
  nodes: SpecNode[]
  edges: SpecEdge[]
}

export type Box = { x: number; y: number; w: number; h: number }

// Margins around everything drawn, giving the reader frame.
export type Pad = { top: number; right: number; bottom: number; left: number }

export type Side = 'top' | 'right' | 'bottom' | 'left'

// How one edge is drawn: which side of each box it attaches to (omitted =
// the router picks), and where along it the label sits (0..1; omitted =
// the router picks a spot clear of the boxes).
export type EdgeArrangement = { source?: Side; target?: Side; labelAt?: number }

// Author-added text on a diagram. `note` is a tinted sticky; `text` is a
// bare label. Ids are stable term targets too.
export type Annotation = {
  id: string
  kind: 'text' | 'note'
  text: string
  x: number
  y: number
  w: number
  h: number
}

export type BakedDiagram = {
  figure: string
  // Page-space boxes of spec nodes and groups, by spec id. Nodes missing
  // here (added to the spec later) are placed automatically.
  nodes?: Record<string, Box>
  groups?: Record<string, Box>
  // Per-edge attachment sides and label position, by edge key.
  edges?: Record<string, EdgeArrangement>
  annotations?: Annotation[]
  // What readers see: everything drawn plus these margins (default 16
  // each; negative crops). See frameFor in geometry.ts.
  framePad?: Pad
  // Pre-0.9.1: a fixed frame box. Still honored; the editor converts it
  // to framePad on the next save.
  frame?: Box
  // Optional second arrangement for narrow screens (see DiagramFigure),
  // saved from the editor's "narrow" tab. Without one, narrow screens get
  // an automatic top-to-bottom layout of the spec.
  narrow?: Arrangement
  // The spec, once the author has edited the structure (see above).
  spec?: DiagramSpec
  specFrom?: string
}

// The arrangement half of a BakedDiagram, on its own.
export type Arrangement = Pick<BakedDiagram, 'nodes' | 'groups' | 'edges' | 'annotations' | 'framePad' | 'frame'>

export const edgeKey = (e: SpecEdge) => e.id ?? `${e.from}--${e.to}`

// A short fingerprint of a spec, for `specFrom`.
export function specHash(spec: DiagramSpec): string {
  const str = JSON.stringify(spec)
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}
