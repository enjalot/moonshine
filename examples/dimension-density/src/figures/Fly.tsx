import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { IdBuffer, MIN_PX, REF_SIDE, Scene, countPixels, cubelets, rasterScene } from './lib/lattice'
import { flightPlacement } from './flight'
import {
  Button,
  Controls,
  DRAG_RAD,
  Readout,
  Slider,
  Stage,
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

export const DEFAULTS = {
  fill: 0.32, // mark size inside the lattice
  flight: 36, // seconds for one pass
  read: 576, // px a cell needs before its label is drawn (24 × 24)
}
export const PARAM_HINTS = {
  fill: { min: 0.15, max: 0.6, step: 0.01 },
  flight: { min: 10, max: 90, step: 1 },
  read: { min: 200, max: 1500, step: 8 },
}

const N = 10
const HOLD = 5
export default function Fly(props: FigureProps) {
  const fill = num(props.fill, DEFAULTS.fill)
  const flight = num(props.flight, DEFAULTS.flight)
  const readPx = num(props.read, DEFAULTS.read)
  const reduced = useReducedMotion()
  const [run, setRun] = useState(0)
  const [userU, setUserU] = useState<number | null>(null)
  const [look, setLook] = useState<[number, number]>([0, 0])
  const [tally, setTally] = useState({ u: 0, now: 0, read: 0, seen: 0 })
  const kit = useMemo(
    () => ({
      sc: new Scene(N * N * N),
      ref: new Scene(N * N * N),
      buf: new IdBuffer(REF_SIDE, REF_SIDE),
      counts: new Int32Array(N * N * N),
      nowRead: new Uint8Array(N * N * N),
    }),
    [],
  )
  const acc = useRef({ key: '', level: new Uint8Array(N * N * N), read: 0, seen: 0 })
  const meas = useRef({ key: '', at: 0 })
  const stillU = userU ?? (reduced ? 0.45 : null)
  const animate = stillU === null

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    const key = `${run}`
    const a = acc.current
    if (a.key !== key) {
      a.key = key
      a.level.fill(0)
      a.read = 0
      a.seen = 0
    }
    if (animate && f.t > flight + HOLD) {
      setRun((r) => r + 1)
      return
    }
    const u = stillU ?? Math.min(1, f.t / flight)
    const half = Math.min(w, h) / 2

    if (dueToMeasure(meas.current, `${key}|${u.toFixed(4)}|${look[0].toFixed(3)}|${look[1].toFixed(3)}`, f.animating, 80)) {
      kit.ref.reset()
      cubelets(kit.ref, [N, N, N], fill, flightPlacement(u, look, REF_SIDE / 2, REF_SIDE / 2, REF_SIDE / 2))
      kit.buf.clear()
      rasterScene(kit.ref, kit.buf)
      countPixels(kit.buf, kit.counts)
      let now = 0
      for (let i = 0; i < kit.counts.length; i++) {
        const c = kit.counts[i]
        const lv = c >= readPx ? 2 : c >= MIN_PX ? 1 : 0
        kit.nowRead[i] = lv === 2 ? 1 : 0
        if (lv === 2) now++
        if (lv > a.level[i]) {
          if (a.level[i] === 0) a.seen++
          if (lv === 2) a.read++
          a.level[i] = lv
        }
      }
      setTally((s) =>
        s.now === now && s.read === a.read && s.seen === a.seen && Math.abs(s.u - u) < 0.004
          ? s
          : { u, now, read: a.read, seen: a.seen },
      )
    }

    kit.sc.reset()
    ctx.save()
    ctx.beginPath()
    ctx.rect(w / 2 - half, h / 2 - half, half * 2, half * 2)
    ctx.clip()
    cubelets(kit.sc, [N, N, N], fill, flightPlacement(u, look, half, w / 2, h / 2))
    const pal = palette(theme, layerTones(theme, N))
    const ink = css(theme.figBg)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    paintScene(
      ctx,
      kit.sc,
      pal,
      (id) => N - 1 - Math.floor(id / (N * N)),
      null,
      (slot) => {
        const id = kit.sc.cId[slot]
        if (!kit.nowRead[id]) return
        const size = Math.max(13, Math.min(26, kit.sc.cS[slot] * fill * 0.5))
        ctx.font = `600 ${size}px "Source Sans 3", system-ui, sans-serif`
        ctx.fillStyle = ink
        const i = id % N
        const j = Math.floor(id / N) % N
        const k = Math.floor(id / (N * N))
        ctx.fillText(`${i}${j}${k}`, kit.sc.cX[slot], kit.sc.cY[slot])
      },
    )
    ctx.restore()
    ctx.strokeStyle = css(theme.text2, 0.6)
    ctx.lineWidth = 1
    ctx.strokeRect(w / 2 - half + 0.5, h / 2 - half + 0.5, half * 2 - 1, half * 2 - 1)
  }

  return (
    <div>
      <div className="dd-split">
        <Stage
          height={(w) => Math.min(w, 340)}
          draw={draw}
          animate={animate}
          clockKey={run}
          onDrag={(dx, dy) =>
            setLook(([y, p]) => [
              Math.max(-1.2, Math.min(1.2, y - dx * DRAG_RAD * 0.5)),
              Math.max(-0.9, Math.min(0.9, p - dy * DRAG_RAD * 0.5)),
            ])
          }
          label="A view from a camera flying through a lattice of 1,000 small cubes. Cubes near the camera are large enough to carry a three-digit label; distant ones are dots."
        />
        <Slices
          n={N}
          level={acc.current.level}
          version={`${run}|${tally.read}|${tally.seen}`}
          label="The lattice's ten layers laid flat. A cell is faint once it has shown as a dot and solid once it has been close enough to label"
        />
      </div>
      <Readout>
        <b>{fmt(tally.now)} cells</b> are large enough to label right now. So far this pass has labelled{' '}
        <b>{fmt(tally.read)} of 1,000</b> and shown {fmt(tally.seen)} as at least a dot.
      </Readout>
      <Controls>
        <Slider
          label="position"
          min={0}
          max={1}
          step={0.005}
          value={tally.u}
          onChange={setUserU}
          show={`${Math.round(tally.u * 100)}%`}
        />
        <Button
          onClick={() => {
            setUserU(null)
            setLook([0, 0])
            setRun((r) => r + 1)
          }}
        >
          Fly again
        </Button>
        <span>drag the view to look around</span>
      </Controls>
    </div>
  )
}
