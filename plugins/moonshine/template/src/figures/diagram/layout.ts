import { GROUP_PAD, union } from './geometry'
import { edgeKey, type Box, type DiagramSpec, type SpecGroup, type SpecNode } from './spec'
import { FONTS, textWidth } from './text'
import { isTile, nodeExtent, TILE } from './tile'

// Automatic layout for a DiagramSpec (ELK "layered", the usual choice for
// system and pipeline diagrams), merged with whatever the author has
// already arranged. ELK is loaded on demand: readers only pay for it when
// a diagram has nodes the author has never placed.

// Sized to the node label (.mn-dg-label: 15px heading font, 500) plus
// its padding, with slack so labels don't wrap.
const PAD = GROUP_PAD
// A horizontal flow wider than this (about what a wide desktop figure holds
// near full reading size) wraps into short left-to-right rows instead of
// forcing a tall vertical column.
const AUTO_WRAP_W = 1080
const ROW_TARGET_W = 780
const ROW_GAP_LINKED = 68
const ROW_GAP_PARALLEL = 36

export function nodeSize(label: string): { w: number; h: number } {
  const lines = label.split('\n')
  const w = Math.max(...lines.map((l) => textWidth(l, FONTS.node)))
  return { w: Math.max(104, Math.ceil(w + 48)), h: 52 + 22 * (lines.length - 1) }
}

export type Layout = {
  nodes: Record<string, Box>
  groups: Record<string, Box>
  // Groups whose box the layout widened on purpose (comparison rows made
  // the same width). `merge` keeps these instead of shrinking each group
  // back to its members.
  aligned?: string[]
}

// Visual bounds of a layout (boxes, tile labels, and groups), used to measure
// row spans and stack wrapped rows cleanly.
function layoutBounds(spec: DiagramSpec, layout: Layout): Box {
  const down = spec.direction === 'DOWN'
  let u: Box | null = null
  for (const n of spec.nodes) {
    const b = layout.nodes[n.id]
    if (b) u = union(u, nodeExtent(n, b, down))
  }
  for (const g of Object.values(layout.groups)) u = union(u, g)
  return u ?? { x: 0, y: 0, w: 0, h: 0 }
}

// Single-pass ELK layout (or grid for an unconnected vocabulary).
async function elkLayoutSingle(spec: DiagramSpec): Promise<Layout> {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const elk = new ELK()
  const groupIds = new Set((spec.groups ?? []).map((g) => g.id))
  // A tile is laid out as the room it and its label take up, then drawn
  // as the tile inside that room.
  const tileRoom = (n: SpecNode) => nodeExtent(n, { x: 0, y: 0, w: TILE, h: TILE }, spec.direction === 'DOWN')
  // A tile's links leave and arrive at the tile, not at the middle of the
  // room it shares with its label, so ELK is given ports at the tile's
  // centre line: tiles along a flow then line up and their links run
  // straight.
  const down = spec.direction === 'DOWN'
  const portId = (id: string, end: 'in' | 'out') => `port:${id}:${end}`
  const leaf = (n: SpecNode) => {
    if (isTile(n)) {
      const r = tileRoom(n)
      const width = r.w + 16
      const height = r.h + 8
      const cx = 8 - r.x + TILE / 2
      const cy = 4 - r.y + TILE / 2
      const port = (end: 'in' | 'out') => ({
        id: portId(n.id, end),
        width: 0,
        height: 0,
        x: down ? cx : end === 'in' ? 0 : width,
        y: down ? (end === 'in' ? 0 : height) : cy,
        layoutOptions: { 'elk.port.side': down ? (end === 'in' ? 'NORTH' : 'SOUTH') : end === 'in' ? 'WEST' : 'EAST' },
      })
      return { id: n.id, width, height, layoutOptions: { 'elk.portConstraints': 'FIXED_POS' }, ports: [port('in'), port('out')] }
    }
    const { w, h } = nodeSize(n.label)
    return { id: n.id, width: w, height: h }
  }
  const tiles = new Set(spec.nodes.filter(isTile).map((n) => n.id))
  const byId = new Map(spec.nodes.map((n) => [n.id, n]))
  const boxIn = (id: string, x: number, y: number, w: number, h: number): Box => {
    const n = byId.get(id)
    if (!n || !isTile(n)) return { x, y, w, h }
    const r = tileRoom(n)
    return { x: x + 8 - r.x, y: y + 4 - r.y, w: TILE, h: TILE }
  }
  // Nothing connected (a vocabulary: the pieces, before any figure links
  // them): a balanced grid in reading order, which a layered layout would
  // stack in one column. In narrow/DOWN mode keep 2–3 compact columns so
  // phones get a tidy grid instead of a tall single-column tower.
  if (!spec.edges.length && !(spec.groups ?? []).length) {
    const nodes: Record<string, Box> = {}
    const sizes = spec.nodes.map((n) => leaf(n))
    const gapX = down ? 16 : 24
    const gapY = down ? 18 : 22
    const cellW = Math.max(...sizes.map((s) => s.width), 0) + gapX
    const cellH = Math.max(...sizes.map((s) => s.height), 0) + gapY
    const targetW = down ? 316 : 650
    const maxCols = Math.max(1, Math.min(down ? 3 : 6, Math.floor((targetW + gapX) / cellW)))
    const numRows = Math.max(1, Math.ceil(spec.nodes.length / maxCols))
    const perRow = Math.max(1, Math.ceil(spec.nodes.length / numRows))
    spec.nodes.forEach((n, i) => {
      const s = sizes[i]
      const x = (i % perRow) * cellW + (cellW - s.width) / 2
      const y = Math.floor(i / perRow) * cellH
      nodes[n.id] = boxIn(n.id, x, y, s.width, s.height)
    })
    return { nodes, groups: {} }
  }
  // Top-level children in the order the spec first mentions them, a group
  // standing where its first member does, so the flow starts where the
  // spec does.
  const children: unknown[] = []
  const seen = new Set<string>()
  for (const n of spec.nodes) {
    if (n.group && groupIds.has(n.group)) {
      if (seen.has(n.group)) continue
      seen.add(n.group)
      children.push({
        id: `group:${n.group}`,
        layoutOptions: {
          'elk.padding': `[top=${PAD.top},left=${PAD.side},bottom=${PAD.bottom},right=${PAD.side}]`,
        },
        children: spec.nodes.filter((m) => m.group === n.group).map(leaf),
      })
    } else children.push(leaf(n))
  }
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': spec.direction ?? 'RIGHT',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.spacing.nodeNode': down ? '14' : '28',
      // Tiles are small and their links carry the labels, so they sit
      // closer than boxes do.
      'elk.layered.spacing.nodeNodeBetweenLayers': tiles.size ? '32' : '56',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.edgeLabels.inline': 'true',
      // Follow the spec's node order: the first node is where the flow
      // starts, and a feedback edge (last → first) is the one reversed.
      'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
    },
    children,
    edges: spec.edges
      .filter((e) => spec.nodes.some((n) => n.id === e.from) && spec.nodes.some((n) => n.id === e.to))
      .map((e) => ({
        id: edgeKey(e),
        sources: [tiles.has(e.from) ? portId(e.from, 'out') : e.from],
        targets: [tiles.has(e.to) ? portId(e.to, 'in') : e.to],
        labels: e.label ? [{ text: e.label, width: e.label.length * 7 + 12, height: 18 }] : [],
      })),
  }
  // elkjs types are loose; the result mirrors the input tree with x/y/width/height.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any = await elk.layout(graph as any)
  const nodes: Record<string, Box> = {}
  const groups: Record<string, Box> = {}
  for (const c of out.children ?? []) {
    if (String(c.id).startsWith('group:')) {
      groups[c.id.slice(6)] = { x: c.x, y: c.y, w: c.width, h: c.height }
      for (const k of c.children ?? []) {
        nodes[k.id] = boxIn(k.id, c.x + k.x, c.y + k.y, k.width, k.height)
      }
    } else {
      nodes[c.id] = boxIn(c.id, c.x, c.y, c.width, c.height)
    }
  }
  return { nodes, groups }
}

// Lay out partitioned node buckets as stacked left-to-right rows.
// When rows are independent comparison tracks (no cross-row edges, e.g.
// "Today" above "Proposed"), align matching step columns and unify outer
// group widths so compared items line up vertically.
async function layoutRows(spec: DiagramSpec, buckets: SpecNode[][], rowDir: 'RIGHT' | 'DOWN' = 'RIGHT'): Promise<Layout> {
  const rowOf = new Map<string, number>()
  buckets.forEach((b, ri) => b.forEach((n) => rowOf.set(n.id, ri)))
  const hasCrossEdges = spec.edges.some((e) => {
    const a = rowOf.get(e.from)
    const b = rowOf.get(e.to)
    return a !== undefined && b !== undefined && a !== b
  })
  const groupMap = new Map((spec.groups ?? []).map((g) => [g.id, g]))

  const built: { sub: DiagramSpec; layout: Layout; bounds: Box }[] = []
  for (const rowNodes of buckets) {
    if (!rowNodes.length) continue
    const ids = new Set(rowNodes.map((n) => n.id))
    const rowGroupIds = new Set(rowNodes.map((n) => n.group).filter((g): g is string => Boolean(g && groupMap.has(g))))
    const rowGroups: SpecGroup[] = [...rowGroupIds].map((id) => groupMap.get(id)!)
    const sub: DiagramSpec = {
      direction: rowDir,
      ...(rowGroups.length ? { groups: rowGroups } : {}),
      nodes: rowNodes,
      edges: spec.edges.filter((e) => ids.has(e.from) && ids.has(e.to)),
    }
    const raw = await elkLayoutSingle(sub)
    const b = layoutBounds(sub, raw)
    const nodes: Record<string, Box> = {}
    const groups: Record<string, Box> = {}
    for (const [id, box] of Object.entries(raw.nodes)) nodes[id] = { ...box, x: box.x - b.x, y: box.y - b.y }
    for (const [id, box] of Object.entries(raw.groups)) groups[id] = { ...box, x: box.x - b.x, y: box.y - b.y }
    built.push({ sub, layout: { nodes, groups }, bounds: { x: 0, y: 0, w: b.w, h: b.h } })
  }

  // Parallel comparison tracks (no cross-row edges): align columns when rows
  // have the same step count, and match outer group right-edges so stacked
  // comparison containers share one grid.
  if (rowDir === 'RIGHT' && !hasCrossEdges && built.length >= 2) {
    const counts = built.map((r) => r.sub.nodes.length)
    const sameCount = counts.every((c) => c === counts[0] && c >= 2)
    if (sameCount) {
      const ordered = built.map((r) =>
        [...r.sub.nodes].sort((a, b) => (r.layout.nodes[a.id]?.x ?? 0) - (r.layout.nodes[b.id]?.x ?? 0)),
      )
      // Align each step column to the furthest-right center across rows so
      // no row gets squeezed tighter than its own ELK spacing.
      const colCenter: number[] = []
      for (let ci = 0; ci < counts[0]; ci++) {
        let cx = 0
        for (let ri = 0; ri < built.length; ri++) {
          const box = built[ri].layout.nodes[ordered[ri][ci].id]
          if (box) cx = Math.max(cx, box.x + box.w / 2)
        }
        colCenter.push(cx)
      }
      for (let ri = 0; ri < built.length; ri++) {
        const r = built[ri]
        for (let ci = 0; ci < counts[0]; ci++) {
          const n = ordered[ri][ci]
          const box = r.layout.nodes[n.id]
          if (box) r.layout.nodes[n.id] = { ...box, x: Math.round(colCenter[ci] - box.w / 2) }
        }
        // Re-grow each group in this row to contain its aligned members.
        for (const g of r.sub.groups ?? []) {
          const members = r.sub.nodes
            .filter((n) => n.group === g.id)
            .map((n) => nodeExtent(n, r.layout.nodes[n.id], false))
          if (!members.length) continue
          const x0 = Math.min(...members.map((m) => m.x - PAD.side))
          const y0 = Math.min(...members.map((m) => m.y - PAD.top))
          const x1 = Math.max(...members.map((m) => m.x + m.w + PAD.side))
          const y1 = Math.max(...members.map((m) => m.y + m.h + PAD.bottom))
          r.layout.groups[g.id] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
        }
        r.bounds = layoutBounds(r.sub, r.layout)
      }
    }
    // Single-group comparison rows: match group left & right edges across rows.
    const singleGrouped = built.filter((r) => (r.sub.groups?.length ?? 0) === 1)
    if (singleGrouped.length >= 2) {
      const left = Math.min(...singleGrouped.map((r) => r.layout.groups[r.sub.groups![0].id].x))
      const right = Math.max(
        ...singleGrouped.map((r) => {
          const g = r.layout.groups[r.sub.groups![0].id]
          return g.x + g.w
        }),
      )
      for (const r of singleGrouped) {
        const gid = r.sub.groups![0].id
        const g = r.layout.groups[gid]
        r.layout.groups[gid] = { ...g, x: left, w: right - left }
        r.bounds = layoutBounds(r.sub, r.layout)
      }
    }
  }

  // Stack rows top to bottom with a clear channel between them.
  const aligned =
    rowDir === 'RIGHT' && !hasCrossEdges
      ? built.filter((r) => (r.sub.groups?.length ?? 0) === 1).map((r) => r.sub.groups![0].id)
      : []
  const gap = hasCrossEdges ? ROW_GAP_LINKED : ROW_GAP_PARALLEL
  const nodes: Record<string, Box> = {}
  const groups: Record<string, Box> = {}
  let y = 0
  for (const r of built) {
    const dx = -r.bounds.x
    const dy = y - r.bounds.y
    for (const [id, box] of Object.entries(r.layout.nodes)) nodes[id] = { ...box, x: box.x + dx, y: box.y + dy }
    for (const [id, box] of Object.entries(r.layout.groups)) groups[id] = { ...box, x: box.x + dx, y: box.y + dy }
    y += r.bounds.h + gap
  }
  return aligned.length >= 2 ? { nodes, groups, aligned } : { nodes, groups }
}

// Partition a wide single-row diagram into balanced short rows without
// splitting groups or parallel columns across rows.
function partitionForWrap(spec: DiagramSpec, single: Layout, spanW: number): SpecNode[][] | null {
  const numRows = Math.min(3, Math.max(2, Math.ceil(spanW / ROW_TARGET_W)))
  const groupIds = new Set((spec.groups ?? []).map((g) => g.id))

  // Prefer splitting at phase/group boundaries when the spec has 2+ groups.
  if (groupIds.size >= 2) {
    type Unit = { nodes: SpecNode[]; weight: number }
    const units: Unit[] = []
    const seen = new Set<string>()
    for (const n of spec.nodes) {
      if (n.group && groupIds.has(n.group)) {
        if (seen.has(n.group)) continue
        seen.add(n.group)
        const members = spec.nodes.filter((m) => m.group === n.group)
        const gb = single.groups[n.group]
        units.push({ nodes: members, weight: gb?.w ?? members.length * 140 })
      } else {
        const nb = single.nodes[n.id]
        units.push({ nodes: [n], weight: nb?.w ? nb.w + 80 : 120 })
      }
    }
    if (units.length >= 2) {
      const totalW = units.reduce((s, u) => s + u.weight, 0)
      const target = totalW / numRows
      const rows: SpecNode[][] = [[]]
      let curW = 0
      for (let i = 0; i < units.length; i++) {
        const u = units[i]
        const remainingRows = numRows - rows.length
        const remainingUnits = units.length - i
        if (rows[rows.length - 1].length > 0 && remainingRows > 0 && (curW + u.weight / 2 > target || remainingUnits <= remainingRows)) {
          rows.push([])
          curW = 0
        }
        rows[rows.length - 1].push(...u.nodes)
        curW += u.weight
      }
      if (rows.length >= 2) return rows
    }
  }

  // Otherwise split by ELK horizontal order, keeping same-column parallel
  // nodes together on one row.
  const sorted = [...spec.nodes].sort((a, b) => (single.nodes[a.id]?.x ?? 0) - (single.nodes[b.id]?.x ?? 0))
  const cols: SpecNode[][] = []
  for (const n of sorted) {
    const x = single.nodes[n.id]?.x ?? 0
    const last = cols[cols.length - 1]
    if (last && Math.abs((single.nodes[last[0].id]?.x ?? 0) - x) < 24) last.push(n)
    else cols.push([n])
  }
  if (cols.length < 4) return null
  const perRow = Math.ceil(cols.length / numRows)
  const rows: SpecNode[][] = []
  for (let i = 0; i < cols.length; i += perRow) {
    rows.push(cols.slice(i, i + perRow).flat())
  }
  return rows.length >= 2 ? rows : null
}

export async function elkLayout(spec: DiagramSpec): Promise<Layout> {
  const down = spec.direction === 'DOWN'

  // 1. Explicit row hints: on desktop stack horizontal rows; on phones
  // (`DOWN`) stack each row's vertical layout one under the other so
  // disconnected comparison tracks (Today / Proposed) don't sit side by side
  // and overflow the screen.
  const groupRow = new Map((spec.groups ?? []).filter((g) => g.row !== undefined).map((g) => [g.id, g.row!]))
  const hasRows = groupRow.size > 0 || spec.nodes.some((n) => n.row !== undefined)
  if (hasRows) {
    const byRow = new Map<number, SpecNode[]>()
    for (const n of spec.nodes) {
      const r = n.row ?? (n.group ? groupRow.get(n.group) : undefined) ?? 0
      byRow.set(r, [...(byRow.get(r) ?? []), n])
    }
    const keys = [...byRow.keys()].sort((a, b) => a - b)
    if (keys.length >= 2) {
      return layoutRows(spec, keys.map((k) => byRow.get(k)!), down ? 'DOWN' : 'RIGHT')
    }
  }

  // 2. Standard single-pass layout.
  const single = await elkLayoutSingle(spec)

  // 3. Auto-wrap long horizontal chains/phases into short left-to-right rows
  // instead of shipping a 1400px ribbon that collapses into a tall vertical column.
  if (!down && spec.edges.length > 0 && spec.nodes.length >= 6) {
    const b = layoutBounds(spec, single)
    if (b.w > AUTO_WRAP_W) {
      const buckets = partitionForWrap(spec, single, b.w)
      if (buckets) {
        const wrapped = await layoutRows(spec, buckets)
        const wb = layoutBounds(spec, wrapped)
        if (wb.w < b.w * 0.85) return wrapped
      }
    }
  }

  return single
}

export type Placement = {
  nodes: Record<string, Box & { unarranged: boolean }>
  groups: Record<string, Box>
}

// Merge rules (author wins by id):
// - a node with a saved box keeps it;
// - a node added after the author arranged gets its ELK position, shifted
//   by how far its arranged neighbours were moved, then nudged until it
//   clears every arranged node, and is flagged `unarranged`;
// - a group keeps its saved box but grows to contain its members.
export function merge(
  spec: DiagramSpec,
  elk: Layout | null,
  saved?: { nodes?: Record<string, Box>; groups?: Record<string, Box> } | null,
): Placement {
  const nodes: Placement['nodes'] = {}
  const delta = (id: string) => {
    const b = saved?.nodes?.[id]
    const e = elk?.nodes[id]
    return b && e ? { dx: b.x - e.x, dy: b.y - e.y } : null
  }
  const all = spec.nodes.map((n) => delta(n.id)).filter(Boolean) as { dx: number; dy: number }[]
  const anySaved = Boolean(saved?.nodes && Object.keys(saved.nodes).length)
  for (const n of spec.nodes) {
    const b = saved?.nodes?.[n.id]
    if (b) {
      // A saved position without a size (pre-0.9 saves) gets the label's.
      nodes[n.id] = { ...(b.w && b.h ? b : { ...b, ...(isTile(n) ? { w: TILE, h: TILE } : nodeSize(n.label)) }), unarranged: false }
      continue
    }
    const e = elk?.nodes[n.id] ?? { x: 0, y: 0, ...(isTile(n) ? { w: TILE, h: TILE } : nodeSize(n.label)) }
    const nbrs = spec.edges
      .flatMap((x) => (x.from === n.id ? [x.to] : x.to === n.id ? [x.from] : []))
      .map(delta)
      .filter(Boolean) as { dx: number; dy: number }[]
    const pool = nbrs.length ? nbrs : all
    const dx = pool.length ? pool.reduce((s, d) => s + d.dx, 0) / pool.length : 0
    const dy = pool.length ? pool.reduce((s, d) => s + d.dy, 0) / pool.length : 0
    nodes[n.id] = { ...e, x: e.x + dx, y: e.y + dy, unarranged: anySaved }
  }

  const hit = (a: Box, b: Box, m = 24) =>
    a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m
  const placed = Object.values(nodes).filter((v) => !v.unarranged)
  for (const v of Object.values(nodes).filter((v) => v.unarranged)) {
    for (let i = 0; i < 50 && placed.some((p) => hit(v, p)); i++) {
      if ((spec.direction ?? 'RIGHT') === 'RIGHT') v.y += v.h + 20
      else v.x += v.w + 20
    }
    placed.push(v)
  }

  const groups: Record<string, Box> = {}
  for (const g of spec.groups ?? []) {
    const members = spec.nodes.filter((n) => n.group === g.id).map((n) => nodeExtent(n, nodes[n.id], spec.direction === 'DOWN'))
    // Fully automatic and widened to match its neighbours: start from the
    // layout's box. Once the author has placed anything, groups follow
    // their members again.
    let box: Box | undefined = saved?.groups?.[g.id] ?? (!anySaved && elk?.aligned?.includes(g.id) ? elk.groups[g.id] : undefined)
    for (const m of members) {
      const x0 = Math.min(box?.x ?? Infinity, m.x - PAD.side)
      const y0 = Math.min(box?.y ?? Infinity, m.y - PAD.top)
      const x1 = Math.max(box ? box.x + box.w : -Infinity, m.x + m.w + PAD.side)
      const y1 = Math.max(box ? box.y + box.h : -Infinity, m.y + m.h + PAD.bottom)
      box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
    }
    if (box) groups[g.id] = box
  }
  return { nodes, groups }
}

// Whether the author has placed every node, so no layout is needed.
export const arranged = (spec: DiagramSpec, saved?: { nodes?: Record<string, Box> } | null) =>
  spec.nodes.every((n) => saved?.nodes?.[n.id])

// Lay out only when needed: if every node already has a saved box, ELK is
// never loaded. Nor is it when the build already laid this spec out
// (`prebuilt`, from virtual:moonshine-layouts), which is how a published
// article draws a diagram nobody has arranged.
export async function place(
  spec: DiagramSpec,
  saved?: { nodes?: Record<string, Box>; groups?: Record<string, Box> } | null,
  prebuilt?: Layout | null,
): Promise<Placement> {
  if (arranged(spec, saved)) return merge(spec, null, saved)
  if (prebuilt) return merge(spec, prebuilt, saved)
  try {
    return merge(spec, await elkLayout(spec), saved)
  } catch (err) {
    // A published build leaves ELK out when it laid every diagram out
    // itself. A spec it never saw (one built at run time) lands here.
    console.error('moonshine: no layout for this diagram; drawing it in a plain row', err)
    return merge(spec, rowLayout(spec), saved)
  }
}

// Every node in one row (or column), in spec order: readable, not good.
function rowLayout(spec: DiagramSpec): Layout {
  const nodes: Record<string, Box> = {}
  let at = 0
  const down = spec.direction === 'DOWN'
  for (const n of spec.nodes) {
    const { w, h } = isTile(n) ? { w: TILE + 90, h: TILE + 30 } : nodeSize(n.label)
    nodes[n.id] = down ? { x: 0, y: at, w: isTile(n) ? TILE : w, h: isTile(n) ? TILE : h } : { x: at, y: 0, w: isTile(n) ? TILE : w, h: isTile(n) ? TILE : h }
    at += (down ? h : w) + 48
  }
  return { nodes, groups: {} }
}

// The spec laid out for narrow screens (phones): always top-to-bottom so a
// vertical diagram never flips sideways and a horizontal one stacks cleanly.
export function narrowSpec(spec: DiagramSpec): DiagramSpec {
  return { ...spec, direction: 'DOWN' }
}
