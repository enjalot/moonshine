import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { GLANCE_PITCH, GLANCE_YAW, MIN_PX, Meter, ORTHO, Scene, cubelets, rotYP } from './lib/lattice'
import {
  Button,
  Controls,
  Readout,
  Seg,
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

// Micro-parallax ("wiggle"): a gentle figure-8 rock around the three-quarter
// view, never flipping front to back. Measured with the same 320 px Meter.

export const DEFAULTS = {
  fill: 0.5, // half-width (16 px) marks, where small sways uncover deep layers
  amp: 20, // degrees of sway in yaw (±amp)
  period: 12, // seconds for one full figure-8 sway
}
export const PARAM_HINTS = {
  fill: { min: 0.3, max: 1, step: 0.05 },
  amp: { min: 0, max: 30, step: 5 },
  period: { min: 6, max: 30, step: 1 },
}

const N = 10
const RAD = Math.PI / 180

function swayPose(u: number, ampDeg: number): [number, number] {
  const a = 2 * Math.PI * u
  const amp = ampDeg * RAD
  return [GLANCE_YAW + amp * Math.sin(a), GLANCE_PITCH + amp * 0.45 * Math.sin(2 * a)]
}

export default function Wiggle(props: FigureProps) {
  const period = num(props.period, DEFAULTS.period)
  const reduced = useReducedMotion()
  const [fill, setFill] = useState(num(props.fill, DEFAULTS.fill))
  const [amp, setAmp] = useState(Math.round(num(props.amp, DEFAULTS.amp)))
  const [paused, setPaused] = useState(false)
  const [run, setRun] = useState(0)
  const [tally, setTally] = useState({ seen: 0, now: 0 })
  const kit = useMemo(() => ({ sc: new Scene(N * N * N), meter: new Meter([N, N, N]) }), [])
  const acc = useRef({ key: '', level: new Uint8Array(N * N * N), seen: 0 })
  const meas = useRef({ key: '', at: 0 })
  const animate = !paused && !reduced

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    const key = `${fill}|${amp}|${run}`
    const a = acc.current
    if (a.key !== key) {
      a.key = key
      a.level.fill(0)
      a.seen = 0
      // Under reduced motion, pre-accumulate one full sway off screen so the
      // opening still shows the real result of the chosen angle.
      if (reduced) {
        const steps = amp === 0 ? 1 : 36
        for (let s = 0; s < steps; s++) {
          const [ry, rp] = swayPose(s / steps, amp)
          const c = kit.meter.measure(fill, ry, rp)
          for (let i = 0; i < c.length; i++)
            if (c[i] >= MIN_PX && !a.level[i]) {
              a.level[i] = 2
              a.seen++
            }
        }
      }
    }

    const u = reduced ? 0.12 : (f.t % period) / period
    const [yaw, pitch] = swayPose(u, amp)
    const side = Math.min(w, h) / 1.74
    const pal = palette(theme, layerTones(theme, N))
    kit.sc.reset()
    cubelets(kit.sc, [N, N, N], fill, { R: rotYP(yaw, pitch), cam: ORTHO, s: side / N, cx: w / 2, cy: h / 2 })
    const edge = fill > 0.55 && (side / N) * fill >= 11 ? css(theme.figBg, 0.5) : null
    paintScene(ctx, kit.sc, pal, (id) => N - 1 - Math.floor(id / (N * N)), edge)

    if (dueToMeasure(meas.current, `${key}|${u.toFixed(3)}`, f.animating, 90)) {
      const counts = kit.meter.measure(fill, yaw, pitch)
      let now = 0
      for (let i = 0; i < counts.length; i++) {
        if (counts[i] >= MIN_PX) {
          now++
          if (!a.level[i]) {
            a.level[i] = 2
            a.seen++
          }
        }
      }
      setTally((s) => (s.seen === a.seen && s.now === now ? s : { seen: a.seen, now }))
    }
  }

  return (
    <div>
      <div className="dd-split">
        <Stage
          height={(w) => Math.min(w, 340)}
          draw={draw}
          animate={animate}
          clockKey={`${fill}|${amp}|${run}`}
          label={`A cube of 1,000 cells rocking gently by plus or minus ${amp} degrees around the three-quarter view without turning over.`}
        />
        <Slices
          n={N}
          level={acc.current.level}
          version={`${fill}|${amp}|${run}|${tally.seen}`}
          label="The cube's ten layers laid flat. A cell lights up once it has shown during the gentle rock"
        />
      </div>
      <Readout>
        Rocking ±{amp}° with {Math.round(fill * 32)} px marks: <b>{fmt(tally.seen)} of 1,000 cells</b> have shown
        ({fmt(tally.now)} at this instant), while the orange front stays in front the whole time.
      </Readout>
      <Controls>
        <Seg
          label="marks"
          value={fill}
          options={[
            { value: 1, label: 'touching' },
            { value: 0.86, label: '28 px' },
            { value: 0.6, label: '19 px' },
            { value: 0.5, label: '16 px' },
          ]}
          onChange={(v) => {
            setFill(v)
            setPaused(false)
          }}
        />
        <Slider
          label="sway"
          min={0}
          max={30}
          step={5}
          value={amp}
          onChange={(v) => setAmp(Math.round(v))}
          show={`±${amp}°`}
        />
        <Button onClick={() => setPaused((p) => !p)}>{animate ? 'Pause' : 'Play'}</Button>
        <Button
          onClick={() => {
            setPaused(false)
            setRun((r) => r + 1)
          }}
        >
          Reset
        </Button>
      </Controls>
    </div>
  )
}
