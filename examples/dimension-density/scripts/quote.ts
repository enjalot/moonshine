// Prints extra numbers quoted in the prose. node scripts/quote.ts
import { GLANCE_PITCH, GLANCE_YAW, IdBuffer, MIN_PX, Meter, REF_SIDE, Scene, TessMeter, ballMask, countAtLeast, countPixels, rasterScene } from '../src/figures/lib/lattice.ts'
import { buildRoom } from '../src/figures/room.ts'
const m = new Meter([10, 10, 10])
console.log('hero marks (0.86) at the turned view:', countAtLeast(m.measure(0.86, GLANCE_YAW, GLANCE_PITCH), MIN_PX))
for (const fill of [1, 0.5, 0.4, 0.25]) {
  const c = m.measure(fill, GLANCE_YAW, GLANCE_PITCH)
  let n = 0, px = 0
  for (let i = 0; i < c.length; i++) if (c[i] >= MIN_PX) { n++; px += c[i] }
  console.log(`marks ${fill * 32}px at the turned view: ${n} show, ${(px / n).toFixed(0)} px each on average`)
}
{
  const sc = new Scene(500, 500)
  const buf = new IdBuffer(REF_SIDE, REF_SIDE)
  const counts = new Int32Array(500)
  for (const [fold, step] of [[0, 0], [1, 0], [1, 0.5], [1, 1]]) {
    buildRoom(sc, fold, step, { s: REF_SIDE / 2, cx: REF_SIDE / 2, cy: REF_SIDE / 2 })
    buf.clear(); rasterScene(sc, buf); countPixels(buf, counts)
    const shown = [...counts].filter((c) => c >= MIN_PX)
    const back = [...counts.subarray(0, 100)]
    console.log(`room fold ${fold} step ${step}: ${shown.length} tiles, min ${Math.min(...shown)} max ${Math.max(...shown)}, back wall ${Math.min(...back)}-${Math.max(...back)}`)
  }
}
const tm = new TessMeter(10)
const ball = ballMask(10)
for (const fill of [0.6, 0.3, 0.2]) {
  const out: string[] = []
  const best = new Int32Array(10000)
  for (let deg = 0; deg <= 90; deg += 3) {
    const c = tm.measure(fill, (deg * Math.PI) / 180, 0, GLANCE_YAW, GLANCE_PITCH)
    let vis = 0
    let vb = 0
    for (let i = 0; i < c.length; i++) {
      if (c[i] > best[i]) best[i] = c[i]
      if (c[i] >= MIN_PX) {
        vis++
        if (ball[i]) vb++
      }
    }
    if (deg % 15 === 0 || deg === 21) out.push(`${deg}°:${vis}/${vb}`)
  }
  let vb = 0
  for (let i = 0; i < best.length; i++) if (best[i] >= MIN_PX && ball[i]) vb++
  console.log(`tesseract 10, marks ${(fill * 32).toFixed(1)}px: visible/ball ${out.join(' ')}; over the quarter turn ${countAtLeast(best, MIN_PX)} (ball ${vb})`)
}
