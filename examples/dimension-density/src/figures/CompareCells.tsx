import { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { GLANCE_PITCH, GLANCE_YAW, ORTHO, Scene, cubelets, rotYP } from './lib/lattice'
import { Button, Controls, DRAG_RAD, Readout, Stage, clampPitch, css, paintScene, palette, useWidth, type Frame } from './lib/stage'
import './dims.css'

// Perceptual self-test #2 (Plumlee & Ware 2006): comparing two patterns when
// they sit side by side versus on opposite faces of a turning cube.
// Everything recorded is the reader's own accuracy and response time.

export const DEFAULTS = {
  trials: 4, // trials per condition (8 total)
  fill: 0.86, // solid enough that opposite faces cannot be read together
}
export const PARAM_HINTS = {
  trials: { min: 2, max: 10, step: 1 },
  fill: { min: 0.7, max: 1, step: 0.02 },
}

const N = 10
type Cond = 'side' | 'cube'
type Answer = 'orange' | 'teal'
type Trial = {
  cond: Cond
  orangeCells: number[] // indices 0..99 on face A (front, k = N-1)
  tealCells: number[] // indices 0..99 on face B (back, k = 0)
  answer: Answer
}
type Result = { cond: Cond; ms: number; correct: boolean }

function shuffled<T>(a: T[]): T[] {
  const out = a.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function pickCells(count: number): number[] {
  // Keep marked cells off the outer 1-cell border so they belong strictly to
  // the front or back face and never peek out along the side faces of the cube.
  const inner: number[] = []
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) inner.push(i + j * N)
  return shuffled(inner).slice(0, count)
}

function makePlan(perCond: number): Trial[] {
  const base: Omit<Trial, 'cond'>[] = []
  for (let t = 0; t < perCond; t++) {
    const lo = 6 + (t % 3) // 6, 7, or 8 cells vs lo + 1
    const orangeMore = t % 2 === 0
    const nOrange = orangeMore ? lo + 1 : lo
    const nTeal = orangeMore ? lo : lo + 1
    base.push({
      orangeCells: pickCells(nOrange),
      tealCells: pickCells(nTeal),
      answer: orangeMore ? 'orange' : 'teal',
    })
  }
  const second = shuffled(base)
  const out: Trial[] = []
  for (let i = 0; i < perCond; i++) {
    out.push({ cond: 'side', ...base[i] })
    out.push({ cond: 'cube', ...second[i] })
  }
  return out
}

const median = (v: number[]) => {
  if (!v.length) return 0
  const s = v.slice().sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// Deterministic preview shown before Start
const EXAMPLE: Trial = {
  cond: 'side',
  orangeCells: [12, 24, 36, 44, 52, 65, 73, 86],
  tealCells: [15, 22, 37, 46, 55, 62, 77],
  answer: 'orange',
}

export default function CompareCells(props: FigureProps) {
  const perCond = Math.max(1, Math.round(num(props.trials, DEFAULTS.trials)))
  const fill = num(props.fill, DEFAULTS.fill)

  const [trials, setTrials] = useState<Trial[]>([])
  const [at, setAt] = useState(-1)
  const [feedback, setFeedback] = useState<null | { right: boolean; detail: string }>(null)
  const [results, setResults] = useState<Result[]>([])
  const [view, setView] = useState<[number, number]>([GLANCE_YAW * 0.55, GLANCE_PITCH * 0.5])
  const started = useRef(0)
  const kit = useMemo(() => ({ gridA: new Scene(N * N), gridB: new Scene(N * N), cube: new Scene(N * N * N) }), [])

  const done = at >= trials.length && trials.length > 0
  const running = at >= 0 && !done
  const trial = running ? trials[at] : EXAMPLE

  const orangeSet = useMemo(() => new Set(trial.orangeCells), [trial])
  const tealSet = useMemo(() => new Set(trial.tealCells), [trial])

  useEffect(() => {
    if (running && !feedback) {
      const id = requestAnimationFrame(() => {
        started.current = performance.now()
      })
      return () => cancelAnimationFrame(id)
    }
  }, [at, running, feedback])

  const start = () => {
    setTrials(makePlan(perCond))
    setResults([])
    setFeedback(null)
    setView([GLANCE_YAW * 0.55, GLANCE_PITCH * 0.5])
    setAt(0)
  }

  const answer = (choice: Answer) => {
    if (!running || feedback) return
    const ms = performance.now() - started.current
    const right = choice === trial.answer
    setResults((rs) => [...rs, { cond: trial.cond, ms, correct: right }])
    setFeedback({
      right,
      detail: `${right ? 'Right' : 'Not quite'}: ${trial.orangeCells.length} orange vs ${trial.tealCells.length} teal.`,
    })
    window.setTimeout(() => {
      setFeedback(null)
      setView([GLANCE_YAW * 0.55, GLANCE_PITCH * 0.5])
      setAt((a) => a + 1)
    }, 850)
  }

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    const pal = palette(theme, [theme.cell, theme.front, theme.seen])
    const edge = css(theme.figBg, 0.55)

    if (trial.cond === 'side') {
      const gap = 18
      const panel = (w - gap) / 2
      const side = Math.min(panel - 12, h - 24, 210)
      const s = side / N
      const cxs = [panel / 2, panel + gap + panel / 2]

      kit.gridA.reset()
      cubelets(kit.gridA, [N, N, 1], fill, { R: rotYP(0, 0), cam: ORTHO, s, cx: cxs[0], cy: h / 2 })
      paintScene(ctx, kit.gridA, pal, (id) => (orangeSet.has(id) ? 1 : 0), edge)

      kit.gridB.reset()
      cubelets(kit.gridB, [N, N, 1], fill, { R: rotYP(0, 0), cam: ORTHO, s, cx: cxs[1], cy: h / 2 })
      paintScene(ctx, kit.gridB, pal, (id) => (tealSet.has(id) ? 2 : 0), edge)
      return
    }

    const side = Math.min(w, h) / 1.74
    const s = side / N
    const frontOffset = (N - 1) * N * N
    kit.cube.reset()
    cubelets(kit.cube, [N, N, N], fill, { R: rotYP(view[0], view[1]), cam: ORTHO, s, cx: w / 2, cy: h / 2 })
    paintScene(
      ctx,
      kit.cube,
      pal,
      (id) => {
        if (id >= frontOffset && orangeSet.has(id - frontOffset)) return 1
        if (id < N * N && tealSet.has(id)) return 2
        return 0
      },
      edge,
    )
  }

  // ---- results chart ----
  const [chartRef, cw] = useWidth<HTMLDivElement>()
  const rowH = 34
  const cm = { l: 96, r: 16, t: 8, b: 34 }
  const ch = cm.t + rowH * 2 + cm.b
  const maxS = Math.max(6, Math.ceil(Math.max(0, ...results.map((r) => r.ms / 1000)) / 2) * 2)
  const X = (sec: number) => cm.l + (sec / maxS) * Math.max(0, cw - cm.l - cm.r)
  const by = (c: Cond) => results.filter((r) => r.cond === c)
  const stat = (c: Cond) => {
    const rs = by(c)
    return {
      n: rs.length,
      right: rs.filter((r) => r.correct).length,
      med: median(rs.map((r) => r.ms / 1000)),
    }
  }
  const ss = stat('side')
  const sc = stat('cube')

  return (
    <div>
      <Readout>
        {running ? (
          <>
            <b>
              Trial {at + 1} of {trials.length}, {trial.cond === 'side' ? 'side by side' : 'opposite faces of a cube'}.
            </b>{' '}
            {feedback
              ? feedback.detail
              : trial.cond === 'side'
                ? 'Which grid has more marked cells, orange or teal?'
                : 'Turn the cube to see the teal back face, then pick which face has more marked cells.'}
          </>
        ) : done ? (
          <>
            <b>Done.</b> Your accuracy and response times are below.
          </>
        ) : (
          <>
            One grid has 1 more marked cell than the other. In half of the trials both faces sit side by side; in the other half
            they sit on opposite sides of a cube that you have to turn.
          </>
        )}
      </Readout>
      <Stage
        height={(w) => (trial.cond === 'side' ? Math.min(w * 0.56, 260) : Math.min(w, 340))}
        maxWidth={540}
        draw={draw}
        onDrag={
          running && trial.cond === 'cube'
            ? (dx, dy) => setView(([y, p]) => [y + dx * DRAG_RAD, clampPitch(p + dy * DRAG_RAD)])
            : undefined
        }
        label={
          trial.cond === 'side'
            ? 'Two 10 by 10 grids side by side, one with orange cells marked and one with teal cells marked.'
            : 'A 10 by 10 by 10 cube with orange cells marked on the front face and teal cells on the opposite back face.'
        }
      />
      <Controls>
        {running ? (
          <>
            <Button onClick={() => answer('orange')}>More orange</Button>
            <Button onClick={() => answer('teal')}>More teal</Button>
            {trial.cond === 'cube' && (
              <Button onClick={() => setView(([y, p]) => [y + Math.PI, p])}>Flip 180°</Button>
            )}
            <Button onClick={() => setAt(-1)}>Stop</Button>
          </>
        ) : (
          <Button onClick={start}>{done ? 'Run it again' : `Start ${perCond * 2} trials`}</Button>
        )}
      </Controls>
      <div className="dd-chart" ref={chartRef} style={{ marginTop: '1rem' }}>
        {cw > 0 && (
          <svg width={cw} height={ch} role="img" aria-label="Your comparison times and accuracy by condition">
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
            {(['side', 'cube'] as Cond[]).map((c, row) => {
              const y = cm.t + rowH * (row + 0.5)
              const s = c === 'side' ? ss : sc
              const color = c === 'side' ? 'var(--dd-seen)' : 'var(--dd-front)'
              return (
                <g key={c}>
                  <text x={cm.l - 10} y={y + 4.5} textAnchor="end" className="dd-strong">
                    {c === 'side' ? 'side by side' : 'turning cube'}
                  </text>
                  {by(c).map((r, i) => (
                    <circle
                      key={i}
                      cx={X(Math.min(maxS, r.ms / 1000))}
                      cy={y}
                      r={5}
                      style={{
                        fill: r.correct ? color : 'var(--fig-bg)',
                        stroke: color,
                        strokeWidth: 2,
                        opacity: 0.85,
                      }}
                    />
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
          <span className="dd-dim">No trials yet. Solid dots are right answers, hollow rings are misses, and the bar is the median.</span>
        ) : (
          <>
            Side by side: <b>{ss.right}/{ss.n} right</b>, median <b>{ss.med.toFixed(1)} s</b>. Turning cube:{' '}
            <b>{sc.right}/{sc.n} right</b>, median <b>{sc.med.toFixed(1)} s</b>.
          </>
        )}
      </Readout>
    </div>
  )
}
