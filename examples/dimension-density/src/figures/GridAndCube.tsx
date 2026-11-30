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
  REF_SIDE,
  Scene,
  countAtLeast,
  cubelets,
  outlineArea,
  rotYP,
} from './lib/lattice'
import {
  Button,
  Controls,
  DRAG_RAD,
  Stage,
  clampPitch,
  css,
  dueToMeasure,
  ease,
  fmt,
  layerTones,
  paintScene,
  palette,
  useReducedMotion,
  type Frame,
} from './lib/stage'
import './dims.css'

export const DEFAULTS = {
  n: 10, // cells per side
  fill: 0.86, // cell mark as a share of the pitch
}
export const PARAM_HINTS = {
  n: { min: 3, max: 16, step: 1 },
  fill: { min: 0.2, max: 1, step: 0.02 },
}

const BLEND_MS = 700

// Face-on, turn out to the three-quarter view, hold, come back.
function autoPose(t: number): [number, number] {
  const u = t % 18
  const a = u < 2 ? 0 : u < 7 ? ease((u - 2) / 5) : u < 12 ? 1 : u < 16 ? 1 - ease((u - 12) / 4) : 0
  return [GLANCE_YAW * a, GLANCE_PITCH * a]
}

export default function GridAndCube(props: FigureProps) {
  const n = Math.round(num(props.n, DEFAULTS.n))
  const fill = num(props.fill, DEFAULTS.fill)
  const reduced = useReducedMotion()
  const [user, setUser] = useState<[number, number] | null>(null)
  const [paused, setPaused] = useState(false)
  const [read, setRead] = useState({ visible: n * n, ratio: 1 })
  const pose = useRef<[number, number]>([0, 0])
  // A term in the prose that points here (hovered or pinned) settles the cube
  // on the three-quarter view; letting go eases back to where it was.
  const { activePart } = useFigureHighlight(props.figureId)
  const called = activePart !== undefined
  const blend = useRef<{ from: [number, number]; at: number } | null>(null)
  const [blending, setBlending] = useState(false)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    blend.current = { from: pose.current, at: performance.now() }
    setBlending(true)
    const id = setTimeout(() => setBlending(false), BLEND_MS + 80)
    return () => clearTimeout(id)
  }, [called])
  const meas = useRef({ key: '', at: 0 })

  const kit = useMemo(
    () => ({
      cube: new Scene(n * n * n),
      meter: new Meter([n, n, n]),
    }),
    [n],
  )
  const still: [number, number] | null = user ?? (reduced ? [GLANCE_YAW, GLANCE_PITCH] : null)
  const playing = !still && !paused
  const animate = playing || blending

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    let [yaw, pitch] = called ? [GLANCE_YAW, GLANCE_PITCH] : (still ?? autoPose(f.t))
    const b = blend.current
    if (b) {
      const k = ease((performance.now() - b.at) / BLEND_MS)
      if (k >= 1) blend.current = null
      else {
        yaw = b.from[0] + (yaw - b.from[0]) * k
        pitch = b.from[1] + (pitch - b.from[1]) * k
      }
    }
    pose.current = [yaw, pitch]
    const gap = 12
    const panel = (w - gap) / 2
    const side = Math.min(panel / 1.74, 230)
    const s = side / n
    const pal = palette(theme, layerTones(theme, n))
    const showEdge = s * fill >= 11
    const edge = showEdge ? css(theme.figBg, 0.55) : null
    const cxs = [panel / 2, panel + gap + panel / 2]

    // the grid's own square, behind both, so the two outlines can be compared
    ctx.strokeStyle = css(theme.text2, 0.55)
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    for (const cx of cxs) ctx.strokeRect(cx - side / 2, h / 2 - side / 2, side, side)
    ctx.setLineDash([])

    // Left panel: flat n × n grid drawn directly with fillRect (no 3D projection or sort needed).
    const cellSize = s * fill
    const pad = (s - cellSize) / 2
    const gx0 = cxs[0] - side / 2 + pad
    const gy0 = h / 2 - side / 2 + pad
    ctx.fillStyle = pal[0][Math.round(((0.6 + 0.4 * 0.57 - 0.6) / 0.4) * 7)]
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) ctx.fillRect(gx0 + i * s, gy0 + j * s, cellSize, cellSize)

    kit.cube.reset()
    cubelets(kit.cube, [n, n, n], fill, { R: rotYP(yaw, pitch), cam: ORTHO, s, cx: cxs[1], cy: h / 2 })
    paintScene(ctx, kit.cube, pal, (id) => n - 1 - Math.floor(id / (n * n)), edge)

    if (dueToMeasure(meas.current, `${yaw.toFixed(4)},${pitch.toFixed(4)},${fill},${n}`, f.animating)) {
      const visible = countAtLeast(kit.meter.measure(fill, yaw, pitch), MIN_PX)
      const ratio = outlineArea(REF_SIDE, yaw, pitch) / (REF_SIDE * REF_SIDE)
      setRead((r) => (r.visible === visible && Math.abs(r.ratio - ratio) < 0.005 ? r : { visible, ratio }))
    }
  }

  const onDrag = (dx: number, dy: number) => {
    // Cancel any active term-highlight blend immediately so it never fights the user's drag.
    if (blend.current) {
      blend.current = null
      setBlending(false)
    }
    const next: [number, number] = [pose.current[0] + dx * DRAG_RAD, clampPitch(pose.current[1] + dy * DRAG_RAD)]
    // Update pose.current synchronously so rapid drags never drop deltas against stale state.
    pose.current = next
    setUser(next)
  }

  return (
    <div>
      <Stage
        height={(w) => Math.min((w - 12) / 2, 230 * 1.74) + 8}
        draw={draw}
        animate={animate}
        onDrag={onDrag}
        label={`A flat ${n} by ${n} grid beside a ${n} by ${n} by ${n} cube of cells drawn at the same scale. The cube turns from face-on, where it looks identical to the grid, to a three-quarter view.`}
      />
      <div className="dd-pair">
        <span>
          <b>{fmt(n * n)} cells</b> in a flat grid
          <br />
          all {fmt(n * n)} show
        </span>
        <span>
          <b>{fmt(n * n * n)} cells</b> in a cube
          <br />
          {fmt(read.visible)} show now, in {read.ratio.toFixed(2)}× the grid's area
        </span>
      </div>
      <Controls>
        <Button
          onClick={() => {
            if (still) {
              setUser(null)
              setPaused(false)
            } else setPaused((p) => !p)
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </Button>
        <Button onClick={() => setUser([0, 0])}>Face on</Button>
        <Button onClick={() => setUser([GLANCE_YAW, GLANCE_PITCH])}>Turned</Button>
        <span>drag the cube to turn it</span>
      </Controls>
    </div>
  )
}
