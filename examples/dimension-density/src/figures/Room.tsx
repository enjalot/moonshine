import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { IdBuffer, MIN_PX, REF_SIDE, Scene, countPixels, rasterScene } from './lib/lattice'
import { buildRoom } from './room'
import {
  Button,
  Controls,
  Readout,
  Slider,
  Stage,
  css,
  dueToMeasure,
  ease,
  fmt,
  paintScene,
  palette,
  useReducedMotion,
  type Frame,
} from './lib/stage'
import './dims.css'

export const DEFAULTS = {
  fold: 1, // 0 = the five walls laid flat, 1 = folded into a room
  step: 0, // 0 = standing back so the opening fills the frame, 1 = in the doorway
}
export const PARAM_HINTS = {
  fold: { min: 0, max: 1, step: 0.01 },
  step: { min: 0, max: 1, step: 0.01 },
}

const STAGES: { label: string; to: [number, number] }[] = [
  { label: 'Flat', to: [0, 0] },
  { label: 'Room', to: [1, 0] },
  { label: 'Halfway in', to: [1, 0.5] },
  { label: 'Doorway', to: [1, 1] },
]
const GLIDE_MS = 900

// Net, fold up, look, walk to the doorway, walk back, unfold.
function autoState(t: number): [number, number] {
  const u = t % 28
  if (u < 2) return [0, 0]
  if (u < 8) return [ease((u - 2) / 6), 0]
  if (u < 12) return [1, 0]
  if (u < 18) return [1, ease((u - 12) / 6)]
  if (u < 20) return [1, 1]
  if (u < 23) return [1, 1 - ease((u - 20) / 3)]
  return [1 - ease((u - 23) / 5), 0]
}

export default function Room(props: FigureProps) {
  const reduced = useReducedMotion()
  const [user, setUser] = useState<[number, number] | null>(null)
  const [read, setRead] = useState({ fold: 0, step: 0, shown: 500, min: 0, max: 0 })
  const kit = useMemo(
    () => ({ sc: new Scene(500, 500), ref: new Scene(500, 500), buf: new IdBuffer(REF_SIDE, REF_SIDE), counts: new Int32Array(500) }),
    [],
  )
  const meas = useRef({ key: '', at: 0 })
  // a preset glides from wherever the figure is to its stage
  const glide = useRef<{ from: [number, number]; to: [number, number]; at: number } | null>(null)
  const [gliding, setGliding] = useState(false)
  const goTo = (to: [number, number]) => {
    glide.current = { from: [read.fold, read.step], to, at: performance.now() }
    setUser(to)
    setGliding(true)
    window.setTimeout(() => setGliding(false), GLIDE_MS + 80)
  }
  const still = user ?? (reduced ? ([num(props.fold, DEFAULTS.fold), num(props.step, DEFAULTS.step)] as [number, number]) : null)
  const playing = still === null
  const animate = playing || gliding

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    let [fold, step] = still ?? autoState(f.t)
    const g = glide.current
    if (g) {
      const k = ease((performance.now() - g.at) / GLIDE_MS)
      if (k >= 1) glide.current = null
      else {
        const first = Math.min(1, k * 2)
        const second = Math.max(0, k * 2 - 1)
        if (g.from[0] === 1 && g.to[0] === 1) {
          fold = 1
          step = g.from[1] + (g.to[1] - g.from[1]) * k
        } else if (g.to[0] < 1) {
          // step back out of the room, then unfold it
          step = g.from[1] * (1 - first)
          fold = g.from[0] + (g.to[0] - g.from[0]) * (g.from[1] > 0 ? second : k)
        } else {
          // fold it up, then step in
          fold = g.from[0] + (1 - g.from[0]) * (g.to[1] > 0 ? first : k)
          step = g.to[1] * (g.to[1] > 0 ? second : 0)
        }
      }
    }
    const half = Math.min(w, h) / 2 - 1
    buildRoom(kit.sc, fold, step, { s: half, cx: w / 2, cy: h / 2 })
    const pal = palette(theme, [theme.front, theme.cell])
    ctx.save()
    ctx.beginPath()
    ctx.rect(w / 2 - half, h / 2 - half, half * 2, half * 2)
    ctx.clip()
    paintScene(ctx, kit.sc, pal, (id) => (id < 100 ? 0 : 1), null)
    ctx.restore()
    ctx.strokeStyle = css(theme.text2, 0.6)
    ctx.lineWidth = 1
    ctx.strokeRect(w / 2 - half, h / 2 - half, half * 2, half * 2)

    if (dueToMeasure(meas.current, `${fold.toFixed(3)},${step.toFixed(3)}`, f.animating, 120)) {
      buildRoom(kit.ref, fold, step, { s: REF_SIDE / 2, cx: REF_SIDE / 2, cy: REF_SIDE / 2 })
      kit.buf.clear()
      rasterScene(kit.ref, kit.buf)
      countPixels(kit.buf, kit.counts)
      let shown = 0
      let min = Infinity
      let max = 0
      for (let i = 0; i < 500; i++) {
        const c = kit.counts[i]
        if (c >= MIN_PX) {
          shown++
          if (c < min) min = c
          if (c > max) max = c
        }
      }
      setRead({ fold, step, shown, min: shown ? min : 0, max })
    }
  }

  return (
    <div>
      <Stage
        height={(w) => Math.min(w, 420)}
        maxWidth={420}
        draw={draw}
        animate={animate}
        label="Five 10 by 10 walls of tiles. Laid flat they make a cross; folded up they make a room seen through its open side, inside the same square frame."
      />
      <Readout>
        <b>{fmt(read.shown)} of 500 tiles</b> are in the frame with at least {MIN_PX} px. The smallest of them has{' '}
        {fmt(read.min)} px and the largest {fmt(read.max)} px.
      </Readout>
      <Controls>
        <span className="dd-seg" role="group" aria-label="jump to a stage">
          <span className="dd-seg-buttons">
            {STAGES.map((s) => (
              <button
                key={s.label}
                type="button"
                aria-pressed={!playing && !gliding && Math.abs(read.fold - s.to[0]) < 0.005 && Math.abs(read.step - s.to[1]) < 0.005}
                onClick={() => goTo(s.to)}
              >
                {s.label}
              </button>
            ))}
          </span>
        </span>
      </Controls>
      <Controls>
        <Slider
          label="lay flat"
          min={0}
          max={1}
          step={0.01}
          value={read.fold}
          onChange={(v) => setUser([v, v < 1 ? 0 : read.step])}
          show="fold up"
        />
        <Slider
          label="stand back"
          min={0}
          max={1}
          step={0.01}
          value={read.step}
          onChange={(v) => setUser([1, v])}
          show="doorway"
        />
        <Button onClick={() => setUser(playing ? [read.fold, read.step] : null)}>{playing ? 'Pause' : 'Play'}</Button>
      </Controls>
    </div>
  )
}
