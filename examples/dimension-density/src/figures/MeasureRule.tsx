import type { FigureProps } from './registry'
import { MIN_PX, REF_PITCH } from './lib/lattice'
import './dims.css'

// How a count is taken, drawn at three times life size with the same thing
// at actual size underneath. Each panel is one cell's 32 px slot: the blue
// cell fills it and orange is whatever nearer cells cover. The pixel counts
// in the labels are counted from the rectangles drawn, not typed in.

const K = 3 // magnification of the large drawings
const S = REF_PITCH

type Rect = { x: number; y: number; w: number; h: number }
type Panel = { title: string; cover: Rect[] }

const PANELS: Panel[] = [
  { title: 'Nothing in front', cover: [] },
  { title: 'Partly covered', cover: [{ x: 0, y: 10, w: 22, h: 22 }] },
  {
    title: 'A 4 × 4 patch left',
    cover: [
      { x: 0, y: 4, w: S, h: S - 4 },
      { x: 0, y: 0, w: S - 4, h: 4 },
    ],
  },
  {
    title: 'Half of that',
    cover: [
      { x: 0, y: 2, w: S, h: S - 2 },
      { x: 0, y: 0, w: S - 4, h: 2 },
    ],
  },
]

// Pixels of the slot that no covering rectangle reaches, one sample per pixel.
function showing(p: Panel): number {
  let n = 0
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++)
      if (!p.cover.some((r) => x + 0.5 > r.x && x + 0.5 < r.x + r.w && y + 0.5 > r.y && y + 0.5 < r.y + r.h)) n++
  return n
}

function Drawing({ p, k }: { p: Panel; k: number }) {
  return (
    <svg width={S * k + 2} height={S * k + 2} style={{ display: 'block' }} aria-hidden="true">
      <g transform="translate(1,1)">
        <rect width={S * k} height={S * k} style={{ fill: 'var(--dd-deep)' }} />
        {p.cover.map((r, i) => (
          <rect key={i} x={r.x * k} y={r.y * k} width={r.w * k} height={r.h * k} style={{ fill: 'var(--dd-front)' }} />
        ))}
        <rect width={S * k} height={S * k} style={{ fill: 'none', stroke: 'var(--text)', strokeDasharray: k > 1 ? '4 3' : undefined }} />
      </g>
    </svg>
  )
}

export default function MeasureRule(_props: FigureProps) {
  return (
    <div className="dd-rule">
      {PANELS.map((p) => {
        const px = showing(p)
        const counts = px >= MIN_PX
        return (
          <div key={p.title} className="dd-rule-panel">
            <Drawing p={p} k={K} />
            <div className="dd-rule-actual">
              <Drawing p={p} k={1} />
              <span>actual size</span>
            </div>
            <div className="dd-rule-text">
              <b>{p.title}</b>
              <br />
              {px.toLocaleString('en-US')} px of blue
              <br />
              <span className={counts ? 'dd-rule-yes' : 'dd-rule-no'}>{counts ? 'the cell shows' : 'it does not show'}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
