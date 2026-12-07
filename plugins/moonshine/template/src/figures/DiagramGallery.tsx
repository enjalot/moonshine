import type { FigureProps } from './registry'
import DiagramFigure, { type DiagramSpec } from './DiagramFigure'

// The diagrams on the "Diagrams" page (content/diagrams.md): one small
// spec per thing the built-in diagram can draw, plus layout and routing
// stress tests (multi-row phases, auto-wrapped chains, aligned before/after
// tracks, branching schedules, and dense fan-in/fan-out). Each is an
// ordinary DiagramSpec, laid out automatically until someone arranges it
// with "edit diagram". Copy the one nearest to what you need.

// Nodes alone: the pieces, each with its icon and name, before any figure
// connects them.
const VOCABULARY: DiagramSpec = {
  nodes: [
    { id: 'person', label: 'Person', icon: 'person' },
    { id: 'service', label: 'Service', icon: 'service', tone: 'flow' },
    { id: 'function', label: 'Function', icon: 'function', tone: 'flow' },
    { id: 'database', label: 'Database', icon: 'database', tone: 'data' },
    { id: 'queue', label: 'Queue', icon: 'queue', tone: 'data' },
    { id: 'store', label: 'File store', icon: 'store', tone: 'data' },
    { id: 'schedule', label: 'Schedule', icon: 'clock', tone: 'control' },
    { id: 'key', label: 'Secret', icon: 'key', tone: 'access' },
  ],
  edges: [],
}

// A system: tiles in zones, links coloured by what they carry.
const SYSTEM: DiagramSpec = {
  direction: 'RIGHT',
  groups: [
    { id: 'shop', label: 'Shop account', style: 'corners' },
    { id: 'partner', label: 'Print partner', style: 'corners', tone: 'control' },
  ],
  nodes: [
    { id: 'customer', label: 'Customer', icon: 'person' },
    { id: 'storefront', label: 'Storefront', icon: 'browser', tone: 'flow', group: 'shop' },
    { id: 'orders', label: 'Orders', icon: 'database', tone: 'data', group: 'shop' },
    { id: 'jobs', label: 'Print jobs', icon: 'queue', tone: 'data', group: 'shop' },
    { id: 'renderer', label: 'Renderer', icon: 'service', tone: 'flow', group: 'partner', badge: '4', detail: 'Four workers take jobs one at a time.' },
    { id: 'proof', label: 'Proof check', icon: 'function', group: 'partner', dashed: true },
  ],
  edges: [
    { from: 'customer', to: 'storefront', label: 'orders', family: 'flow' },
    { from: 'storefront', to: 'orders', label: 'reads, writes', family: 'data', arrows: 'both' },
    { from: 'storefront', to: 'jobs', label: 'queues', family: 'flow' },
    { from: 'jobs', to: 'renderer', label: 'one at a time', family: 'flow' },
    { from: 'renderer', to: 'proof', label: 'checks', dashed: true },
  ],
}

// Labelled boxes: for nodes that are sentences, decisions or formulas.
const BOXES: DiagramSpec = {
  direction: 'DOWN',
  nodes: [
    { id: 'request', label: 'Refund request', kind: 'data' },
    { id: 'small', label: 'Under $50?', kind: 'decision' },
    { id: 'auto', label: 'Refund at once', kind: 'accent' },
    { id: 'review', label: 'A person reviews it' },
    { id: 'ledger', label: 'Ledger', kind: 'store' },
    { id: 'bank', label: 'Bank', kind: 'external' },
    { id: 'policy', label: 'Limit set by policy,\nreviewed yearly', kind: 'note' },
  ],
  edges: [
    { from: 'request', to: 'small' },
    { from: 'small', to: 'auto', label: 'yes' },
    { from: 'small', to: 'review', label: 'no' },
    { from: 'auto', to: 'ledger' },
    { from: 'review', to: 'ledger', label: 'if approved', dashed: true },
    { from: 'ledger', to: 'bank', label: 'nightly', animated: true },
  ],
}

// Any emoji, and any Tabler icon, as the glyph.
const ANY_ICON: DiagramSpec = {
  direction: 'RIGHT',
  nodes: [
    { id: 'grain', label: 'Grain', icon: '🌾' },
    { id: 'mash', label: 'Mash', icon: 'tabler:droplet', tone: 'data' },
    { id: 'still', label: 'Still', icon: 'tabler:flame', tone: 'control' },
    { id: 'barrel', label: 'Barrel', icon: '🛢️' },
    { id: 'bottle', label: 'Bottle', icon: 'tabler:bottle', tone: 'flow' },
    { id: 'taster', label: 'Taster', icon: '👩‍🔬', labelSide: 'right' },
  ],
  edges: [
    { from: 'grain', to: 'mash', label: 'soak' },
    { from: 'mash', to: 'still', label: 'heat' },
    { from: 'still', to: 'barrel', label: 'condense' },
    { from: 'barrel', to: 'bottle', label: 'two years' },
    { from: 'taster', to: 'barrel', label: 'samples', dashed: true },
  ],
}

// What a link can say: one way, both ways, no direction; solid or dashed;
// a colour family for what it carries.
const LINKS: DiagramSpec = {
  direction: 'RIGHT',
  nodes: [
    { id: 'a1', label: 'Editor', icon: 'person' },
    { id: 'b1', label: 'Draft', icon: 'document', tone: 'data' },
    { id: 'a2', label: 'App', icon: 'browser', tone: 'flow' },
    { id: 'b2', label: 'Cache', icon: 'store', tone: 'data' },
    { id: 'a3', label: 'Primary', icon: 'database', tone: 'data' },
    { id: 'b3', label: 'Replica', icon: 'database', tone: 'data' },
    { id: 'a4', label: 'Deploy job', icon: 'gear', tone: 'control' },
    { id: 'b4', label: 'Signing key', icon: 'key', tone: 'access' },
  ],
  edges: [
    { from: 'a1', to: 'b1', label: 'writes', family: 'flow' },
    { from: 'a2', to: 'b2', label: 'reads, writes', family: 'data', arrows: 'both' },
    { from: 'a3', to: 'b3', label: 'same region', arrows: 'none' },
    { from: 'a4', to: 'b4', label: 'may use', family: 'access', dashed: true },
  ],
}

// The four ways to draw a boundary, each with its own colour.
const ZONES: DiagramSpec = {
  direction: 'RIGHT',
  groups: [
    { id: 'outline', label: 'Outline' },
    { id: 'corners', label: 'Corner marks', style: 'corners', tone: 'flow' },
    { id: 'tint', label: 'Tinted area', style: 'tint', tone: 'data' },
    { id: 'dashed', label: 'Dashed: planned', style: 'dashed', tone: 'control' },
  ],
  nodes: [
    { id: 'z1', label: 'Web', icon: 'browser', group: 'outline' },
    { id: 'z2', label: 'API', icon: 'service', tone: 'flow', group: 'corners' },
    { id: 'z3', label: 'Orders', icon: 'database', tone: 'data', group: 'tint' },
    { id: 'z4', label: 'Archive', icon: 'folder', tone: 'control', group: 'dashed', dashed: true },
  ],
  edges: [
    { from: 'z1', to: 'z2', family: 'flow' },
    { from: 'z2', to: 'z3', family: 'data', arrows: 'both' },
    { from: 'z3', to: 'z4', label: 'yearly', dashed: true },
  ],
}

// A long process in short phase rows (`row` on each group): offline build
// on top, query time underneath, reading left to right instead of one tall
// vertical column.
const PHASES: DiagramSpec = {
  direction: 'RIGHT',
  groups: [
    { id: 'build', label: 'Offline build', style: 'corners', tone: 'data', row: 1 },
    { id: 'query', label: 'At query time', style: 'corners', tone: 'flow', row: 2 },
  ],
  nodes: [
    { id: 'docs', label: 'Raw docs', icon: 'folder', tone: 'data', group: 'build' },
    { id: 'embed', label: 'Embed text', icon: 'function', tone: 'flow', group: 'build' },
    { id: 'cluster', label: 'Group rooms', icon: 'gear', tone: 'control', group: 'build', badge: '64' },
    { id: 'pack', label: 'Tile index', icon: 'store', tone: 'data', group: 'build' },
    { id: 'search', label: 'Query', icon: 'person', group: 'query' },
    { id: 'shortlist', label: 'Shortlist on CPU', icon: 'function', tone: 'flow', group: 'query' },
    { id: 'rerank', label: 'Fetch and rerank', icon: 'service', tone: 'flow', group: 'query' },
    { id: 'results', label: 'Ranked hits', icon: 'document', tone: 'data', group: 'query' },
  ],
  edges: [
    { from: 'docs', to: 'embed', label: 'chunk', family: 'data' },
    { from: 'embed', to: 'cluster', label: 'vectors', family: 'data' },
    { from: 'cluster', to: 'pack', label: 'write tiles', family: 'data' },
    { from: 'pack', to: 'shortlist', label: 'loads index', family: 'data' },
    { from: 'search', to: 'shortlist', label: 'asks', family: 'flow' },
    { from: 'shortlist', to: 'rerank', label: 'top 50', family: 'flow' },
    { from: 'rerank', to: 'results', label: 'top 5', family: 'flow' },
  ],
}

// An 8-step chain with no explicit rows: the automatic layout wraps a
// wide horizontal chain into short left-to-right rows instead of letting it
// collapse to a tall phone column on desktop.
const AUTOWRAP: DiagramSpec = {
  direction: 'RIGHT',
  nodes: [
    { id: 's1', label: 'Collect', icon: 'folder', tone: 'data' },
    { id: 's2', label: 'Clean text', icon: 'function', tone: 'flow' },
    { id: 's3', label: 'Split chunks', icon: 'gear', tone: 'control' },
    { id: 's4', label: 'Embed', icon: 'bolt', tone: 'flow' },
    { id: 's5', label: 'Build index', icon: 'database', tone: 'data' },
    { id: 's6', label: 'Score sample', icon: 'function', tone: 'control' },
    { id: 's7', label: 'Check floor', icon: 'key', tone: 'access' },
    { id: 's8', label: 'Publish', icon: 'cloud', tone: 'flow' },
  ],
  edges: [
    { from: 's1', to: 's2', label: 'raw files', family: 'data' },
    { from: 's2', to: 's3', label: 'utf-8', family: 'flow' },
    { from: 's3', to: 's4', label: 'batches', family: 'flow' },
    { from: 's4', to: 's5', label: 'vectors', family: 'data' },
    { from: 's5', to: 's6', label: '1k queries', family: 'control' },
    { from: 's6', to: 's7', label: 'recall', family: 'control' },
    { from: 's7', to: 's8', label: 'passes', family: 'flow' },
  ],
}

// Before and after drawn at once in aligned rows (no toggle): matching
// positions line up vertically so the reader compares without holding the
// first state in memory.
const COMPARE: DiagramSpec = {
  direction: 'RIGHT',
  groups: [
    { id: 'today', label: 'Today: bad files fail late', style: 'box', row: 1 },
    { id: 'proposed', label: 'Proposed: check before queueing', style: 'tint', tone: 'data', row: 2 },
  ],
  nodes: [
    { id: 't1', label: 'Upload', icon: 'browser', group: 'today' },
    { id: 't2', label: 'Job queue', icon: 'queue', tone: 'data', group: 'today' },
    { id: 't3', label: 'Worker', icon: 'service', tone: 'flow', group: 'today', badge: '3×' },
    { id: 't4', label: 'Manual triage', icon: 'person', tone: 'control', group: 'today' },
    { id: 'p1', label: 'Upload', icon: 'browser', group: 'proposed' },
    { id: 'p2', label: 'Schema check', icon: 'function', tone: 'data', group: 'proposed' },
    { id: 'p3', label: 'Job queue', icon: 'queue', tone: 'data', group: 'proposed' },
    { id: 'p4', label: 'Worker', icon: 'service', tone: 'flow', group: 'proposed', badge: '1×' },
  ],
  edges: [
    { from: 't1', to: 't2', label: 'all files', family: 'flow' },
    { from: 't2', to: 't3', label: 'retries', family: 'control' },
    { from: 't3', to: 't4', label: 'errors', family: 'control' },
    { from: 'p1', to: 'p2', label: 'checks', family: 'data' },
    { from: 'p2', to: 'p3', label: 'valid only', family: 'data' },
    { from: 'p3', to: 'p4', label: 'runs once', family: 'flow' },
  ],
}

// Two rhythms from one shared start: separate branches, not one chain with
// a dashed link. Fits comfortably in the prose column.
const BRANCHES: DiagramSpec = {
  direction: 'RIGHT',
  nodes: [
    { id: 'rows', label: 'New rows embedded', icon: 'database', tone: 'data' },
    { id: 'project', label: 'Project into map', icon: 'function', tone: 'flow' },
    { id: 'live', label: 'Live map', icon: 'browser', tone: 'flow' },
    { id: 'refit', label: 'Refit basis', icon: 'gear', tone: 'control' },
    { id: 'rebuild', label: 'Full rebuild', icon: 'store', tone: 'data' },
  ],
  edges: [
    { from: 'rows', to: 'project', label: 'hourly', family: 'flow' },
    { from: 'project', to: 'live', label: 'appends', family: 'flow' },
    { from: 'rows', to: 'refit', label: 'monthly', family: 'control' },
    { from: 'refit', to: 'rebuild', label: 'replaces', family: 'control' },
  ],
}

// Stress test: fan-out and fan-in sharing box sides, long wrapping labels,
// mixed tiles with a note box, and dashed planned path.
const DENSE_ROUTING: DiagramSpec = {
  direction: 'RIGHT',
  groups: [
    { id: 'sources', label: 'Three inputs', style: 'corners', tone: 'data' },
    { id: 'sinks', label: 'Downstream', style: 'corners', tone: 'flow' },
  ],
  nodes: [
    { id: 'web', label: 'Web events', icon: 'browser', tone: 'data', group: 'sources' },
    { id: 'billing', label: 'Billing ledger', icon: 'database', tone: 'data', group: 'sources' },
    { id: 'support', label: 'Support tickets', icon: 'document', tone: 'data', group: 'sources' },
    { id: 'router', label: 'Event router', icon: 'service', tone: 'flow', badge: '2' },
    { id: 'warehouse', label: 'Analytics warehouse', icon: 'store', tone: 'data', group: 'sinks' },
    { id: 'alerts', label: 'Pager alerts', icon: 'bolt', tone: 'control', group: 'sinks' },
    { id: 'audit', label: 'Audit archive', icon: 'key', tone: 'access', group: 'sinks', dashed: true },
  ],
  edges: [
    { from: 'web', to: 'router', label: 'streams', family: 'flow' },
    { from: 'billing', to: 'router', label: 'hourly dump', family: 'data' },
    { from: 'support', to: 'router', label: 'webhooks', family: 'flow' },
    { from: 'router', to: 'warehouse', label: 'batches', family: 'data' },
    { from: 'router', to: 'alerts', label: 'spikes', family: 'control' },
    { from: 'router', to: 'audit', label: 'planned', family: 'access', dashed: true },
  ],
}

const make = (spec: DiagramSpec) =>
  function GalleryDiagram({ figureId }: FigureProps) {
    return <DiagramFigure figureId={figureId} spec={spec} />
  }

export const DiagramVocabulary = make(VOCABULARY)
export const DiagramSystem = make(SYSTEM)
export const DiagramBoxes = make(BOXES)
export const DiagramAnyIcon = make(ANY_ICON)
export const DiagramLinks = make(LINKS)
export const DiagramZones = make(ZONES)
export const DiagramPhases = make(PHASES)
export const DiagramAutowrap = make(AUTOWRAP)
export const DiagramCompare = make(COMPARE)
export const DiagramBranches = make(BRANCHES)
export const DiagramDenseRouting = make(DENSE_ROUTING)
