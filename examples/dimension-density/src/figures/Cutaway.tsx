import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import {
  GLANCE_PITCH,
  GLANCE_YAW,
  IdBuffer,
  MIN_PX,
  ORTHO,
  REF_SIDE,
  Scene,
  countPixels,
  cubelets,
  rasterScene,
  rotYP,
} from './lib/lattice'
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
  fmt,
  layerTones,
  paintScene,
  palette,
  useReducedMotion,
  type Frame,
} from './lib/stage'
import Slices from './Slices'
import './dims.css'

// Volumetric cutaway (Elmqvist & Tsigas 2008): sweep a clipping plane through
// a cube of full-size marks. Every cell on the exposed cut face reaches the
// 576 px label threshold while keeping the remaining cube behind it as context.

export const DEFAULTS = {
  fill: 0.86, // 28 px marks, same as the first figure
  read: 576, // px a cell needs to count as label-sized (24 × 24)
  sweep: 20, // seconds to peel from front to back
}
export const PARAM_HINTS = {
  fill: { min: 0.5, max: 1, step: 0.02 },
  read: { min: 200, max: 1000, step: 16 },
  sweep: { min: 8, max: 40, step: 1 },
}

const N = 10
const HOLD = 3.5
type Axis = 'z' | 'y' | 'x'

function buildMask(mask: Uint8Array, axis: Axis, keepLayers: number) {
  // keepLayers is 1..N (number of layers remaining; N = full cube, 1 = backmost layer)
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const coord = axis === 'z' ? k : axis === 'y' ? j : i
        mask[i + N * (j + N * k)] = coord < keepLayers ? 1 : 0
      }
}

export default function Cutaway(props: FigureProps) {
  const fill = num(props.fill, DEFAULTS.fill)
  const readPx = num(props.read, DEFAULTS.read)
  const sweep = num(props.sweep, DEFAULTS.sweep)
  const reduced = useReducedMotion()

  const [axis, setAxis] = useState<Axis>('z')
  const [view, setView] = useState<[number, number]>([GLANCE_YAW, GLANCE_PITCH])
  const [userKeep, setUserKeep] = useState<number | null>(null)
  const [run, setRun] = useState(0)
  const [tally, setTally] = useState({ keep: N, nowRead: 0, totalRead: 0, seen: 0 })

  const kit = useMemo(() => {
    const pad = Math.ceil(REF_SIDE * 1.8)
    return {
      sc: new Scene(N * N * N),
      ref: new Scene(N * N * N),
      buf: new IdBuffer(pad, pad),
      counts: new Int32Array(N * N * N),
      nowRead: new Uint8Array(N * N * N),
      mask: new Uint8Array(N * N * N),
    }
  }, [])
  const acc = useRef({ key: '', level: new Uint8Array(N * N * N), read: 0, seen: 0 })
  const meas = useRef({ key: '', at: 0 })
  const stillKeep = userKeep ?? (reduced ? 6 : null)
  const animate = stillKeep === null

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    const key = `${axis}|${run}`
    const a = acc.current
    if (a.key !== key) {
      a.key = key
      a.level.fill(0)
      a.read = 0
      a.seen = 0
    }
    if (animate && f.t > sweep + HOLD) {
      setRun((r) => r + 1)
      return
    }
    const keep = stillKeep ?? Math.max(1, N - Math.min(N - 1, Math.floor((f.t / sweep) * N)))
    buildMask(kit.mask, axis, keep)

    const R = rotYP(view[0], view[1])
    const mKey = `${key}|${keep}|${view[0].toFixed(3)}|${view[1].toFixed(3)}|${fill}`
    if (dueToMeasure(meas.current, mKey, f.animating, 90)) {
      kit.ref.reset()
      cubelets(
        kit.ref,
        [N, N, N],
        fill,
        { R, cam: ORTHO, s: REF_SIDE / N, cx: kit.buf.w / 2, cy: kit.buf.h / 2 },
        kit.mask,
      )
      kit.buf.clear()
      rasterScene(kit.ref, kit.buf)
      countPixels(kit.buf, kit.counts)
      let nowRead = 0
      for (let i = 0; i < kit.counts.length; i++) {
        const c = kit.counts[i]
        const lv = c >= readPx ? 2 : c >= MIN_PX ? 1 : 0
        kit.nowRead[i] = lv === 2 ? 1 : 0
        if (lv === 2) nowRead++
        if (lv > a.level[i]) {
          if (a.level[i] === 0) a.seen++
          if (lv === 2) a.read++
          a.level[i] = lv
        }
      }
      setTally((s) =>
        s.keep === keep && s.nowRead === nowRead && s.totalRead === a.read && s.seen === a.seen
          ? s
          : { keep, nowRead, totalRead: a.read, seen: a.seen },
      )
    }

    const side = Math.min(w, h) / 1.74
    const pal = palette(theme, layerTones(theme, N))
    const edge = (side / N) * fill >= 11 ? css(theme.figBg, 0.55) : null
    const ink = css(theme.figBg)
    kit.sc.reset()
    cubelets(kit.sc, [N, N, N], fill, { R, cam: ORTHO, s: side / N, cx: w / 2, cy: h / 2 }, kit.mask)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    paintScene(
      ctx,
      kit.sc,
      pal,
      (id) => N - 1 - Math.floor(id / (N * N)),
      edge,
      (slot) => {
        const id = kit.sc.cId[slot]
        // Label cells on the active cut face that pass the label threshold
        const i = id % N
        const j = Math.floor(id / N) % N
        const k = Math.floor(id / (N * N))
        const coord = axis === 'z' ? k : axis === 'y' ? j : i
        if (coord !== keep - 1 || !kit.nowRead[id]) return
        const pxSize = Math.max(13, Math.min(16, kit.sc.cS[slot] * fill * 0.44))
        // Only draw inline text if cells are wide enough on this screen not to collide
        if (kit.sc.cS[slot] * fill < 18) return
        ctx.font = `600 ${pxSize}px "Source Sans 3", system-ui, sans-serif`
        ctx.fillStyle = ink
        ctx.fillText(`${i}${j}${k}`, kit.sc.cX[slot], kit.sc.cY[slot])
      },
    )
  }

  const peeled = N - tally.keep

  return (
    <div>
      <div className="dd-split">
        <Stage
          height={(w) => Math.min(w, 340)}
          draw={draw}
          animate={animate}
          clockKey={`${axis}|${run}`}
          onDrag={(dx, dy) => setView(([y, p]) => [y + dx * DRAG_RAD, clampPitch(p + dy * DRAG_RAD)])}
          label={`A cube of 1,000 cells peeled back by ${peeled} layers to expose an interior slice at full mark size.`}
        />
        <Slices
          n={N}
          level={acc.current.level}
          version={`${axis}|${run}|${tally.totalRead}|${tally.seen}`}
          label="The cube's ten layers laid flat. A cell is faint once it has shown as a dot and solid once it has reached label size"
        />
      </div>
      <Readout>
        Cut at layer <b>{peeled + 1} of 10</b>: <b>{fmt(tally.nowRead)} cells</b> are at label size ({readPx} px) right now.
        So far this sweep has brought <b>{fmt(tally.totalRead)} of 1,000</b> to label size.
      </Readout>
      <Controls>
        <Seg
          label="peel from"
          value={axis}
          options={[
            { value: 'z', label: 'front' },
            { value: 'y', label: 'top' },
            { value: 'x', label: 'right' },
          ]}
          onChange={(v) => {
            setAxis(v)
            setUserKeep(null)
            setRun((r) => r + 1)
          }}
        />
        <Slider
          label="cut depth"
          min={0}
          max={N - 1}
          step={1}
          value={peeled}
          onChange={(v) => setUserKeep(N - Math.round(v))}
          show={`layer ${peeled + 1}`}
        />
        <Button
          onClick={() => {
            setUserKeep(null)
            setRun((r) => r + 1)
          }}
        >
          Sweep again
        </Button>
      </Controls>
    </div>
  )
}
