import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num } from './lib/params'
import { MIN_PX, Meter, ORTHO, Scene, cubelets, rotYP, tumblePose } from './lib/lattice'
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

export const DEFAULTS = {
  fill: 1, // mark size the figure opens on
  turn: 40, // seconds for one tumble
}
export const PARAM_HINTS = {
  fill: { min: 0.3, max: 1, step: 0.05 },
  turn: { min: 10, max: 90, step: 1 },
}

const N = 10
const HOLD = 6 // seconds to rest on the result before starting again

export default function Tumble(props: FigureProps) {
  const turn = num(props.turn, DEFAULTS.turn)
  const reduced = useReducedMotion()
  const [fill, setFill] = useState(num(props.fill, DEFAULTS.fill))
  const [run, setRun] = useState(0)
  const [userU, setUserU] = useState<number | null>(null)
  const [tally, setTally] = useState({ seen: 0, u: 0 })
  const kit = useMemo(() => ({ sc: new Scene(N * N * N), meter: new Meter([N, N, N]) }), [])
  const acc = useRef({ key: '', level: new Uint8Array(N * N * N), seen: 0 })
  const meas = useRef({ key: '', at: 0 })
  const stillU = userU ?? (reduced ? 0.12 : null)
  const animate = stillU === null

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    const key = `${fill}|${run}`
    const a = acc.current
    if (a.key !== key) {
      a.key = key
      a.level.fill(0)
      a.seen = 0
    }
    if (animate && f.t > turn + HOLD) {
      setRun((r) => r + 1)
      return
    }
    const u = stillU ?? Math.min(1, f.t / turn)
    const [yaw, pitch] = tumblePose(u)
    const side = Math.min(w, h) / 1.74
    const pal = palette(theme, layerTones(theme, N))
    kit.sc.reset()
    cubelets(kit.sc, [N, N, N], fill, { R: rotYP(yaw, pitch), cam: ORTHO, s: side / N, cx: w / 2, cy: h / 2 })
    const edge = fill > 0.5 && (side / N) * fill >= 11 ? css(theme.figBg, 0.5) : null
    paintScene(ctx, kit.sc, pal, (id) => N - 1 - Math.floor(id / (N * N)), edge)

    if (dueToMeasure(meas.current, `${key}|${u.toFixed(4)}`, f.animating, 90)) {
      const counts = kit.meter.measure(fill, yaw, pitch)
      for (let i = 0; i < counts.length; i++)
        if (counts[i] >= MIN_PX && !a.level[i]) {
          a.level[i] = 2
          a.seen++
        }
      setTally((s) => (s.seen === a.seen && Math.abs(s.u - u) < 0.004 ? s : { seen: a.seen, u }))
    }
  }

  const restart = () => {
    setUserU(null)
    setRun((r) => r + 1)
  }

  return (
    <div>
      <div className="dd-split">
        <Stage
          height={(w) => Math.min(w, 340)}
          draw={draw}
          animate={animate}
          clockKey={`${fill}|${run}`}
          label="A cube of 1,000 cells tumbling through one full turn so that all six faces pass in front."
        />
        <Slices
          n={N}
          level={acc.current.level}
          version={`${fill}|${run}|${tally.seen}`}
          label="The cube's ten layers laid flat. A cell is lit once it has shown during the turn"
        />
      </div>
      <Readout>
        {Math.round(tally.u * 100)}% of the way round: <b>{fmt(tally.seen)} of 1,000 cells</b> have shown at least {MIN_PX} px
        at some moment.
        {tally.u >= 0.999 && tally.seen < 1000 && <> The other {fmt(1000 - tally.seen)} never came into view.</>}
      </Readout>
      <Controls>
        <Seg
          label="marks"
          value={fill}
          options={[
            { value: 1, label: 'touching' },
            { value: 0.86, label: '28 px' },
            { value: 0.6, label: '19 px' },
          ]}
          onChange={(v) => {
            setFill(v)
            setUserU(null)
          }}
        />
        <Slider
          label="turn"
          min={0}
          max={1}
          step={0.005}
          value={tally.u}
          onChange={setUserU}
          show={`${Math.round(tally.u * 360)}°`}
        />
        <Button onClick={restart}>Start again</Button>
      </Controls>
    </div>
  )
}
