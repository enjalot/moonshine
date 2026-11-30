import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Scene } from './lattice'

// A canvas that sizes itself to the column, repaints when its figure
// re-renders, and runs an animation clock only while it is on screen.

export type RGB = [number, number, number]

export type Theme = {
  dark: boolean
  text: RGB
  text2: RGB
  figBg: RGB
  border: RGB
  cell: RGB // a cell with no special role
  front: RGB // the layer that faces us; "the flat grid"
  deep: RGB // the far end of the depth ramp
  seen: RGB
  unseen: RGB
  w0: RGB // the two ends of the fourth-axis ramp
  w1: RGB
}

function parseColor(v: string, fallback: RGB): RGB {
  const s = v.trim()
  if (s.startsWith('#')) {
    const h = s.slice(1)
    if (h.length === 3) return [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16)) as RGB
    if (h.length >= 6) return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB
  }
  const m = s.match(/rgba?\(([^)]+)\)/)
  if (m) {
    const p = m[1].split(/[\s,/]+/).map(Number)
    if (p.length >= 3 && p.slice(0, 3).every(Number.isFinite)) return [p[0], p[1], p[2]]
  }
  return fallback
}

function readTheme(el: Element): Theme {
  const cs = getComputedStyle(el)
  const g = (name: string, fb: RGB) => parseColor(cs.getPropertyValue(name), fb)
  return {
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
    text: g('--text', [26, 26, 46]),
    text2: g('--text-2', [74, 74, 106]),
    figBg: g('--fig-bg', [255, 255, 255]),
    border: g('--border', [226, 226, 232]),
    cell: g('--dd-cell', [140, 150, 170]),
    front: g('--dd-front', [220, 100, 30]),
    deep: g('--dd-deep', [60, 90, 150]),
    seen: g('--dd-seen', [20, 140, 125]),
    unseen: g('--dd-unseen', [225, 227, 233]),
    w0: g('--dd-w0', [70, 50, 130]),
    w1: g('--dd-w1', [80, 190, 150]),
  }
}

export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
export const css = (c: RGB, alpha = 1) =>
  alpha >= 1
    ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`

// Each tone in SHADES steps of lighting, darkest first. Shading mixes toward
// the figure background's opposite so it works in both schemes.
export const SHADES = 8
const PAL_CACHE = new WeakMap<Theme, Map<string, string[][]>>()
export function palette(theme: Theme, tones: RGB[]): string[][] {
  let byKey = PAL_CACHE.get(theme)
  if (!byKey) {
    byKey = new Map()
    PAL_CACHE.set(theme, byKey)
  }
  const key = tones.map((t) => `${t[0] | 0},${t[1] | 0},${t[2] | 0}`).join('|')
  const cached = byKey.get(key)
  if (cached) return cached
  const shadow: RGB = theme.dark ? [0, 0, 0] : [20, 22, 40]
  const out = tones.map((tone) =>
    Array.from({ length: SHADES }, (_, i) => css(mix(shadow, tone, 0.5 + (0.5 * i) / (SHADES - 1)))),
  )
  byKey.set(key, out)
  return out
}

// Paint a sorted scene. `toneOf(id)` picks the palette row; a negative tone
// skips the cell. Batches consecutive same-colour quads when unstroked, and
// batches face strokes per cell when edged.
export function paintScene(
  ctx: CanvasRenderingContext2D,
  sc: Scene,
  pal: string[][],
  toneOf: (id: number) => number,
  edge: string | null,
  afterCell?: (slot: number) => void,
) {
  const order = sc.sort()
  const { x, y } = sc
  if (!edge && !afterCell) {
    let curFill = ''
    let open = false
    for (let o = 0; o < order.length; o++) {
      const c = order[o]
      const tone = toneOf(sc.cId[c])
      if (tone < 0) continue
      const row = pal[tone]
      const q1 = sc.cQ0[c] + sc.cQn[c]
      for (let q = sc.cQ0[c]; q < q1; q++) {
        const v = q * 4
        const lvl = Math.max(0, Math.min(SHADES - 1, Math.round(((sc.qShade[q] - 0.6) / 0.4) * (SHADES - 1))))
        const fill = row[lvl]
        if (fill !== curFill) {
          if (open) ctx.fill()
          curFill = fill
          ctx.fillStyle = fill
          ctx.beginPath()
          open = true
        }
        ctx.moveTo(x[v], y[v])
        ctx.lineTo(x[v + 1], y[v + 1])
        ctx.lineTo(x[v + 2], y[v + 2])
        ctx.lineTo(x[v + 3], y[v + 3])
        ctx.closePath()
      }
    }
    if (open) ctx.fill()
    return
  }

  if (edge) {
    ctx.strokeStyle = edge
    ctx.lineWidth = 0.75
    ctx.lineJoin = 'round'
  }
  for (let o = 0; o < order.length; o++) {
    const c = order[o]
    const tone = toneOf(sc.cId[c])
    if (tone < 0) continue
    const row = pal[tone]
    const q0 = sc.cQ0[c]
    const q1 = q0 + sc.cQn[c]
    for (let q = q0; q < q1; q++) {
      const v = q * 4
      // shade runs 0.6..1 for lit faces
      const lvl = Math.max(0, Math.min(SHADES - 1, Math.round(((sc.qShade[q] - 0.6) / 0.4) * (SHADES - 1))))
      ctx.fillStyle = row[lvl]
      ctx.beginPath()
      ctx.moveTo(x[v], y[v])
      ctx.lineTo(x[v + 1], y[v + 1])
      ctx.lineTo(x[v + 2], y[v + 2])
      ctx.lineTo(x[v + 3], y[v + 3])
      ctx.closePath()
      ctx.fill()
    }
    if (edge) {
      ctx.beginPath()
      for (let q = q0; q < q1; q++) {
        const v = q * 4
        ctx.moveTo(x[v], y[v])
        ctx.lineTo(x[v + 1], y[v + 1])
        ctx.lineTo(x[v + 2], y[v + 2])
        ctx.lineTo(x[v + 3], y[v + 3])
        ctx.closePath()
      }
      ctx.stroke()
    }
    if (afterCell) afterCell(c)
  }
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

export type Frame = {
  ctx: CanvasRenderingContext2D
  w: number
  h: number
  theme: Theme
  t: number // seconds on the animation clock; only advances while animating and on screen
  animating: boolean
}

type StageProps = {
  height: (w: number) => number
  draw: (f: Frame) => void
  label: string
  animate?: boolean
  // Changing this restarts the animation clock at zero.
  clockKey?: string | number
  // dx, dy in CSS px. Touch only reports horizontal drags; vertical swipes scroll the page.
  onDrag?: (dx: number, dy: number) => void
  // A press released without moving: x, y in CSS px from the canvas's top left.
  onTap?: (x: number, y: number) => void
  maxWidth?: number
}

// Mobile / coarse-pointer detection for lighter DPR and background frame pacing.
export const isCoarse = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

// Set by dueToMeasure when it skips a frame due to throttling; Stage reads it
// right after draw() and schedules one trailing repaint when not animating so
// the readout always settles to the exact final value after a drag or scrub.
let pendingMeasureGap = 0

export function Stage({ height, draw, label, animate = false, clockKey = 0, onDrag, onTap, maxWidth }: StageProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef({ draw, animate, onDrag, onTap, height })
  live.current = { draw, animate, onDrag, onTap, height }
  const st = useRef({
    w: 0,
    h: 0,
    t: 0,
    last: 0,
    lastPaint: 0,
    raf: 0,
    trailTimer: 0,
    onScreen: false,
    theme: null as Theme | null,
  })

  const kick = useRef<() => void>(() => {})

  useEffect(() => {
    const cv = canvas.current!
    const el = wrap.current!
    const s = st.current
    const ctx = cv.getContext('2d')!
    const coarse = isCoarse()
    const stageDpr = () => Math.min(coarse ? 1.5 : 2, window.devicePixelRatio || 1)

    const paint = () => {
      if (!s.w) return
      if (!s.theme) s.theme = readTheme(cv)
      const dpr = stageDpr()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, s.w, s.h)
      pendingMeasureGap = 0
      live.current.draw({ ctx, w: s.w, h: s.h, theme: s.theme, t: s.t, animating: live.current.animate })
      if (pendingMeasureGap > 0 && !live.current.animate) {
        if (s.trailTimer) clearTimeout(s.trailTimer)
        s.trailTimer = window.setTimeout(() => {
          s.trailTimer = 0
          kick.current()
        }, pendingMeasureGap + 20)
      }
    }
    const tick = (now: number) => {
      s.raf = 0
      const run = live.current.animate && s.onScreen && !document.hidden
      if (run) {
        // Pace background auto-animations to ~30 fps on phones/tablets; user drags
        // and desktop run at full display refresh rate.
        if (coarse && s.lastPaint && now - s.lastPaint < 30) {
          s.raf = requestAnimationFrame(tick)
          return
        }
        if (s.last) s.t += Math.min(0.1, (now - s.last) / 1000)
        s.last = now
      } else {
        s.last = 0
      }
      s.lastPaint = now
      paint()
      if (run) s.raf = requestAnimationFrame(tick)
    }
    kick.current = () => {
      if (!s.raf) s.raf = requestAnimationFrame(tick)
    }
    const resize = () => {
      const w = Math.floor(el.clientWidth)
      if (!w) return
      const h = Math.round(live.current.height(w))
      const dpr = stageDpr()
      if (w !== s.w || h !== s.h || cv.width !== Math.round(w * dpr)) {
        s.w = w
        s.h = h
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
        cv.style.height = `${h}px`
      }
      kick.current()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    const io = new IntersectionObserver(
      (es) => {
        s.onScreen = es[0]?.isIntersecting ?? false
        kick.current()
      },
      { threshold: 0.05 },
    )
    io.observe(el)
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const scheme = () => {
      s.theme = null
      kick.current()
    }
    mq.addEventListener('change', scheme)
    const vis = () => kick.current()
    document.addEventListener('visibilitychange', vis)
    resize()
    return () => {
      ro.disconnect()
      io.disconnect()
      mq.removeEventListener('change', scheme)
      document.removeEventListener('visibilitychange', vis)
      if (s.raf) cancelAnimationFrame(s.raf)
      if (s.trailTimer) clearTimeout(s.trailTimer)
      s.raf = 0
      s.trailTimer = 0
    }
  }, [])

  useEffect(() => {
    st.current.t = 0
    st.current.last = 0
  }, [clockKey])

  // Any re-render of the figure repaints once.
  useEffect(() => {
    kick.current()
  })

  // Coalesce rapid pointermove events (e.g. 120 Hz touch) to at most one onDrag per frame.
  const drag = useRef<{
    id: number
    x: number
    y: number
    sx: number
    sy: number
    moved: number
    locked: boolean
    pdx: number
    pdy: number
    raf: number
  } | null>(null)
  const flushDrag = () => {
    const d = drag.current
    if (!d) return
    d.raf = 0
    const dx = d.pdx
    const dy = d.pdy
    d.pdx = 0
    d.pdy = 0
    if (dx || dy) live.current.onDrag?.(dx, dy)
  }
  const interactive = Boolean(onDrag || onTap)

  return (
    <div ref={wrap} className="dd-stage" style={maxWidth ? { maxWidth, marginInline: 'auto' } : undefined}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        tabIndex={interactive ? 0 : undefined}
        className={interactive ? 'dd-canvas dd-canvas-drag' : 'dd-canvas'}
        onPointerDown={
          interactive
            ? (e) => {
                if (drag.current?.raf) cancelAnimationFrame(drag.current.raf)
                drag.current = {
                  id: e.pointerId,
                  x: e.clientX,
                  y: e.clientY,
                  sx: e.clientX,
                  sy: e.clientY,
                  moved: 0,
                  locked: e.pointerType !== 'touch',
                  pdx: 0,
                  pdy: 0,
                  raf: 0,
                }
                e.currentTarget.setPointerCapture(e.pointerId)
              }
            : undefined
        }
        onPointerMove={
          interactive
            ? (e) => {
                const d = drag.current
                if (!d || d.id !== e.pointerId) return
                const dx = e.clientX - d.x
                const rawDy = e.clientY - d.y
                d.moved += Math.abs(dx) + Math.abs(rawDy)
                d.x = e.clientX
                d.y = e.clientY
                if (!d.locked) {
                  // On touch, vertical swipes scroll the page (touch-action: pan-y).
                  // Once a horizontal drag locks in, the browser stops scrolling and
                  // both yaw (dx) and pitch (dy) rotate smoothly in 3D.
                  const tx = Math.abs(e.clientX - d.sx)
                  const ty = Math.abs(e.clientY - d.sy)
                  if (tx > 6 && tx >= ty * 0.85) d.locked = true
                  else return
                }
                d.pdx += dx
                d.pdy += rawDy
                if (!d.raf) d.raf = requestAnimationFrame(flushDrag)
              }
            : undefined
        }
        onPointerUp={
          interactive
            ? (e) => {
                const d = drag.current
                if (d?.raf) {
                  cancelAnimationFrame(d.raf)
                  flushDrag()
                }
                drag.current = null
                if (d && d.moved < 6 && live.current.onTap) {
                  const r = e.currentTarget.getBoundingClientRect()
                  live.current.onTap(e.clientX - r.left, e.clientY - r.top)
                }
              }
            : undefined
        }
        onPointerCancel={
          interactive
            ? () => {
                if (drag.current?.raf) cancelAnimationFrame(drag.current.raf)
                drag.current = null
              }
            : undefined
        }
        onKeyDown={
          interactive
            ? (e) => {
                const step = 12
                const k = e.key
                if (k === 'ArrowLeft') live.current.onDrag?.(-step, 0)
                else if (k === 'ArrowRight') live.current.onDrag?.(step, 0)
                else if (k === 'ArrowUp') live.current.onDrag?.(0, -step)
                else if (k === 'ArrowDown') live.current.onDrag?.(0, step)
                else return
                e.preventDefault()
              }
            : undefined
        }
      />
    </div>
  )
}

// Dragging turns a view: 100 px is about a quarter turn.
export const DRAG_RAD = Math.PI / 2 / 100
export const clampPitch = (p: number) => Math.max(-Math.PI / 2, Math.min(Math.PI / 2, p))

// ---- controls ---------------------------------------------------------------

export function Controls({ children }: { children: ReactNode }) {
  return <div className="dd-controls">{children}</div>
}

export function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  show?: string
}) {
  return (
    <label className="dd-slider">
      <span className="dd-slider-label">{props.label}</span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      {props.show !== undefined && <span className="dd-slider-value">{props.show}</span>}
    </label>
  )
}

export function Seg<T extends string | number>(props: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="dd-seg" role="group" aria-label={props.label}>
      <span className="dd-seg-label">{props.label}</span>
      <span className="dd-seg-buttons">
        {props.options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={o.value === props.value}
            onClick={() => props.onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  )
}

export function Button(props: { onClick: () => void; children: ReactNode; pressed?: boolean }) {
  return (
    <button type="button" className="dd-button" aria-pressed={props.pressed} onClick={props.onClick}>
      {props.children}
    </button>
  )
}

export function Readout({ children }: { children: ReactNode }) {
  return <p className="dd-readout">{children}</p>
}

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

// Smooth 0→1.
export const ease = (u: number) => {
  const x = Math.max(0, Math.min(1, u))
  return x * x * (3 - 2 * x)
}

// Width of an element, for SVG charts that draw at real pixel sizes.
export function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.floor(el.clientWidth)))
    ro.observe(el)
    setW(Math.floor(el.clientWidth))
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

// Tones for a lattice coloured by layer: tone 0 is the layer that faces us
// at the start (the flat grid), tones 1..n-1 run from neutral to deep.
export function layerTones(theme: Theme, n: number): RGB[] {
  return Array.from({ length: n }, (_, t) =>
    t === 0 ? theme.front : mix(theme.cell, theme.deep, n > 2 ? (t - 1) / (n - 2) : 0),
  )
}

// Measure at most every `gap` ms during continuous animation or dragging.
// When skipped while not animating, signals Stage to run one trailing paint so
// the readout always settles to the exact final pose as soon as interaction ends.
export function dueToMeasure(m: { key: string; at: number }, key: string, animating: boolean, gap = 140): boolean {
  if (key === m.key) return false
  const now = performance.now()
  const minGap = isCoarse() ? Math.max(gap, 220) : gap
  if (now - m.at < minGap) {
    if (!animating && (pendingMeasureGap === 0 || minGap < pendingMeasureGap)) {
      pendingMeasureGap = minGap - (now - m.at)
    }
    return false
  }
  m.key = key
  m.at = now
  return true
}
