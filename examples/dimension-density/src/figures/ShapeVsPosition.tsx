import { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { GLANCE_PITCH, GLANCE_YAW, ORTHO, Scene, cubelets, rotYP } from './lib/lattice'
import { Button, Controls, DRAG_RAD, Readout, Stage, clampPitch, css, paintScene, palette, useWidth, type Frame } from './lib/stage'
import './dims.css'

// Perceptual self-test #3 (St. John et al. 2001): a 2 × 2 crossover comparing
// 3D shape understanding against relative depth lookup, across a turning 3D
// cube and ten flat numbered layers side by side.

export const DEFAULTS = {
  trials: 2, // trials per cell of the 2 × 2 design (8 total)
}
export const PARAM_HINTS = {
  trials: { min: 1, max: 5, step: 1 },
}

const N = 10
const N3 = N * N * N
type Task = 'shape' | 'depth'
type View = 'cube' | 'slices'
type ShapeKind = 'ring' | 'rod' | 'balls'
type Trial =
  | { task: 'shape'; view: View; shape: ShapeKind; orange: Uint8Array; teal: Uint8Array }
  | { task: 'depth'; view: View; answer: 'orange' | 'teal'; orangeLayer: number; tealLayer: number; orange: Uint8Array; teal: Uint8Array }
type Result = { task: Task; view: View; ms: number; correct: boolean }

const idx = (i: number, j: number, k: number) => i + N * (j + N * k)

function makeShape(kind: ShapeKind, flipX: number, flipY: number): Uint8Array {
  const mask = new Uint8Array(N3)
  const c = (N - 1) / 2
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = (i - c) * flipX
        const y = (j - c) * flipY
        const z = k - c
        if (kind === 'ring') {
          // Tilted hollow ring across layers (normal along (0.6, 0.55, 0.58))
          const dPlane = Math.abs(0.6 * x + 0.55 * y + 0.58 * z)
          const r = Math.hypot(x, y, z)
          if (dPlane <= 0.72 && r >= 2.6 && r <= 3.75) mask[idx(i, j, k)] = 1
        } else if (kind === 'rod') {
          // Straight diagonal bar piercing across the cube
          const u = (x + y + z) / Math.sqrt(3)
          const px = x - u / Math.sqrt(3)
          const py = y - u / Math.sqrt(3)
          const pz = z - u / Math.sqrt(3)
          if (Math.abs(u) <= 4.1 && Math.hypot(px, py, pz) <= 0.82) mask[idx(i, j, k)] = 1
        } else {
          // Two disconnected clusters in opposite octants
          const d1 = Math.hypot(x + 2.2, y + 2.0, z + 2.1)
          const d2 = Math.hypot(x - 2.2, y - 2.0, z - 2.1)
          if (d1 <= 1.45 || d2 <= 1.45) mask[idx(i, j, k)] = 1
        }
      }
  return mask
}

function makeDepth(seedOffset: number): { orange: Uint8Array; teal: Uint8Array; orangeLayer: number; tealLayer: number; answer: 'orange' | 'teal' } {
  const orange = new Uint8Array(N3)
  const teal = new Uint8Array(N3)
  const randInt = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1))
  // Pick two interior layers separated by 2 or 3 steps (layer 1 = front k=9, layer 10 = back k=0)
  const baseLayer = randInt(2, 6)
  const gap = 2 + (seedOffset % 2)
  const orangeDeeper = Math.random() < 0.5
  const orangeLayer = orangeDeeper ? baseLayer + gap : baseLayer
  const tealLayer = orangeDeeper ? baseLayer : baseLayer + gap
  const oi = randInt(2, 7)
  const oj = randInt(2, 7)
  let ti = randInt(2, 7)
  let tj = randInt(2, 7)
  if (Math.abs(ti - oi) + Math.abs(tj - oj) < 3) {
    ti = N - 1 - oi
    tj = N - 1 - oj
  }
  orange[idx(oi, oj, N - orangeLayer)] = 1
  teal[idx(ti, tj, N - tealLayer)] = 1
  return { orange, teal, orangeLayer, tealLayer, answer: orangeLayer > tealLayer ? 'orange' : 'teal' }
}

function shuffled<T>(a: T[]): T[] {
  const out = a.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function makePlan(perCell: number): Trial[] {
  const shapes: ShapeKind[] = ['ring', 'rod', 'balls']
  const out: Trial[] = []
  for (let t = 0; t < perCell; t++) {
    const sCube = shapes[(t * 2) % 3]
    const sFlat = shapes[(t * 2 + 1) % 3]
    const fx = t % 2 ? 1 : -1
    const fy = Math.random() < 0.5 ? 1 : -1
    out.push({ task: 'shape', view: 'cube', shape: sCube, orange: makeShape(sCube, fx, fy), teal: new Uint8Array(N3) })
    out.push({ task: 'shape', view: 'slices', shape: sFlat, orange: makeShape(sFlat, -fx, fy), teal: new Uint8Array(N3) })
    const d1 = makeDepth(t)
    const d2 = makeDepth(t + 1)
    out.push({ task: 'depth', view: 'cube', ...d1 })
    out.push({ task: 'depth', view: 'slices', ...d2 })
  }
  return shuffled(out)
}

const median = (v: number[]) => {
  if (!v.length) return 0
  const s = v.slice().sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const EXAMPLE: Trial = {
  task: 'shape',
  view: 'cube',
  shape: 'ring',
  orange: makeShape('ring', 1, 1),
  teal: new Uint8Array(N3),
}

const BOX_EDGES: [number, number][] = []
for (let v = 0; v < 8; v++) for (let bit = 1; bit < 8; bit <<= 1) if (!(v & bit)) BOX_EDGES.push([v, v | bit])

export default function ShapeVsPosition(props: FigureProps) {
  const perCell = Math.max(1, Math.round(num(props.trials, DEFAULTS.trials)))
  const [trials, setTrials] = useState<Trial[]>([])
  const [at, setAt] = useState(-1)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [results, setResults] = useState<Result[]>([])
  const [view, setView] = useState<[number, number]>([GLANCE_YAW, GLANCE_PITCH])
  const started = useRef(0)
  const kit = useMemo(() => ({ sc: new Scene(N3), fills: new Float32Array(N3) }), [])

  const done = at >= trials.length && trials.length > 0
  const running = at >= 0 && !done
  const trial = running ? trials[at] : EXAMPLE

  useEffect(() => {
    if (running && !feedback) {
      const id = requestAnimationFrame(() => {
        started.current = performance.now()
      })
      return () => cancelAnimationFrame(id)
    }
  }, [at, running, feedback])

  const start = () => {
    setTrials(makePlan(perCell))
    setResults([])
    setFeedback(null)
    setView([GLANCE_YAW, GLANCE_PITCH])
    setAt(0)
  }

  const submit = (choice: string) => {
    if (!running || feedback) return
    const ms = performance.now() - started.current
    const right = trial.task === 'shape' ? choice === trial.shape : choice === trial.answer
    setResults((rs) => [...rs, { task: trial.task, view: trial.view, ms, correct: right }])
    const detail =
      trial.task === 'shape'
        ? `${right ? 'Right' : 'Not quite'}: it was ${trial.shape === 'ring' ? 'a hollow ring' : trial.shape === 'rod' ? 'a diagonal rod' : 'two balls'}.`
        : `${right ? 'Right' : 'Not quite'}: orange was in layer ${trial.orangeLayer} and teal in layer ${trial.tealLayer}.`
    setFeedback(detail)
    window.setTimeout(() => {
      setFeedback(null)
      setView([GLANCE_YAW, GLANCE_PITCH])
      setAt((a) => a + 1)
    }, 900)
  }

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    if (trial.view === 'slices') {
      const cols = 5
      const gap = 10
      const top = 18
      const size = (w - gap * (cols - 1)) / cols
      const cell = size / N
      const off = css(theme.unseen)
      const hot = css(theme.front)
      const alt = css(theme.seen)
      ctx.font = '13px "Source Sans 3", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      for (let t = 0; t < N; t++) {
        const k = N - 1 - t // layer 1 (t=0) is the front face
        const x0 = (t % cols) * (size + gap)
        const y0 = Math.floor(t / cols) * (size + gap + top) + top
        ctx.fillStyle = css(theme.text2)
        ctx.fillText(String(t + 1), x0 + size / 2, y0 - 5)
        for (let j = 0; j < N; j++)
          for (let i = 0; i < N; i++) {
            const id = idx(i, j, k)
            ctx.fillStyle = trial.orange[id] ? hot : trial.teal[id] ? alt : off
            ctx.fillRect(x0 + i * cell + 0.5, y0 + (N - 1 - j) * cell + 0.5, Math.max(1, cell - 1), Math.max(1, cell - 1))
          }
      }
      return
    }

    const R = rotYP(view[0], view[1])
    const side = Math.min(w, h) / 1.74
    const s = side / N
    const cx = w / 2
    const cy = h / 2
    const hn = N / 2
    const pt = (bits: number): [number, number] => {
      const x = bits & 1 ? hn : -hn
      const y = bits & 2 ? hn : -hn
      const z = bits & 4 ? hn : -hn
      return [cx + s * (R[0] * x + R[1] * y + R[2] * z), cy - s * (R[3] * x + R[4] * y + R[5] * z)]
    }
    // Outer wireframe, with the front face (layer 1, z = +hn) tinted slightly so depth direction is unambiguous
    for (const [a, b] of BOX_EDGES) {
      const isFront = Boolean(a & 4 && b & 4)
      ctx.strokeStyle = isFront ? css(theme.front, 0.75) : css(theme.text2, 0.4)
      ctx.lineWidth = isFront ? 1.8 : 1
      const p = pt(a)
      const q = pt(b)
      ctx.beginPath()
      ctx.moveTo(p[0], p[1])
      ctx.lineTo(q[0], q[1])
      ctx.stroke()
    }
    if (trial.task === 'depth') {
      const [fx, fy] = pt(7)
      ctx.font = '13px "Source Sans 3", system-ui, sans-serif'
      ctx.fillStyle = css(theme.front)
      ctx.textAlign = 'left'
      ctx.fillText('front (layer 1)', Math.min(w - 94, fx + 6), Math.max(16, fy - 4))
    }

    const pal = palette(theme, [theme.cell, theme.front, theme.seen])
    for (let i = 0; i < N3; i++) {
      kit.fills[i] = trial.orange[i] || trial.teal[i] ? (trial.task === 'depth' ? 0.78 : 0.72) : 0.12
    }
    kit.sc.reset()
    cubelets(kit.sc, [N, N, N], 0, { R, cam: ORTHO, s, cx, cy }, null, kit.fills)
    paintScene(ctx, kit.sc, pal, (id) => (trial.orange[id] ? 1 : trial.teal[id] ? 2 : 0), null)
  }

  // ---- 2x2 results chart ----
  const [chartRef, cw] = useWidth<HTMLDivElement>()
  const rowH = 30
  const cm = { l: 118, r: 16, t: 8, b: 34 }
  const ch = cm.t + rowH * 4 + cm.b
  const maxS = Math.max(6, Math.ceil(Math.max(0, ...results.map((r) => r.ms / 1000)) / 2) * 2)
  const X = (sec: number) => cm.l + (sec / maxS) * Math.max(0, cw - cm.l - cm.r)
  const rows: { task: Task; view: View; label: string; color: string }[] = [
    { task: 'shape', view: 'cube', label: 'shape · cube', color: 'var(--dd-front)' },
    { task: 'shape', view: 'slices', label: 'shape · slices', color: 'var(--dd-deep)' },
    { task: 'depth', view: 'cube', label: 'depth · cube', color: 'var(--dd-front)' },
    { task: 'depth', view: 'slices', label: 'depth · slices', color: 'var(--dd-deep)' },
  ]
  const by = (t: Task, v: View) => results.filter((r) => r.task === t && r.view === v)

  return (
    <div>
      <Readout>
        {running ? (
          <>
            <b>
              Trial {at + 1} of {trials.length}: {trial.task === 'shape' ? 'identify the 3D shape' : 'which cell is deeper?'}{' '}
              ({trial.view === 'cube' ? 'turning cube' : 'ten flat slices'}).
            </b>{' '}
            {feedback ??
              (trial.task === 'shape'
                ? 'Pick whether the orange cells form a hollow ring, a diagonal rod, or two separate balls.'
                : 'Layer 1 is the front face (outlined in orange in the cube). Pick the cell in a higher-numbered layer.')}
          </>
        ) : done ? (
          <>
            <b>Done.</b> Compare the top two rows (shape) against the bottom two (depth).
          </>
        ) : (
          <>
            Half the trials ask you to recognise a 3D shape (like this hollow ring); half ask which of two cells sits deeper from
            the front face. Both tasks appear in a turning cube and in ten numbered flat slices.
          </>
        )}
      </Readout>
      <Stage
        key={trial.view}
        height={(w) => {
          if (trial.view === 'slices') {
            const size = (w - 10 * 4) / 5
            return 2 * (size + 28) - 10
          }
          return Math.min(w, 340)
        }}
        maxWidth={trial.view === 'slices' ? 560 : 360}
        draw={draw}
        onDrag={
          trial.view === 'cube'
            ? (dx, dy) => setView(([y, p]) => [y + dx * DRAG_RAD, clampPitch(p + dy * DRAG_RAD)])
            : undefined
        }
        label={
          trial.view === 'cube'
            ? 'A transparent 10 by 10 by 10 lattice cube with highlighted cells inside, rotatable by dragging.'
            : 'Ten numbered flat 10 by 10 layers laid out side by side, showing slices through the lattice.'
        }
      />
      <Controls>
        {running ? (
          trial.task === 'shape' ? (
            <>
              <Button onClick={() => submit('ring')}>Hollow ring</Button>
              <Button onClick={() => submit('rod')}>Diagonal rod</Button>
              <Button onClick={() => submit('balls')}>Two balls</Button>
              <Button onClick={() => setAt(-1)}>Stop</Button>
            </>
          ) : (
            <>
              <Button onClick={() => submit('orange')}>Orange is deeper</Button>
              <Button onClick={() => submit('teal')}>Teal is deeper</Button>
              <Button onClick={() => setAt(-1)}>Stop</Button>
            </>
          )
        ) : (
          <Button onClick={start}>{done ? 'Run it again' : `Start ${perCell * 4} trials`}</Button>
        )}
      </Controls>
      <div className="dd-chart" ref={chartRef} style={{ marginTop: '1rem' }}>
        {cw > 0 && (
          <svg width={cw} height={ch} role="img" aria-label="Your times and accuracy for shape and depth tasks across cube and slice views">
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
            {rows.map((row, idxRow) => {
              const y = cm.t + rowH * (idxRow + 0.5)
              const rs = by(row.task, row.view)
              const med = median(rs.map((r) => r.ms / 1000))
              return (
                <g key={row.label}>
                  <text x={cm.l - 10} y={y + 4.5} textAnchor="end" className="dd-strong">
                    {row.label}
                  </text>
                  {rs.map((r, i) => (
                    <circle
                      key={i}
                      cx={X(Math.min(maxS, r.ms / 1000))}
                      cy={y}
                      r={5}
                      style={{
                        fill: r.correct ? row.color : 'var(--fig-bg)',
                        stroke: row.color,
                        strokeWidth: 2,
                        opacity: 0.85,
                      }}
                    />
                  ))}
                  {rs.length > 0 && <line x1={X(med)} x2={X(med)} y1={y - 10} y2={y + 10} style={{ stroke: 'var(--text)', strokeWidth: 2 }} />}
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
            {rows.map((r, i) => {
              const rs = by(r.task, r.view)
              const right = rs.filter((x) => x.correct).length
              const med = median(rs.map((x) => x.ms / 1000))
              return (
                <span key={r.label}>
                  {i > 0 && ' · '}
                  {r.label}: <b>{right}/{rs.length}</b> ({rs.length ? `${med.toFixed(1)} s` : '—'})
                </span>
              )
            })}
          </>
        )}
      </Readout>
    </div>
  )
}
