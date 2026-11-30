import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num, str } from './lib/params'
import { GLANCE_PITCH, GLANCE_YAW, ORTHO, Scene, ballMask, cubelets, rotYP } from './lib/lattice'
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
  fmt,
  mix,
  paintScene,
  palette,
  useReducedMotion,
  type Frame,
} from './lib/stage'
import './dims.css'

export const DEFAULTS = {
  mode: 'slices', // 'slices' (one cube at a time, with the row of ten) or 'flat' (a grid of grids)
  w: 4, // slice shown when the figure is still
  sweep: 22, // seconds for the slice to run there and back
}
export const PARAM_HINTS = {
  w: { min: 0, max: 9, step: 1 },
  sweep: { min: 8, max: 60, step: 1 },
}

const N = 10
const N3 = N * N * N
const BALL = ballMask(N)
const PER_SLICE = Array.from({ length: N }, (_, l) => BALL.subarray(l * N3, (l + 1) * N3).reduce((a, b) => a + b, 0))
const IN_BALL = PER_SLICE.reduce((a, b) => a + b, 0)

// the 12 edges of a box of side N, as pairs of corner bit patterns
const BOX_EDGES: [number, number][] = []
for (let v = 0; v < 8; v++) for (let bit = 1; bit < 8; bit <<= 1) if (!(v & bit)) BOX_EDGES.push([v, v | bit])

export default function FourthAxis(props: FigureProps) {
  const sweep = num(props.sweep, DEFAULTS.sweep)
  const reduced = useReducedMotion()
  const [mode, setMode] = useState(str(props.mode, DEFAULTS.mode) === 'flat' ? 'flat' : 'slices')
  const [view, setView] = useState<[number, number]>([GLANCE_YAW, GLANCE_PITCH])
  const [userW, setUserW] = useState<number | null>(null)
  const [shownW, setShownW] = useState(0)
  const [cellPx, setCellPx] = useState(0)
  const kit = useMemo(() => ({ main: new Scene(N3), mini: new Scene(N3), fills: new Float32Array(N3) }), [])
  const last = useRef(-1)
  const stillW = userW ?? (reduced ? Math.round(num(props.w, DEFAULTS.w)) : null)
  const animate = stillW === null

  const box = (ctx: CanvasRenderingContext2D, R: number[], s: number, cx: number, cy: number) => {
    const hn = N / 2
    const pt = (bits: number): [number, number] => {
      const x = bits & 1 ? hn : -hn
      const y = bits & 2 ? hn : -hn
      const z = bits & 4 ? hn : -hn
      return [cx + s * (R[0] * x + R[1] * y + R[2] * z), cy - s * (R[3] * x + R[4] * y + R[5] * z)]
    }
    ctx.beginPath()
    for (const [a, b] of BOX_EDGES) {
      const p = pt(a)
      const q = pt(b)
      ctx.moveTo(p[0], p[1])
      ctx.lineTo(q[0], q[1])
    }
    ctx.stroke()
  }

  const draw = (f: Frame) => {
    const { ctx, w, h, theme } = f
    const wNow = stillW ?? Math.round(4.5 - 4.5 * Math.cos((2 * Math.PI * f.t) / sweep))
    if (wNow !== last.current) {
      last.current = wNow
      setShownW(wNow)
    }
    const hot = css(theme.front)

    if (mode === 'flat') {
      // 10 × 10 blocks (w across, z down), each a 10 × 10 grid (x across, y up)
      const pad = 18
      const gap = Math.max(2, Math.round(w / 140))
      const cell = (w - pad - gap * (N - 1)) / (N * N)
      setCellPx((c) => (Math.abs(c - cell) < 0.05 ? c : cell))
      const off = css(theme.unseen)
      const offNow = css(mix(theme.unseen, theme.text2, 0.3))
      ctx.font = '13px "Source Sans 3", system-ui, sans-serif'
      ctx.fillStyle = css(theme.text2)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText('4th axis →', pad, 12)
      ctx.save()
      ctx.translate(12, pad + 2)
      ctx.rotate(Math.PI / 2)
      ctx.fillText('3rd axis →', 0, 0)
      ctx.restore()
      for (let l = 0; l < N; l++)
        for (let k = 0; k < N; k++) {
          const bx = pad + l * (cell * N + gap)
          const by = pad + k * (cell * N + gap)
          for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++) {
              const on = BALL[i + N * (j + N * (k + N * l))]
              ctx.fillStyle = on ? hot : l === wNow ? offNow : off
              ctx.fillRect(bx + i * cell, by + (N - 1 - j) * cell, Math.max(1, cell - 0.6), Math.max(1, cell - 0.6))
            }
        }
      return
    }

    const R = rotYP(view[0], view[1])
    const stripH = w / N
    const mainH = h - stripH - 26
    const side = Math.min(w, mainH) / 1.74
    const pal = palette(theme, [theme.front, theme.cell])
    const slice = BALL.subarray(wNow * N3, (wNow + 1) * N3)
    for (let i = 0; i < N3; i++) kit.fills[i] = slice[i] ? 0.66 : 0.12
    ctx.strokeStyle = css(theme.text2, 0.5)
    ctx.lineWidth = 1
    box(ctx, R, side / N, w / 2, mainH / 2)
    kit.main.reset()
    cubelets(kit.main, [N, N, N], 0, { R, cam: ORTHO, s: side / N, cx: w / 2, cy: mainH / 2 }, null, kit.fills)
    paintScene(ctx, kit.main, pal, (id) => (slice[id] ? 0 : 1), null)

    // the row of ten: every slice, small
    const ms = stripH / 1.74 / N
    const y0 = mainH + stripH / 2
    ctx.font = '13px "Source Sans 3", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    for (let l = 0; l < N; l++) {
      const cx = (l + 0.5) * stripH
      const now = l === wNow
      ctx.strokeStyle = css(theme.text2, now ? 0.9 : 0.35)
      box(ctx, R, ms, cx, y0)
      kit.mini.reset()
      cubelets(kit.mini, [N, N, N], 0.86, { R, cam: ORTHO, s: ms, cx, cy: y0 }, BALL.subarray(l * N3, (l + 1) * N3))
      paintScene(ctx, kit.mini, pal, () => 0, null)
      ctx.fillStyle = css(now ? theme.text : theme.text2)
      ctx.font = `${now ? 600 : 400} 13px "Source Sans 3", system-ui, sans-serif`
      ctx.fillText(String(l + 1), cx, h - 4)
    }
  }

  return (
    <div>
      <Stage
        key={mode}
        height={(w) => (mode === 'flat' ? w : Math.min(w, 380) + w / N + 26)}
        maxWidth={mode === 'flat' ? 600 : 640}
        draw={draw}
        animate={animate}
        onDrag={mode === 'flat' ? undefined : (dx, dy) => setView(([y, p]) => [y + dx * DRAG_RAD, clampPitch(p + dy * DRAG_RAD)])}
        label={
          mode === 'flat'
            ? 'All 10,000 cells of the four-dimensional lattice laid flat as a ten by ten arrangement of ten by ten grids, with the cells of the ball highlighted.'
            : 'One three-dimensional slice of the four-dimensional lattice shown as a cube, above a row of all ten slices. The cells of the ball in each slice are highlighted.'
        }
      />
      <Readout>
        {mode === 'flat' ? (
          <>
            All <b>10,000 cells</b> are on screen at once, each {cellPx.toFixed(1)} px wide at this size. Slice {shownW + 1}{' '}
            is the shaded column; {fmt(PER_SLICE[shownW])} of the ball's {fmt(IN_BALL)} cells are in it.
          </>
        ) : (
          <>
            Slice <b>{shownW + 1} of 10</b> along the fourth axis holds {fmt(PER_SLICE[shownW])} of the ball's {fmt(IN_BALL)}{' '}
            cells. The row underneath is all ten slices at a tenth of the width.
          </>
        )}
      </Readout>
      <Controls>
        <Seg
          label="show it as"
          value={mode}
          options={[
            { value: 'slices', label: 'a cube per slice' },
            { value: 'flat', label: 'a grid of grids' },
          ]}
          onChange={setMode}
        />
        <Slider label="slice" min={0} max={N - 1} step={1} value={shownW} onChange={setUserW} show={`${shownW + 1} of 10`} />
        <Button onClick={() => setUserW(animate ? shownW : null)}>{animate ? 'Pause' : 'Play'}</Button>
      </Controls>
    </div>
  )
}
