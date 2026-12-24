import { useMemo } from 'react'
import * as d3 from 'd3'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { useFigureWidth } from './lib/useFigureWidth'

// A small D3 example: a seeded random walk. The walk is seeded so every
// visitor (and every re-render) sees the same curve — an article's
// figures should be deterministic.
//
// It is also the pattern for any chart with text: laid out at the width it
// really has (lib/useFigureWidth.ts), so its labels are 13px on a phone
// too, and a narrow column gets fewer ticks instead of smaller ones.

// Tweakable surface. Override per-instance from markdown:
//   :::figure{id=sparkline seed=7 n=120}
export const DEFAULTS = {
  seed: 0.42, // d3.randomLcg seed in [0, 1) — change for a different walk
  n: 60, // number of points
}

// d3.randomLcg seeds live in [0, 1); n is integer-stepped by inference.
export const PARAM_HINTS = {
  seed: { min: 0, max: 0.99, step: 0.01 },
}

const H = 170
const TOP = 12
const BOTTOM = H - 44 // room for the ticks and the axis name
const LEFT = 34

export default function Sparkline(props: FigureProps) {
  const seed = num(props.seed, DEFAULTS.seed)
  const n = num(props.n, DEFAULTS.n)
  const { ref, width, narrow } = useFigureWidth()
  const data = useMemo(() => walk(seed, n), [seed, n])

  const right = width - 44 // room for the end value
  const x = d3.scaleLinear([0, n - 1], [LEFT, right])
  const y = d3.scaleLinear([0, 1], [BOTTOM, TOP])
  const line = d3
    .line<number>()
    .x((_, i) => x(i))
    .y((v) => y(v))
    .curve(d3.curveMonotoneX)
  const last = data[data.length - 1]

  return (
    <div ref={ref}>
      <svg
        viewBox={`0 0 ${width} ${H}`}
        width="100%"
        role="img"
        aria-label={`A random walk of ${n} steps, wandering between 0 and 1 and ending at ${last.toFixed(2)}.`}
        style={{ display: 'block', fontFamily: 'var(--heading-font)', fontSize: 'var(--mn-fig-text)' }}
      >
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
            <text x={LEFT - 8} y={y(v)} dy="0.35em" textAnchor="end" fill="var(--text-2)">
              {v}
            </text>
          </g>
        ))}
        {x.ticks(narrow ? 3 : 6).map((s) => (
          <text key={s} x={x(s)} y={BOTTOM + 18} textAnchor="middle" fill="var(--text-2)">
            {s}
          </text>
        ))}
        <text x={(LEFT + right) / 2} y={H - 5} textAnchor="middle" fill="var(--text-2)">
          step
        </text>
        <path d={line(data) ?? ''} fill="none" stroke="var(--accent)" strokeWidth={2} />
        <circle cx={x(n - 1)} cy={y(last)} r={3} fill="var(--accent)" />
        <text x={x(n - 1) + 8} y={y(last)} dy="0.35em" fill="var(--accent)" fontWeight={600}>
          {last.toFixed(2)}
        </text>
      </svg>
    </div>
  )
}

function walk(seed: number, n: number): number[] {
  const random = d3.randomLcg(seed)
  let v = 0.5
  return Array.from({ length: n }, () => {
    v = Math.max(0, Math.min(1, v + (random() - 0.5) * 0.1))
    return v
  })
}
