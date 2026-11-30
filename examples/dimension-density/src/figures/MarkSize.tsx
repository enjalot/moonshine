import { useEffect, useMemo, useRef, useState } from 'react'
import { useFigureHighlight } from '../store'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import {
  GLANCE_PITCH,
  GLANCE_YAW,
  MIN_PX,
  Meter,
  ORTHO,
  REF_PITCH,
  Scene,
  countAtLeast,
  cubelets,
  rotYP,
} from './lib/lattice'
import {
  Controls,
  DRAG_RAD,
  Readout,
  Slider,
  Stage,
  Button,
  clampPitch,
  css,
  dueToMeasure,
  fmt,
  layerTones,
  paintScene,
  palette,
  useReducedMotion,
  useWidth,
  type Frame,
} from './lib/stage'
import './dims.css'

export const DEFAULTS = {
  fill: 0.5, // where the slider rests once the reader takes over
  sweep: 16, // seconds for one sweep of the mark size while it plays
}
export const PARAM_HINTS = {
  fill: { min: 0.15, max: 1, step: 0.05 },
  sweep: { min: 6, max: 40, step: 1 },
}

const N = 10
// Parts a term in the prose can point at: :term[…]{to=mark-size.half}
const PART_FILL: Record<string, number> = { touching: 1, half: 0.5, quarter: 0.25 }
const FILLS = Array.from({ length: 18 }, (_, i) => 0.15 + i * 0.05) // 0.15 … 1.00

export default function MarkSize(props: FigureProps) {
  const rest = num(props.fill, DEFAULTS.fill)
  const sweep = num(props.sweep, DEFAULTS.sweep)
  const reduced = useReducedMotion()
  const [ownView, setView] = useState<[number, number]>([GLANCE_YAW, GLANCE_PITCH])
  const { activePart } = useFigureHighlight(props.figureId)
  const partFill = activePart ? PART_FILL[activePart] : undefined
  const faceOn = activePart === 'face-on'
  const view = useMemo<[number, number]>(() => (faceOn ? [0, 0] : ownView), [faceOn, ownView])
  const [userFill, setUserFill] = useState<number | null>(null)
  const [shown, setShown] = useState({ fill: 1, visible: 271, px: 0 })
  const [curve, setCurve] = useState<number[] | null>(null)
  const meas = useRef({ key: '', at: 0 })
  const kit = useMemo(() => ({ sc: new Scene(N * N * N), meter: new Meter([N, N, N]) }), [])
  const stillFill = partFill ?? userFill ?? (reduced ? rest : null)
  const animate = stillFill === null

  // The whole curve for this view, measured in short non-blocking slices a moment
  // after the view stops changing so mobile never freezes during drag.
  useEffect(() => {
    let cancelled = false
    let timer = 0
    const out: number[] = []
    const m = new Meter([N, N, N])
    const run = () => {
      if (cancelled) return
      const until = performance.now() + 8
      while (out.length < FILLS.length && performance.now() < until) {
        out.push(countAtLeast(m.measure(FILLS[out.length], view[0], view[1]), MIN_PX))
      }
      if (out.length === FILLS.length) {
        setCurve(out.slice())
      } else {
        timer = window.setTimeout(run, 16)
      }
    }
    timer = window.setTimeout(run, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [view])

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    // 1 → 0.2 → 1, starting solid
    const fill = stillFill ?? 0.6 + 0.4 * Math.cos((2 * Math.PI * f.t) / sweep)
    const side = Math.min(w, h) / 1.74
    const pal = palette(theme, layerTones(theme, N))
    const edge = fill > 0.5 && (side / N) * fill >= 11 ? css(theme.figBg, 0.5) : null
    kit.sc.reset()
    cubelets(kit.sc, [N, N, N], fill, { R: rotYP(view[0], view[1]), cam: ORTHO, s: side / N, cx: w / 2, cy: h / 2 })
    paintScene(ctx, kit.sc, pal, (id) => N - 1 - Math.floor(id / (N * N)), edge)

    if (dueToMeasure(meas.current, `${view[0].toFixed(4)},${view[1].toFixed(4)},${fill.toFixed(3)}`, f.animating, 110)) {
      const counts = kit.meter.measure(fill, view[0], view[1])
      let visible = 0
      let px = 0
      for (let i = 0; i < counts.length; i++)
        if (counts[i] >= MIN_PX) {
          visible++
          px += counts[i]
        }
      const next = { fill, visible, px: visible ? px / visible : 0 }
      setShown((s) => (s.fill === next.fill && s.visible === next.visible ? s : next))
    }
  }

  const [chartRef, cw] = useWidth<HTMLDivElement>()
  const ch = 230
  const m = { l: 44, r: 14, t: 16, b: 44 }
  const X = (f: number) => m.l + ((f - 0.15) / 0.85) * Math.max(0, cw - m.l - m.r)
  const Y = (v: number) => m.t + (1 - v / 1000) * (ch - m.t - m.b)
  const path = curve ? curve.map((v, i) => `${i ? 'L' : 'M'}${X(FILLS[i]).toFixed(1)},${Y(v).toFixed(1)}`).join('') : ''
  const markX = X(Math.max(0.15, Math.min(1, shown.fill)))
  const labelLeft = markX > cw - 110

  return (
    <div>
      <div className="dd-split">
        <Stage
          height={(w) => Math.min(w, 360)}
          draw={draw}
          animate={animate}
          onDrag={(dx, dy) => setView(([y, p]) => [y + dx * DRAG_RAD, clampPitch(p + dy * DRAG_RAD)])}
          label="A 10 by 10 by 10 cube of cells whose marks shrink from touching cubes to small dots, so that cells deeper in the cube show through the gaps."
        />
        <div className="dd-chart" ref={chartRef}>
          {cw > 0 && (
            <svg width={cw} height={ch} role="img" aria-label="Cells showing at this view against the width of the mark">
              <g className="dd-axis">
                {[0, 250, 500, 750, 1000].map((v) => (
                  <g key={v}>
                    <line x1={m.l} x2={cw - m.r} y1={Y(v)} y2={Y(v)} />
                    <text x={m.l - 8} y={Y(v) + 4.5} textAnchor="end">
                      {fmt(v)}
                    </text>
                  </g>
                ))}
                {[0.25, 0.5, 0.75, 1].map((f) => (
                  <text key={f} x={X(f)} y={ch - m.b + 18} textAnchor="middle">
                    {Math.round(f * REF_PITCH)} px
                  </text>
                ))}
                <text x={(m.l + cw - m.r) / 2} y={ch - 6} textAnchor="middle">
                  width of each mark (cells are {REF_PITCH} px apart)
                </text>
              </g>
              <line
                x1={m.l}
                x2={cw - m.r}
                y1={Y(100)}
                y2={Y(100)}
                style={{ stroke: 'var(--dd-front)', strokeDasharray: '4 4' }}
              />
              <text x={cw - m.r} y={Y(100) - 6} textAnchor="end" style={{ fill: 'var(--dd-front)' }}>
                the flat grid: 100
              </text>
              {curve && <path d={path} style={{ fill: 'none', stroke: 'var(--text)', strokeWidth: 2 }} />}
              <line x1={markX} x2={markX} y1={Y(0)} y2={Y(shown.visible)} style={{ stroke: 'var(--text-2)' }} />
              <circle cx={markX} cy={Y(shown.visible)} r={5} style={{ fill: 'var(--dd-deep)', stroke: 'var(--fig-bg)', strokeWidth: 2 }} />
              <text
                className="dd-strong dd-halo"
                x={markX + (labelLeft ? -10 : 10)}
                y={Math.max(m.t + 4, Y(shown.visible) - 8)}
                textAnchor={labelLeft ? 'end' : 'start'}
              >
                {fmt(shown.visible)} show
              </text>
            </svg>
          )}
        </div>
      </div>
      <Readout>
        Marks {Math.round(shown.fill * REF_PITCH)} px wide: <b>{fmt(shown.visible)} of 1,000 cells</b> show at least{' '}
        {MIN_PX} px, and the ones that show keep {fmt(shown.px)} px each on average.
      </Readout>
      <Controls>
        <Slider
          label="mark size"
          min={0.15}
          max={1}
          step={0.05}
          value={Math.round(shown.fill * 20) / 20}
          onChange={setUserFill}
          show={`${Math.round(shown.fill * REF_PITCH)} px`}
        />
        <Button onClick={() => setUserFill(animate ? shown.fill : null)}>{animate ? 'Pause' : 'Play'}</Button>
        <span>drag the cube to turn it; the curve is redrawn for the new view</span>
      </Controls>
    </div>
  )
}
