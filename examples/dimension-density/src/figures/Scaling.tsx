import { useState } from 'react'
import { scaleLog } from 'd3'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { Controls, Readout, Seg, Slider, fmt, useWidth } from './lib/stage'
import baked from './data/scaling.json'
import './dims.css'

// Everything drawn here is read from data/scaling.json, which
// scripts/bake.ts writes by rendering each cube with the same code the
// other figures draw with.

export const DEFAULTS = {
  side: 16, // cells per side the readout opens on
  need: 16, // px a cell must show to count: 16, 100 or 576
}

type Best = { count: number; fill: number }
type Row = { n: number; cells: number; grid: number; flat: number[]; glance: Best[]; tumble: Best[] }
const rows = baked.rows as Row[]
const SIDES = rows.map((r) => r.n)
const NEEDS = [
  { value: 16, label: '16 px, a dot' },
  { value: 100, label: '100 px, a glyph' },
  { value: 576, label: '576 px, a label' },
]

export default function Scaling(props: FigureProps) {
  const [need, setNeed] = useState(() => {
    const v = num(props.need, DEFAULTS.need)
    return baked.thresholds.includes(v) ? v : 16
  })
  const [at, setAt] = useState(() => Math.max(0, SIDES.indexOf(num(props.side, DEFAULTS.side))))
  const ti = baked.thresholds.indexOf(need)
  const budget = baked.budget[ti]
  const row = rows[at]

  const [ref, w] = useWidth<HTMLDivElement>()
  const h = 330
  const m = { l: 52, r: 16, t: 14, b: 42 }
  const x = scaleLog().domain([SIDES[0], SIDES[SIDES.length - 1]]).range([m.l, Math.max(m.l + 10, w - m.r)])
  const y = scaleLog().domain([10, 40000]).range([h - m.b, m.t])
  const line = (get: (r: Row) => number) => {
    let d = ''
    let pen = false
    for (const r of rows) {
      const v = get(r)
      if (v < 10) {
        pen = false
        continue
      }
      d += `${pen ? 'L' : 'M'}${x(r.n).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    }
    return d
  }
  const series = [
    { key: 'cells', name: 'cells in the cube', color: 'var(--text-2)', get: (r: Row) => r.cells, dash: '2 4', width: 1.5 },
    { key: 'tumble', name: 'shown at some point in one tumble', color: 'var(--dd-seen)', get: (r: Row) => r.tumble[ti].count, width: 2.5 },
    { key: 'glance', name: 'showing at one moment', color: 'var(--dd-deep)', get: (r: Row) => r.glance[ti].count, width: 2.5 },
    { key: 'flat', name: 'the flat grid with the same cells per side', color: 'var(--dd-front)', get: (r: Row) => r.flat[ti], width: 2.5 },
  ]
  const px = (r: Row, b: Best) => ((b.fill * baked.refSide) / r.n).toFixed(b.fill * baked.refSide < 10 * r.n ? 1 : 0)

  return (
    <div>
      <div className="dd-chart" ref={ref}>
        {w > 0 && (
          <svg width={w} height={h} role="img" aria-label="Cells shown against cells per side, for a cube and a flat grid drawn in the same 320 pixel square">
            <g className="dd-axis">
              {[10, 100, 1000, 10000].map((v) => (
                <g key={v}>
                  <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} />
                  <text x={m.l - 8} y={y(v) + 4.5} textAnchor="end">
                    {fmt(v)}
                  </text>
                </g>
              ))}
              {SIDES.map((n) =>
                w < 480 && (n === 6 || n === 12 || n === 20) ? null : (
                  <text key={n} x={x(n)} y={h - m.b + 18} textAnchor="middle" className={n === row.n ? 'dd-strong' : undefined}>
                    {n}
                  </text>
                ),
              )}
              <text x={(m.l + w - m.r) / 2} y={h - 4} textAnchor="middle">
                cells per side, in the same {baked.refSide} px square
              </text>
            </g>
            <line x1={m.l} x2={w - m.r} y1={y(budget)} y2={y(budget)} style={{ stroke: 'var(--text)', strokeDasharray: '6 4' }} />
            <text x={m.l + 6} y={y(budget) - 7} textAnchor="start" className="dd-strong dd-halo">
              room in the cube's outline: {fmt(budget)}
            </text>
            <line x1={x(row.n)} x2={x(row.n)} y1={m.t} y2={h - m.b} style={{ stroke: 'var(--text-2)', opacity: 0.5 }} />
            {series.map((s) => (
              <path key={s.key} d={line(s.get)} style={{ fill: 'none', stroke: s.color, strokeWidth: s.width, strokeDasharray: s.dash }} />
            ))}
            {series.map((s) =>
              s.get(row) >= 10 ? (
                <circle key={s.key} cx={x(row.n)} cy={y(s.get(row))} r={4.5} style={{ fill: s.color, stroke: 'var(--fig-bg)', strokeWidth: 1.5 }} />
              ) : null,
            )}
          </svg>
        )}
      </div>
      <Readout>
        {series.map((s) => (
          <span key={s.key} style={{ marginRight: '1.1em', whiteSpace: 'nowrap' }}>
            <span className="dd-swatch" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </Readout>
      <Readout>
        At {row.n} per side the cube holds <b>{fmt(row.cells)} cells</b>. The most that show {need} px at one moment is{' '}
        <b>{fmt(row.glance[ti].count)}</b> (with marks {px(row, row.glance[ti])} px wide), and one tumble shows{' '}
        <b>{fmt(row.tumble[ti].count)}</b> (marks {px(row, row.tumble[ti])} px).{' '}
        {row.flat[ti] > 0
          ? `The flat ${row.n} × ${row.n} grid shows all ${fmt(row.grid)} of its cells.`
          : `A flat ${row.n} × ${row.n} grid's cells are ${fmt((baked.refSide / row.n) ** 2)} px each, too small to count.`}{' '}
        The cube's outline has room for {fmt(budget)} cells of that size.
      </Readout>
      <Controls>
        <Seg label="a cell needs" value={need} options={NEEDS} onChange={setNeed} />
        <Slider
          label="cells per side"
          min={0}
          max={SIDES.length - 1}
          step={1}
          value={at}
          onChange={setAt}
          show={String(row.n)}
        />
      </Controls>
    </div>
  )
}
