import { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { GLANCE_PITCH, GLANCE_YAW, IdBuffer, ORTHO, Scene, cubelets, rasterScene, rotYP, type Placement } from './lib/lattice'
import { Button, Controls, DRAG_RAD, Readout, Stage, clampPitch, css, palette, paintScene, useWidth, type Frame } from './lib/stage'
import './dims.css'

// A small test the reader runs on themselves: find the one orange cell among
// 1,000 and click it, either by paging through the ten flat layers or by
// turning the cube. The times and wrong clicks shown are the reader's own;
// nothing here is precomputed.

export const DEFAULTS = {
  trials: 6, // trials per condition
  fill: 0.5, // mark size, the same in both conditions
  page: 26, // px of drag that pages one layer
  slack: 8, // px around the pointer within which a click still counts
}
export const PARAM_HINTS = {
  trials: { min: 2, max: 20, step: 1 },
  fill: { min: 0.25, max: 0.9, step: 0.05 },
  page: { min: 10, max: 60, step: 1 },
  slack: { min: 0, max: 20, step: 1 },
}

const N = 10
type Cond = 'page' | 'turn'
type Trial = { cond: Cond; target: number }
type Result = { cond: Cond; ms: number; misses: number }
const NAME: Record<Cond, string> = { page: 'paging through layers', turn: 'turning the cube' }

function shuffled<T>(a: T[]): T[] {
  const out = a.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// The same targets in both conditions, in a different order, alternating.
function plan(perCond: number): Trial[] {
  const targets = shuffled(Array.from({ length: N * N * N }, (_, i) => i)).slice(0, perCond)
  const again = shuffled(targets)
  const out: Trial[] = []
  for (let i = 0; i < perCond; i++) {
    out.push({ cond: 'page', target: targets[i] })
    out.push({ cond: 'turn', target: again[i] })
  }
  return out
}

const median = (v: number[]) => {
  if (!v.length) return 0
  const s = v.slice().sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// an example to look at before the reader starts
const EXAMPLE: Trial = { cond: 'turn', target: 6 + N * (6 + N * 9) }

export default function FindCell(props: FigureProps) {
  const perCond = Math.max(1, Math.round(num(props.trials, DEFAULTS.trials)))
  const fill = num(props.fill, DEFAULTS.fill)
  const pagePx = num(props.page, DEFAULTS.page)
  const slack = num(props.slack, DEFAULTS.slack)

  const [trials, setTrials] = useState<Trial[]>([])
  const [at, setAt] = useState(-1) // -1 before the first run
  const [between, setBetween] = useState(false) // the short pause after a find
  const [results, setResults] = useState<Result[]>([])
  const [view, setView] = useState<[number, number]>([GLANCE_YAW, GLANCE_PITCH])
  const [paged, setPaged] = useState(0) // px dragged in the flat view; layer = paged / pagePx
  const [, setMissTick] = useState(0)
  const run = useRef({ started: 0, misses: 0 })
  const kit = useMemo(() => ({ sc: new Scene(N * N * N), hit: new Scene(N * N * N), buf: null as IdBuffer | null }), [])
  const size = useRef({ w: 0, h: 0 })

  const done = at >= trials.length && trials.length > 0
  const running = at >= 0 && !done
  const trial = running ? trials[at] : EXAMPLE
  const layer = Math.max(0, Math.min(N - 1, Math.round(paged / pagePx))) // 0 is the front layer
  const tK = Math.floor(trial.target / (N * N))
  const targetLayer = N - 1 - tK

  // the clock starts once the new trial is on screen
  useEffect(() => {
    if (running && !between) {
      const id = requestAnimationFrame(() => {
        run.current = { started: performance.now(), misses: 0 }
      })
      return () => cancelAnimationFrame(id)
    }
  }, [at, running, between])

  const start = () => {
    setTrials(plan(perCond))
    setResults([])
    setView([GLANCE_YAW, GLANCE_PITCH])
    setPaged(0)
    setBetween(false)
    setAt(0)
  }

  // Where things are drawn, shared by the picture and the click test.
  const placement = (w: number, h: number): { dims: [number, number, number]; pl: Placement; mask: Uint8Array | null } => {
    const s = Math.min(w, h) / 1.74 / N
    if (trial.cond === 'turn') {
      return { dims: [N, N, N], pl: { R: rotYP(view[0], view[1]), cam: ORTHO, s, cx: w / 2, cy: h / 2 }, mask: null }
    }
    return { dims: [N, N, 1], pl: { R: rotYP(0, 0), cam: ORTHO, s, cx: w / 2, cy: h / 2 }, mask: null }
  }
  // the cell id, in the drawn lattice, that is the target (or -1 if it is on another layer)
  const targetId = trial.cond === 'turn' ? trial.target : layer === targetLayer ? trial.target % (N * N) : -1

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    size.current = { w, h }
    const { dims, pl } = placement(w, h)
    const pal = palette(theme, [theme.cell, theme.front, theme.seen])
    kit.sc.reset()
    cubelets(kit.sc, dims, fill, pl)
    const found = between
    paintScene(ctx, kit.sc, pal, (id) => (id === targetId ? (found ? 2 : 1) : 0), null)

    if (trial.cond === 'page') {
      // ten pips: which layer is showing
      const side = pl.s * N
      const gap = side / N
      const y = h / 2 - side / 2 - 16
      for (let i = 0; i < N; i++) {
        ctx.fillStyle = i === layer ? css(theme.text) : css(theme.text2, 0.35)
        ctx.beginPath()
        ctx.arc(w / 2 - side / 2 + gap * (i + 0.5), y, i === layer ? 4.5 : 3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  const onDrag = (dx: number, dy: number) => {
    if (between) return
    if (trial.cond === 'turn') setView(([y, p]) => [y + dx * DRAG_RAD, clampPitch(p + dy * DRAG_RAD)])
    // dragging left pulls the next layer in, like turning a page
    else setPaged((v) => Math.max(0, Math.min((N - 1) * pagePx, v - dx)))
  }

  const onTap = (x: number, y: number) => {
    if (!running || between) return
    const { w, h } = size.current
    if (!w) return
    if (!kit.buf || kit.buf.w !== w || kit.buf.h !== h) kit.buf = new IdBuffer(w, h)
    const { dims, pl } = placement(w, h)
    kit.hit.reset()
    cubelets(kit.hit, dims, fill, pl)
    kit.buf.clear()
    rasterScene(kit.hit, kit.buf)
    const ids = kit.buf.id
    let onTarget = false
    const r = Math.ceil(slack)
    for (let yy = Math.max(0, Math.floor(y) - r); yy <= Math.min(h - 1, Math.floor(y) + r) && !onTarget; yy++)
      for (let xx = Math.max(0, Math.floor(x) - r); xx <= Math.min(w - 1, Math.floor(x) + r); xx++) {
        if ((xx + 0.5 - x) ** 2 + (yy + 0.5 - y) ** 2 > (slack + 0.5) ** 2) continue
        if (ids[yy * w + xx] === targetId && targetId >= 0) {
          onTarget = true
          break
        }
      }
    if (onTarget) {
      const ms = performance.now() - run.current.started
      setResults((rs) => [...rs, { cond: trial.cond, ms, misses: run.current.misses }])
      setBetween(true)
      window.setTimeout(() => {
        setBetween(false)
        setView([GLANCE_YAW, GLANCE_PITCH])
        setPaged(0)
        setAt((a) => a + 1)
      }, 650)
    } else if (ids[Math.floor(y) * w + Math.floor(x)] >= 0) {
      run.current.misses++
      setMissTick((t) => t + 1)
    }
  }

  // ---- the reader's results ----
  const [chartRef, cw] = useWidth<HTMLDivElement>()
  const rowH = 34
  const cm = { l: 76, r: 16, t: 8, b: 34 }
  const ch = cm.t + rowH * 2 + cm.b
  const maxS = Math.max(4, Math.ceil(Math.max(0, ...results.map((r) => r.ms / 1000)) / 2) * 2)
  const X = (sec: number) => cm.l + (sec / maxS) * Math.max(0, cw - cm.l - cm.r)
  const by = (c: Cond) => results.filter((r) => r.cond === c)
  const stat = (c: Cond) => {
    const rs = by(c)
    return { n: rs.length, med: median(rs.map((r) => r.ms / 1000)), misses: rs.reduce((a, r) => a + r.misses, 0) }
  }
  const sp = stat('page')
  const st = stat('turn')

  return (
    <div>
      <Readout>
        {running ? (
          <>
            <b>
              Trial {at + 1} of {trials.length}, {NAME[trial.cond]}.
            </b>{' '}
            {between
              ? 'Found it.'
              : trial.cond === 'page'
                ? `Find the orange cell and click it. Drag left or use the arrows to page; this is layer ${layer + 1} of 10.`
                : 'Find the orange cell and click it. Drag to turn the cube.'}
          </>
        ) : done ? (
          <>
            <b>Done.</b> Your times are below.
          </>
        ) : (
          <>
            One cell in 1,000 is orange. In half of the trials it is somewhere in ten flat layers that you page through, and in
            the other half in a cube that you turn.
          </>
        )}
      </Readout>
      <Stage
        height={(w) => Math.min(w, 380)}
        maxWidth={380}
        draw={draw}
        onDrag={running ? onDrag : undefined}
        onTap={running ? onTap : undefined}
        label={
          trial.cond === 'page'
            ? `Layer ${layer + 1} of ten flat layers of 100 grey cells. One cell somewhere in the ten layers is orange.`
            : 'A cube of 1,000 grey cells with gaps between them. One cell is orange.'
        }
      />
      <Controls>
        {running && trial.cond === 'page' && (
          <>
            <Button onClick={() => setPaged((layer - 1) * pagePx)}>◀ Layer</Button>
            <Button onClick={() => setPaged((layer + 1) * pagePx)}>Layer ▶</Button>
          </>
        )}
        {!running && <Button onClick={start}>{done ? 'Run it again' : `Start ${perCond * 2} trials`}</Button>}
        {running && <Button onClick={() => setAt(-1)}>Stop</Button>}
      </Controls>
      <div className="dd-chart" ref={chartRef} style={{ marginTop: '1rem' }}>
        {cw > 0 && (
          <svg width={cw} height={ch} role="img" aria-label="Your time to find the cell in each trial, by condition">
            <g className="dd-axis">
              {Array.from({ length: 5 }, (_, i) => (maxS * i) / 4).map((v) => (
                <g key={v}>
                  <line x1={X(v)} x2={X(v)} y1={cm.t} y2={ch - cm.b} />
                  <text x={X(v)} y={ch - cm.b + 16} textAnchor="middle">
                    {v} s
                  </text>
                </g>
              ))}
            </g>
            {(['page', 'turn'] as Cond[]).map((c, row) => {
              const y = cm.t + rowH * (row + 0.5)
              const s = c === 'page' ? sp : st
              const color = c === 'page' ? 'var(--dd-deep)' : 'var(--dd-front)'
              return (
                <g key={c}>
                  <text x={cm.l - 10} y={y + 4.5} textAnchor="end" className="dd-strong">
                    {c === 'page' ? 'paging' : 'turning'}
                  </text>
                  {by(c).map((r, i) => (
                    <circle key={i} cx={X(Math.min(maxS, r.ms / 1000))} cy={y} r={5} style={{ fill: color, opacity: 0.75 }} />
                  ))}
                  {s.n > 0 && <line x1={X(s.med)} x2={X(s.med)} y1={y - 12} y2={y + 12} style={{ stroke: 'var(--text)', strokeWidth: 2 }} />}
                </g>
              )
            })}
          </svg>
        )}
      </div>
      <Readout>
        {results.length === 0 ? (
          <span className="dd-dim">No trials yet. Each dot will be one of your finds, and the bar the median.</span>
        ) : (
          <>
            Paging: {sp.n} found, median <b>{sp.med.toFixed(1)} s</b>, {sp.misses} wrong {sp.misses === 1 ? 'click' : 'clicks'}. Turning:{' '}
            {st.n} found, median <b>{st.med.toFixed(1)} s</b>, {st.misses} wrong {st.misses === 1 ? 'click' : 'clicks'}.
          </>
        )}
      </Readout>
    </div>
  )
}
