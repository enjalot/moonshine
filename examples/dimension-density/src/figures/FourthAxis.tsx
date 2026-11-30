import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num, str } from './lib/params'
import { GLANCE_PITCH, GLANCE_YAW, ORTHO, Scene, ballMask, cubelets, rotYP, turn4 } from './lib/lattice'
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
  slab: 1, // adjacent slices merged into a prosection (1 = pure slice, 10 = all slices)
  sweep: 22, // seconds for the slice to run there and back
}
export const PARAM_HINTS = {
  w: { min: 0, max: 9, step: 1 },
  slab: { min: 1, max: 10, step: 1 },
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
  const [slab, setSlab] = useState(() => {
    const v = Math.round(num(props.slab, DEFAULTS.slab))
    return [1, 2, 3, 5, 10].includes(v) ? v : 1
  })
  const [view, setView] = useState<[number, number]>([GLANCE_YAW, GLANCE_PITCH])
  const [userW, setUserW] = useState<number | null>(null)
  const [shownW, setShownW] = useState(0)
  const [cellPx, setCellPx] = useState(0)
  const kit = useMemo(() => ({ main: new Scene(N3), mini: new Scene(N3), fills: new Float32Array(N3) }), [])
  const last = useRef(-1)
  const stillW = userW ?? (reduced ? Math.round(num(props.w, DEFAULTS.w)) : null)
  const animate = stillW === null && slab < N

  const slabBounds = (center: number): [number, number] => {
    const start = Math.max(0, Math.min(N - slab, center - Math.floor((slab - 1) / 2)))
    return [start, start + slab - 1]
  }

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
    const wNow = slab === N ? 4 : stillW ?? Math.round(4.5 - 4.5 * Math.cos((2 * Math.PI * f.t) / sweep))
    if (wNow !== last.current) {
      last.current = wNow
      setShownW(wNow)
    }
    const [w0, w1] = slabBounds(wNow)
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
          const inSlab = l >= w0 && l <= w1
          for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++) {
              const on = BALL[i + N * (j + N * (k + N * l))]
              ctx.fillStyle = on ? hot : inSlab ? offNow : off
              ctx.fillRect(bx + i * cell, by + (N - 1 - j) * cell, Math.max(1, cell - 0.6), Math.max(1, cell - 0.6))
            }
        }
      return
    }

    const R = rotYP(view[0], view[1])
    const stripH = w / N
    const mainH = h - stripH - 26
    const side = Math.min(w, mainH) / (slab > 1 ? 2.02 : 1.74)
    const pal = palette(theme, [theme.front, theme.cell])
    if (slab === 1) {
      const slice = BALL.subarray(wNow * N3, (wNow + 1) * N3)
      for (let i = 0; i < N3; i++) kit.fills[i] = slice[i] ? 0.66 : 0.12
      ctx.strokeStyle = css(theme.text2, 0.5)
      ctx.lineWidth = 1
      box(ctx, R, side / N, w / 2, mainH / 2)
      kit.main.reset()
      cubelets(kit.main, [N, N, N], 0, { R, cam: ORTHO, s: side / N, cx: w / 2, cy: mainH / 2 }, null, kit.fills)
      paintScene(ctx, kit.main, pal, (id) => (slice[id] ? 0 : 1), null)
    } else {
      // Prosection slab (Furnas & Buja 1994): project `slab` adjacent slices
      // with a slight 18° turn into the 4th axis so layers fan out instead of
      // colliding on identical pixels.
      const s = side / N
      const cx0 = w / 2
      const cy0 = mainH / 2
      const alpha = (18 * Math.PI) / 180
      const ca = Math.cos(alpha)
      const sa = Math.sin(alpha)
      const hn = (N - 1) / 2
      const wMid = (w0 + w1) / 2
      ctx.strokeStyle = css(theme.text2, 0.45)
      ctx.lineWidth = 1
      box(ctx, R, s, cx0, cy0)

      // Collect points from the active slab, sort far-to-near, paint dots
      const pts: { sx: number; sy: number; sz: number; on: number; l: number }[] = []
      for (let l = w0; l <= w1; l++) {
        const w4 = l - wMid
        for (let k = 0; k < N; k++)
          for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++) {
              const idx = i + N * (j + N * (k + N * l))
              const [x3, y3, z3] = turn4(i - hn, j - hn, k - hn, w4, ca, sa, 1, 0)
              pts.push({
                sx: cx0 + s * (R[0] * x3 + R[1] * y3 + R[2] * z3),
                sy: cy0 - s * (R[3] * x3 + R[4] * y3 + R[5] * z3),
                sz: R[6] * x3 + R[7] * y3 + R[8] * z3,
                on: BALL[idx],
                l,
              })
            }
      }
      pts.sort((a, b) => a.sz - b.sz)
      const ramp = Array.from({ length: N }, (_, l) => css(mix(theme.w0, theme.w1, l / (N - 1)), 0.55))
      const rBg = Math.max(1.1, s * 0.09)
      const rBall = Math.max(2.4, s * 0.3)
      const TAU = Math.PI * 2
      for (let p = 0; p < pts.length; p++) {
        const pt = pts[p]
        ctx.fillStyle = pt.on ? hot : ramp[pt.l]
        ctx.beginPath()
        ctx.arc(pt.sx, pt.sy, pt.on ? rBall : rBg, 0, TAU)
        ctx.fill()
      }
    }

    // the row of ten: every slice, small
    const ms = stripH / 1.74 / N
    const y0 = mainH + stripH / 2
    ctx.font = '13px "Source Sans 3", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    for (let l = 0; l < N; l++) {
      const cx = (l + 0.5) * stripH
      const inSlab = l >= w0 && l <= w1
      ctx.strokeStyle = css(theme.text2, inSlab ? 0.9 : 0.3)
      ctx.lineWidth = inSlab ? 1.4 : 1
      box(ctx, R, ms, cx, y0)
      kit.mini.reset()
      cubelets(kit.mini, [N, N, N], 0.86, { R, cam: ORTHO, s: ms, cx, cy: y0 }, BALL.subarray(l * N3, (l + 1) * N3))
      paintScene(ctx, kit.mini, pal, () => 0, null)
      ctx.fillStyle = css(inSlab ? theme.text : theme.text2)
      ctx.font = `${inSlab ? 600 : 400} 13px "Source Sans 3", system-ui, sans-serif`
      ctx.fillText(String(l + 1), cx, h - 4)
    }
  }

  const [dispW0, dispW1] = slabBounds(shownW)
  const ballInSlab = PER_SLICE.slice(dispW0, dispW1 + 1).reduce((a, b) => a + b, 0)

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
            : slab === 1
              ? 'One three-dimensional slice of the four-dimensional lattice shown as a cube, above a row of all ten slices. The cells of the ball in each slice are highlighted.'
              : `A prosection slab of ${slab} adjacent slices of the four-dimensional lattice projected together, above a row of all ten slices.`
        }
      />
      <Readout>
        {mode === 'flat' ? (
          <>
            All <b>10,000 cells</b> are on screen at once, each {cellPx.toFixed(1)} px wide at this size.{' '}
            {slab === 1 ? (
              <>
                Slice {shownW + 1} is the shaded column; {fmt(PER_SLICE[shownW])} of the ball's {fmt(IN_BALL)} cells are in it.
              </>
            ) : (
              <>
                Slices {dispW0 + 1}–{dispW1 + 1} are shaded; together they hold {fmt(ballInSlab)} of the ball's {fmt(IN_BALL)} cells.
              </>
            )}
          </>
        ) : slab === 1 ? (
          <>
            Slice <b>{shownW + 1} of 10</b> along the fourth axis holds {fmt(PER_SLICE[shownW])} of the ball's {fmt(IN_BALL)}{' '}
            cells. The row underneath is all ten slices at a tenth of the width.
          </>
        ) : (
          <>
            Prosection of <b>{slab} slices ({dispW0 + 1}–{dispW1 + 1})</b>: {fmt(slab * N3)} cells projected together with{' '}
            <b>{fmt(ballInSlab)} of the ball's {fmt(IN_BALL)} cells</b> inside the slab.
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
        <Seg
          label="slab"
          value={slab}
          options={[
            { value: 1, label: '1' },
            { value: 2, label: '2' },
            { value: 3, label: '3' },
            { value: 5, label: '5' },
            { value: 10, label: 'all 10' },
          ]}
          onChange={(v) => {
            setSlab(v)
            if (v > 1 && stillW === null) setUserW(4)
          }}
        />
        {slab < N && (
          <Slider
            label="slice"
            min={0}
            max={N - 1}
            step={1}
            value={shownW}
            onChange={setUserW}
            show={slab === 1 ? `${shownW + 1} of 10` : `${dispW0 + 1}–${dispW1 + 1}`}
          />
        )}
        {slab < N && <Button onClick={() => setUserW(animate ? shownW : null)}>{animate ? 'Pause' : 'Play'}</Button>}
      </Controls>
    </div>
  )
}
