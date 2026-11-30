import { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { GLANCE_PITCH, GLANCE_YAW, MIN_PX, Tess, TessMeter, ballMask, rotYP, turn4 } from './lib/lattice'
import {
  Button,
  Controls,
  DRAG_RAD,
  Readout,
  Seg,
  Slider,
  Stage,
  clampPitch,
  css,
  dueToMeasure,
  ease,
  fmt,
  mix,
  useReducedMotion,
  useWidth,
  type Frame,
} from './lib/stage'
import './dims.css'

export const DEFAULTS = {
  n: 10, // cells per side the figure opens on: 4, 6 or 10
  fill: 0.6, // disc diameter as a share of the pitch
  beta: 0, // degrees turned between the 3rd and 4th axes as well
  quarter: 14, // seconds per quarter turn into the fourth axis
}
export const PARAM_HINTS = {
  fill: { min: 0.1, max: 1, step: 0.05 },
  beta: { min: 0, max: 180, step: 1 },
  quarter: { min: 5, max: 40, step: 1 },
}

const RAD = Math.PI / 180
// Sample every 5° (periodic every 90° when beta === 0), cutting curve work >3× on mobile.
const STEP = 5
const HALF_ANGLES = Array.from({ length: 90 / STEP + 1 }, (_, i) => i * STEP)
const ANGLES = Array.from({ length: 180 / STEP + 1 }, (_, i) => i * STEP)

// Pre-render tiny crisp circle sprites per colour so 10,000 dots use fast GPU
// drawImage stamps instead of 10,000 Canvas2D path tessellations per frame.
function makeDotSprites(colors: string[], r: number, dpr: number): { imgs: HTMLCanvasElement[]; size: number } {
  const pad = 1
  const size = Math.ceil((r + pad) * 2)
  const px = Math.max(4, Math.ceil(size * dpr))
  const imgs = colors.map((col) => {
    const cv = document.createElement('canvas')
    cv.width = px
    cv.height = px
    const g = cv.getContext('2d')!
    g.scale(px / size, px / size)
    g.fillStyle = col
    g.beginPath()
    g.arc(size / 2, size / 2, r, 0, Math.PI * 2)
    g.fill()
    return cv
  })
  return { imgs, size }
}

// a round number a little above v, for the top of the axis
function niceTop(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const m = v / p
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p
}

export default function Tesseract(props: FigureProps) {
  const [fill, setFill] = useState(num(props.fill, DEFAULTS.fill))
  const beta = num(props.beta, DEFAULTS.beta)
  const quarter = num(props.quarter, DEFAULTS.quarter)
  const reduced = useReducedMotion()
  const [n, setN] = useState(() => {
    const v = Math.round(num(props.n, DEFAULTS.n))
    return [4, 6, 10].includes(v) ? v : 10
  })
  const [view, setView] = useState<[number, number]>([GLANCE_YAW, GLANCE_PITCH])
  const [userA, setUserA] = useState<number | null>(null)
  const [read, setRead] = useState({ alpha: 0, visible: 0, ball: 0 })
  const kit = useMemo(() => ({ tess: new Tess(n), meter: new TessMeter(n), ball: ballMask(n) }), [n])
  const inBall = useMemo(() => kit.ball.reduce((a, b) => a + b, 0), [kit])
  const meas = useRef({ key: '', at: 0 })
  const spriteCache = useRef<{ key: string; imgs: HTMLCanvasElement[]; size: number } | null>(null)
  const stillA = userA ?? (reduced ? 30 : null)

  // Cells showing at every angle of the turn, for this size, mark and 3D
  // view. Measured a few angles at a time so the page stays responsive; when
  // beta === 0 the turn repeats every 90°, so we measure half as many angles.
  const [curve, setCurve] = useState<number[]>([])
  useEffect(() => {
    let cancelled = false
    let timer = 0
    const sampleAngles = beta === 0 ? HALF_ANGLES : ANGLES
    const raw: number[] = []
    const meter = new TessMeter(n)
    const run = () => {
      if (cancelled) return
      const until = performance.now() + 9
      while (raw.length < sampleAngles.length && performance.now() < until) {
        const c = meter.measure(fill, sampleAngles[raw.length] * RAD, beta * RAD, view[0], view[1])
        let v = 0
        for (let i = 0; i < c.length; i++) if (c[i] >= MIN_PX) v++
        raw.push(v)
      }
      if (beta === 0 && raw.length === HALF_ANGLES.length) {
        // 90°..180° repeats 0°..90° identically
        setCurve([...raw, ...raw.slice(1)])
      } else {
        setCurve(raw.slice())
      }
      if (raw.length < sampleAngles.length) timer = window.setTimeout(run, 20)
    }
    setCurve([])
    timer = window.setTimeout(run, 260)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [n, fill, beta, view])

  const [chartRef, cw] = useWidth<HTMLDivElement>()
  const ch = 250
  const cm = { l: 50, r: 14, t: 18, b: 44 }
  const top = niceTop(Math.max(...curve, read.visible, 1))
  const CX = (deg: number) => cm.l + (deg / 180) * Math.max(0, cw - cm.l - cm.r)
  const CY = (v: number) => cm.t + (1 - v / top) * (ch - cm.t - cm.b)
  const curvePath = curve.map((v, i) => `${i ? 'L' : 'M'}${CX(ANGLES[i]).toFixed(1)},${CY(v).toFixed(1)}`).join('')
  const markDeg = ((read.alpha % 180) + 180) % 180
  const markLeft = CX(markDeg) > cw - 110
  const animate = stillA === null

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    // a quarter turn at a time, resting where the lattice lines up again
    let alphaDeg = stillA ?? 0
    if (stillA === null) {
      const q = f.t / quarter
      const whole = Math.floor(q)
      alphaDeg = ((whole + ease(((q - whole) * quarter - 2.5) / (quarter - 2.5))) * 90) % 360
    }
    const alpha = alphaDeg * RAD
    const b = beta * RAD
    const R = rotYP(view[0], view[1])
    const side = Math.min(w, h) / 2.06
    const s = side / n
    const t = kit.tess
    t.project(alpha, b, R, s, w / 2, h / 2)

    // the bounding tesseract: 16 corners, 32 edges
    const ca = Math.cos(alpha)
    const sa = Math.sin(alpha)
    const cb = Math.cos(b)
    const sb = Math.sin(b)
    const hn = n / 2
    const corner = (bits: number): [number, number] => {
      const [x3, y3, z3] = turn4(
        bits & 1 ? hn : -hn,
        bits & 2 ? hn : -hn,
        bits & 4 ? hn : -hn,
        bits & 8 ? hn : -hn,
        ca,
        sa,
        cb,
        sb,
      )
      return [w / 2 + s * (R[0] * x3 + R[1] * y3 + R[2] * z3), h / 2 - s * (R[3] * x3 + R[4] * y3 + R[5] * z3)]
    }
    ctx.strokeStyle = css(theme.text2, 0.45)
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let v = 0; v < 16; v++)
      for (let bit = 1; bit < 16; bit <<= 1)
        if (!(v & bit)) {
          const p = corner(v)
          const q = corner(v | bit)
          ctx.moveTo(p[0], p[1])
          ctx.lineTo(q[0], q[1])
        }
    ctx.stroke()

    const order = t.sort()
    const r = Math.max(0.8, (fill * s) / 2)
    const n3 = n * n * n
    const rKey = Math.round(r * 4) / 4
    const sKey = `${theme.dark ? 1 : 0}|${n}|${rKey}`
    let sp = spriteCache.current
    if (!sp || sp.key !== sKey) {
      const colors = Array.from({ length: n }, (_, l) => css(mix(theme.w0, theme.w1, n > 1 ? l / (n - 1) : 0)))
      colors.push(css(theme.front))
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      sp = { key: sKey, ...makeDotSprites(colors, rKey, dpr) }
      spriteCache.current = sp
    }
    const imgs = sp.imgs
    const sz = sp.size
    const half = sz / 2
    const tx = t.x
    const ty = t.y
    const ball = kit.ball
    for (let o = 0; o < order.length; o++) {
      const i = order[o]
      const img = ball[i] ? imgs[n] : imgs[(i / n3) | 0]
      ctx.drawImage(img, tx[i] - half, ty[i] - half, sz, sz)
    }

    const key = `${n}|${alphaDeg.toFixed(2)}|${beta}|${view[0].toFixed(3)}|${view[1].toFixed(3)}|${fill}`
    if (dueToMeasure(meas.current, key, f.animating, 220)) {
      const c = kit.meter.measure(fill, alpha, b, view[0], view[1])
      let visible = 0
      let ball = 0
      for (let i = 0; i < c.length; i++)
        if (c[i] >= MIN_PX) {
          visible++
          if (kit.ball[i]) ball++
        }
      setRead({ alpha: alphaDeg, visible, ball })
    }
  }

  return (
    <div>
      <div className="dd-split">
      <Stage
        height={(w) => Math.min(w, 460)}
        maxWidth={520}
        draw={draw}
        animate={animate}
        onDrag={(dx, dy) => setView(([y, p]) => [y + dx * DRAG_RAD, clampPitch(p + dy * DRAG_RAD)])}
        label={`${n} to the fourth power cells drawn as dots, coloured by their position along the fourth axis, turning a quarter turn at a time between the first and fourth axes.`}
      />
        <div className="dd-chart" ref={chartRef}>
          {cw > 0 && (
            <svg width={cw} height={ch} role="img" aria-label="Cells showing against the angle turned into the fourth axis">
              <g className="dd-axis">
                {[0, 0.25, 0.5, 0.75, 1].map((q) => (
                  <g key={q}>
                    <line x1={cm.l} x2={cw - cm.r} y1={CY(top * q)} y2={CY(top * q)} />
                    <text x={cm.l - 8} y={CY(top * q) + 4.5} textAnchor="end">
                      {fmt(top * q)}
                    </text>
                  </g>
                ))}
                {[0, 45, 90, 135, 180].map((d) => (
                  <text key={d} x={CX(d)} y={ch - cm.b + 18} textAnchor="middle">
                    {d}°
                  </text>
                ))}
                <text x={(cm.l + cw - cm.r) / 2} y={ch - 6} textAnchor="middle">
                  turned into the fourth axis
                </text>
              </g>
              <path d={curvePath} style={{ fill: 'none', stroke: 'var(--text)', strokeWidth: 2 }} />
              <line x1={CX(markDeg)} x2={CX(markDeg)} y1={CY(0)} y2={CY(read.visible)} style={{ stroke: 'var(--text-2)' }} />
              <circle cx={CX(markDeg)} cy={CY(read.visible)} r={5} style={{ fill: 'var(--dd-w1)', stroke: 'var(--fig-bg)', strokeWidth: 2 }} />
              <text
                className="dd-strong dd-halo"
                x={CX(markDeg) + (markLeft ? -10 : 10)}
                y={Math.max(cm.t, CY(read.visible) - 8)}
                textAnchor={markLeft ? 'end' : 'start'}
              >
                {fmt(read.visible)} show
              </text>
            </svg>
          )}
        </div>
      </div>
      <div className="dd-ends">
        <span>
          <span className="dd-swatch" style={{ background: 'var(--dd-w0)' }} />
          first slice along the fourth axis
        </span>
        <span>
          <span className="dd-swatch" style={{ background: 'var(--dd-w1)' }} />
          last slice
        </span>
        <span>
          <span className="dd-swatch" style={{ background: 'var(--dd-front)' }} />
          the ball
        </span>
      </div>
      <Readout>
        Turned {Math.round(read.alpha)}° into the fourth axis: <b>{fmt(read.visible)} of {fmt(n ** 4)} cells</b> show at
        least {MIN_PX} px, including {fmt(read.ball)} of the {fmt(inBall)} cells in the ball.
      </Readout>
      <Controls>
        <Seg
          label="cells per side"
          value={n}
          options={[
            { value: 4, label: '4' },
            { value: 6, label: '6' },
            { value: 10, label: '10' },
          ]}
          onChange={setN}
        />
        <Button onClick={() => setUserA(animate ? Math.round(read.alpha) : null)}>{animate ? 'Pause' : 'Play'}</Button>
        <Slider
          label="turn into the 4th axis"
          min={0}
          max={180}
          step={1}
          value={Math.round(read.alpha) % 181}
          onChange={setUserA}
          show={`${Math.round(read.alpha)}°`}
        />
        <Slider
          label="mark size"
          min={0.1}
          max={1}
          step={0.05}
          value={fill}
          onChange={setFill}
          show={`${((fill * 320) / n).toFixed(0)} px`}
        />
      </Controls>
    </div>
  )
}
