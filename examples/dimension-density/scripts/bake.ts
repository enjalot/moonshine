// Bakes the numbers behind the scaling chart, and prints the figures the
// prose quotes. Run with: node scripts/bake.ts   (Node 24 strips the types)
import { writeFileSync, mkdirSync } from 'node:fs'
import {
  GLANCE_PITCH,
  GLANCE_YAW,
  IdBuffer,
  MIN_PX,
  Meter,
  REF_SIDE,
  Scene,
  TUMBLE_STEPS,
  TessMeter,
  ballMask,
  countAtLeast,
  countPixels,
  cubelets,
  outlineArea,
  rasterScene,
  tumblePose,
} from '../src/figures/lib/lattice.ts'

const THRESHOLDS = [16, 100, 576]
const FILLS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.33, 0.25, 0.2, 0.15, 0.1]
const SIDES = [4, 6, 8, 10, 12, 16, 20, 24, 32]

type Best = { count: number; fill: number }
const rows = []
for (const n of SIDES) {
  const t0 = performance.now()
  const cells = n * n * n
  const meter = new Meter([n, n, n])
  const pitch = REF_SIDE / n
  const glance: Best[] = THRESHOLDS.map(() => ({ count: 0, fill: 1 }))
  const tumble: Best[] = THRESHOLDS.map(() => ({ count: 0, fill: 1 }))
  for (const fill of FILLS) {
    // a mark whose own face is under the smallest threshold can never count
    if ((fill * pitch) ** 2 * 1.8 < THRESHOLDS[0]) continue
    const g = meter.measure(fill, GLANCE_YAW, GLANCE_PITCH)
    THRESHOLDS.forEach((thr, i) => {
      const c = countAtLeast(g, thr)
      if (c > glance[i].count) glance[i] = { count: c, fill }
    })
    const best = new Int32Array(cells)
    for (let s = 0; s <= TUMBLE_STEPS; s++) {
      const [yaw, tilt] = tumblePose(s / TUMBLE_STEPS)
      const c = meter.measure(fill, yaw, tilt)
      for (let j = 0; j < cells; j++) if (c[j] > best[j]) best[j] = c[j]
    }
    THRESHOLDS.forEach((thr, i) => {
      const c = countAtLeast(best, thr)
      if (c > tumble[i].count) tumble[i] = { count: c, fill }
    })
  }
  rows.push({
    n,
    cells,
    grid: n * n,
    // a flat n × n grid in the same square, marks touching: all or nothing
    flat: THRESHOLDS.map((thr) => (pitch * pitch >= thr ? n * n : 0)),
    glance,
    tumble,
  })
  console.error(`n=${n} ${(performance.now() - t0).toFixed(0)}ms`, JSON.stringify(rows[rows.length - 1]))
}
mkdirSync('src/figures/data', { recursive: true })
writeFileSync(
  'src/figures/data/scaling.json',
  JSON.stringify(
    {
      note: 'Written by scripts/bake.ts. Cube side fixed at refSide px; counts are cells with at least `thresholds[i]` px showing.',
      refSide: REF_SIDE,
      thresholds: THRESHOLDS,
      // px inside the cube's outline at the three-quarter view, divided by the px a cell needs
      outline: Math.round(outlineArea(REF_SIDE, GLANCE_YAW, GLANCE_PITCH)),
      budget: THRESHOLDS.map((thr) => Math.floor(outlineArea(REF_SIDE, GLANCE_YAW, GLANCE_PITCH) / thr)),
      tumbleSteps: TUMBLE_STEPS,
      rows,
    },
    null,
    1,
  ),
)

// ---- numbers quoted in the prose -------------------------------------------
const m = new Meter([10, 10, 10])
console.log('outline ratio at the glance view', (outlineArea(REF_SIDE, GLANCE_YAW, GLANCE_PITCH) / REF_SIDE ** 2).toFixed(3))
for (const fill of [1, 0.86, 0.8, 0.6, 0.5, 0.33, 0.25]) {
  const g = m.measure(fill, GLANCE_YAW, GLANCE_PITCH)
  const g16 = countAtLeast(g, 16)
  const g100 = countAtLeast(g, 100)
  const best = new Int32Array(1000)
  const at: number[] = []
  for (let s = 0; s <= TUMBLE_STEPS; s++) {
    const [yaw, tilt] = tumblePose(s / TUMBLE_STEPS)
    const c = m.measure(fill, yaw, tilt)
    for (let j = 0; j < 1000; j++) if (c[j] > best[j]) best[j] = c[j]
    if (s % (TUMBLE_STEPS / 8) === 0) at.push(countAtLeast(best, MIN_PX))
  }
  console.log(`fill ${fill}: glance ${g16} (>=100px ${g100}); tumble by eighths ${at.join(' ')}`)
}

// the flight
{
  const { flightPlacement } = await import('../src/figures/flight.ts')
  const sc = new Scene(1000)
  const buf = new IdBuffer(REF_SIDE, REF_SIDE)
  const counts = new Int32Array(1000)
  const level = new Uint8Array(1000)
  let peak = 0
  for (let s = 0; s <= 400; s++) {
    sc.reset()
    cubelets(sc, [10, 10, 10], 0.32, flightPlacement(s / 400, [0, 0], REF_SIDE / 2, REF_SIDE / 2, REF_SIDE / 2))
    buf.clear()
    rasterScene(sc, buf)
    countPixels(buf, counts)
    let now = 0
    for (let i = 0; i < 1000; i++) {
      const lv = counts[i] >= 576 ? 2 : counts[i] >= 16 ? 1 : 0
      if (lv === 2) now++
      if (lv > level[i]) level[i] = lv
    }
    if (now > peak) peak = now
    if (s === 0) console.log('flight start: dots', countAtLeast(counts, 16), 'labelled', now)
  }
  console.log('flight: labelled', level.filter((v) => v === 2).length, 'dots or better', level.filter((v) => v >= 1).length, 'peak labelled at once', peak)
}

// four dimensions
for (const n of [4, 6, 10]) {
  const tm = new TessMeter(n)
  const ball = ballMask(n)
  const inBall = ball.reduce((a, b) => a + b, 0)
  const out: string[] = []
  for (const deg of [0, 15, 30, 45, 60, 90]) {
    const c = tm.measure(0.6, (deg * Math.PI) / 180, 0, GLANCE_YAW, GLANCE_PITCH)
    let vis = 0
    let visBall = 0
    for (let i = 0; i < c.length; i++)
      if (c[i] >= MIN_PX) {
        vis++
        if (ball[i]) visBall++
      }
    out.push(`${deg}°: ${vis} (ball ${visBall})`)
  }
  console.log(`tesseract n=${n} cells ${n ** 4} ball ${inBall}: ${out.join(', ')}`)
}
{
  const ball = ballMask(10)
  const per = Array.from({ length: 10 }, (_, l) => ball.subarray(l * 1000, (l + 1) * 1000).reduce((a, b) => a + b, 0))
  console.log('ball cells per w slice', per.join(' '))
}
