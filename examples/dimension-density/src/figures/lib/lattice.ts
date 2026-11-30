// Lattices of cells, projected to the screen, and a small rasteriser that
// answers "which cells can be seen, and with how many pixels each?".
//
// Nothing here touches the DOM, so the same code draws the figures in the
// browser and bakes the numbers in scripts/bake.ts.
//
// Conventions: x right, y up, z toward the viewer. A lattice has pitch 1
// and is centred on the origin. Depth values are always "larger = nearer".

export type Mat3 = number[] // 9, row-major

// R = Rx(pitch) · Ry(yaw). Positive pitch tips the top face toward the viewer.
export function rotYP(yaw: number, pitch: number): Mat3 {
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  return [cy, 0, sy, sp * sy, cp, -sp * cy, -cp * sy, sp, cp * cy]
}

// ortho: drop z. Otherwise a pinhole at (0, 0, D) looking down -z with
// focal length F, so a point at distance D - z is scaled by F / (D - z).
export type Cam = { ortho: boolean; D: number; F: number }
export const ORTHO: Cam = { ortho: true, D: 0, F: 0 }

export type Placement = {
  R: Mat3
  T?: [number, number, number] // added after rotation
  cam: Cam
  s: number // px per unit (at scale 1)
  cx: number
  cy: number
  near?: number
}

// View-space light for face shading.
const LX = -0.39
const LY = 0.72
const LZ = 0.57

export class Scene {
  qn = 0
  cn = 0
  // quads: 4 vertices each (screen x, y and depth)
  x: Float32Array
  y: Float32Array
  d: Float32Array
  qShade: Float32Array
  // cells: a run of quads that belong to one id
  cId: Int32Array
  cKey: Float32Array
  cQ0: Int32Array
  cQn: Uint8Array
  cX: Float32Array
  cY: Float32Array
  cS: Float32Array // px per unit at the cell's centre
  order: Uint32Array
  cellCap: number
  quadCap: number

  constructor(cellCap: number, quadCap = cellCap * 3) {
    this.cellCap = cellCap
    this.quadCap = quadCap
    this.x = new Float32Array(quadCap * 4)
    this.y = new Float32Array(quadCap * 4)
    this.d = new Float32Array(quadCap * 4)
    this.qShade = new Float32Array(quadCap)
    this.cId = new Int32Array(cellCap)
    this.cKey = new Float32Array(cellCap)
    this.cQ0 = new Int32Array(cellCap)
    this.cQn = new Uint8Array(cellCap)
    this.cX = new Float32Array(cellCap)
    this.cY = new Float32Array(cellCap)
    this.cS = new Float32Array(cellCap)
    this.order = new Uint32Array(cellCap)
  }

  reset() {
    this.qn = 0
    this.cn = 0
  }

  // Far cells first, for painting.
  sort(): Uint32Array {
    const o = this.order.subarray(0, this.cn)
    for (let i = 0; i < this.cn; i++) o[i] = i
    const key = this.cKey
    o.sort((a, b) => key[a] - key[b])
    return o
  }
}

export function cellCount(dims: readonly [number, number, number]) {
  return dims[0] * dims[1] * dims[2]
}

// One small cube per lattice cell, side `fill` (or fills[id]) of the pitch.
// Only faces turned toward the viewer are emitted.
export function cubelets(
  sc: Scene,
  dims: readonly [number, number, number],
  fill: number,
  pl: Placement,
  mask?: Uint8Array | null,
  fills?: Float32Array | null,
) {
  const [nx, ny, nz] = dims
  const R = pl.R
  const T = pl.T
  const tx = T ? T[0] : 0
  const ty = T ? T[1] : 0
  const tz = T ? T[2] : 0
  const { ortho, D, F } = pl.cam
  const near = pl.near ?? 0.15
  const { s, cx, cy } = pl
  const ox = (nx - 1) / 2
  const oy = (ny - 1) / 2
  const oz = (nz - 1) / 2
  const X = sc.x
  const Y = sc.y
  const Dp = sc.d
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const id = i + nx * (j + ny * k)
        if (mask && !mask[id]) continue
        const h = (fills ? fills[id] : fill) / 2
        if (h <= 0) continue
        const px = i - ox
        const py = j - oy
        const pz = k - oz
        const vx = R[0] * px + R[1] * py + R[2] * pz + tx
        const vy = R[3] * px + R[4] * py + R[5] * pz + ty
        const vz = R[6] * px + R[7] * py + R[8] * pz + tz
        if (!ortho && D - vz < near + h * 1.75) continue
        const slot = sc.cn
        const q0 = sc.qn
        let qn = 0
        for (let a = 0; a < 3; a++) {
          const nxv = R[a]
          const nyv = R[3 + a]
          const nzv = R[6 + a]
          let sgn = 0
          if (ortho) {
            if (nzv > 1e-9) sgn = 1
            else if (nzv < -1e-9) sgn = -1
          } else {
            const g = -nxv * vx - nyv * vy + nzv * (D - vz)
            if (g > h) sgn = 1
            else if (g < -h) sgn = -1
          }
          if (sgn === 0) continue
          const b = (a + 1) % 3
          const c = (a + 2) % 3
          const fx = vx + sgn * h * nxv
          const fy = vy + sgn * h * nyv
          const fz = vz + sgn * h * nzv
          const bx = h * R[b]
          const by = h * R[3 + b]
          const bz = h * R[6 + b]
          const cxv = h * R[c]
          const cyv = h * R[3 + c]
          const czv = h * R[6 + c]
          const q = sc.qn++
          const v = q * 4
          for (let m = 0; m < 4; m++) {
            const sb = m === 0 || m === 3 ? 1 : -1
            const scn = m < 2 ? 1 : -1
            const wx = fx + sb * bx + scn * cxv
            const wy = fy + sb * by + scn * cyv
            const wz = fz + sb * bz + scn * czv
            if (ortho) {
              X[v + m] = cx + s * wx
              Y[v + m] = cy - s * wy
              Dp[v + m] = wz
            } else {
              const w = 1 / (D - wz)
              X[v + m] = cx + s * wx * F * w
              Y[v + m] = cy - s * wy * F * w
              Dp[v + m] = w
            }
          }
          const lit = sgn * (nxv * LX + nyv * LY + nzv * LZ)
          sc.qShade[q] = 0.6 + 0.4 * (lit > 0 ? lit : 0)
          qn++
        }
        if (qn === 0) continue
        sc.cn++
        sc.cId[slot] = id
        sc.cQ0[slot] = q0
        sc.cQn[slot] = qn
        if (ortho) {
          sc.cKey[slot] = vz
          sc.cX[slot] = cx + s * vx
          sc.cY[slot] = cy - s * vy
          sc.cS[slot] = s
        } else {
          const w = 1 / (D - vz)
          sc.cKey[slot] = -(vx * vx + vy * vy + (D - vz) * (D - vz))
          sc.cX[slot] = cx + s * vx * F * w
          sc.cY[slot] = cy - s * vy * F * w
          sc.cS[slot] = s * F * w
        }
      }
    }
  }
}

// A single flat quad as its own cell. `p` holds 4 vertices (x, y, z) in
// lattice space; both sides are drawn. Returns false when it is clipped.
export function tile(sc: Scene, id: number, p: number[], pl: Placement, shade: number): boolean {
  const R = pl.R
  const T = pl.T
  const { ortho, D, F } = pl.cam
  const near = pl.near ?? 0.15
  const q = sc.qn
  const v = q * 4
  let mx = 0
  let my = 0
  let mz = 0
  for (let m = 0; m < 4; m++) {
    const px = p[m * 3]
    const py = p[m * 3 + 1]
    const pz = p[m * 3 + 2]
    const wx = R[0] * px + R[1] * py + R[2] * pz + (T ? T[0] : 0)
    const wy = R[3] * px + R[4] * py + R[5] * pz + (T ? T[1] : 0)
    const wz = R[6] * px + R[7] * py + R[8] * pz + (T ? T[2] : 0)
    mx += wx / 4
    my += wy / 4
    mz += wz / 4
    if (ortho) {
      sc.x[v + m] = pl.cx + pl.s * wx
      sc.y[v + m] = pl.cy - pl.s * wy
      sc.d[v + m] = wz
    } else {
      if (D - wz < near) return false
      const w = 1 / (D - wz)
      sc.x[v + m] = pl.cx + pl.s * wx * F * w
      sc.y[v + m] = pl.cy - pl.s * wy * F * w
      sc.d[v + m] = w
    }
  }
  const slot = sc.cn++
  sc.qn++
  sc.qShade[q] = shade
  sc.cId[slot] = id
  sc.cQ0[slot] = q
  sc.cQn[slot] = 1
  if (ortho) {
    sc.cKey[slot] = mz
    sc.cX[slot] = pl.cx + pl.s * mx
    sc.cY[slot] = pl.cy - pl.s * my
    sc.cS[slot] = pl.s
  } else {
    const w = 1 / (D - mz)
    sc.cKey[slot] = -(mx * mx + my * my + (D - mz) * (D - mz))
    sc.cX[slot] = pl.cx + pl.s * mx * F * w
    sc.cY[slot] = pl.cy - pl.s * my * F * w
    sc.cS[slot] = pl.s * F * w
  }
  return true
}

// ---- measuring what shows -------------------------------------------------

export class IdBuffer {
  id: Int32Array
  z: Float32Array
  w: number
  h: number
  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.id = new Int32Array(w * h)
    this.z = new Float32Array(w * h)
  }
  clear() {
    this.id.fill(-1)
    this.z.fill(-Infinity)
  }
}

function tri(
  buf: IdBuffer,
  x0: number,
  y0: number,
  d0: number,
  x1: number,
  y1: number,
  d1: number,
  x2: number,
  y2: number,
  d2: number,
  id: number,
) {
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
  if (area === 0) return
  const inv = 1 / area
  const W = buf.w
  const H = buf.h
  let minx = Math.ceil(Math.min(x0, x1, x2) - 0.5)
  let maxx = Math.floor(Math.max(x0, x1, x2) - 0.5)
  let miny = Math.ceil(Math.min(y0, y1, y2) - 0.5)
  let maxy = Math.floor(Math.max(y0, y1, y2) - 0.5)
  if (minx < 0) minx = 0
  if (miny < 0) miny = 0
  if (maxx > W - 1) maxx = W - 1
  if (maxy > H - 1) maxy = H - 1
  const ids = buf.id
  const zs = buf.z
  for (let yy = miny; yy <= maxy; yy++) {
    const py = yy + 0.5
    const row = yy * W
    for (let xx = minx; xx <= maxx; xx++) {
      const px = xx + 0.5
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * inv
      if (w0 < 0) continue
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * inv
      if (w1 < 0) continue
      const w2 = 1 - w0 - w1
      if (w2 < 0) continue
      const dd = w0 * d0 + w1 * d1 + w2 * d2
      const at = row + xx
      if (dd > zs[at]) {
        zs[at] = dd
        ids[at] = id
      }
    }
  }
}

// One sample per pixel, nearest cell wins.
export function rasterScene(sc: Scene, buf: IdBuffer) {
  const { x, y, d } = sc
  for (let c = 0; c < sc.cn; c++) {
    const id = sc.cId[c]
    const q0 = sc.cQ0[c]
    const q1 = q0 + sc.cQn[c]
    for (let q = q0; q < q1; q++) {
      const v = q * 4
      tri(buf, x[v], y[v], d[v], x[v + 1], y[v + 1], d[v + 1], x[v + 2], y[v + 2], d[v + 2], id)
      tri(buf, x[v], y[v], d[v], x[v + 2], y[v + 2], d[v + 2], x[v + 3], y[v + 3], d[v + 3], id)
    }
  }
}

export function rasterDisc(buf: IdBuffer, cx: number, cy: number, r: number, depth: number, id: number) {
  const W = buf.w
  const H = buf.h
  let minx = Math.ceil(cx - r - 0.5)
  let maxx = Math.floor(cx + r - 0.5)
  let miny = Math.ceil(cy - r - 0.5)
  let maxy = Math.floor(cy + r - 0.5)
  if (minx < 0) minx = 0
  if (miny < 0) miny = 0
  if (maxx > W - 1) maxx = W - 1
  if (maxy > H - 1) maxy = H - 1
  const r2 = r * r
  for (let yy = miny; yy <= maxy; yy++) {
    const dy = yy + 0.5 - cy
    const row = yy * W
    for (let xx = minx; xx <= maxx; xx++) {
      const dx = xx + 0.5 - cx
      if (dx * dx + dy * dy > r2) continue
      const at = row + xx
      if (depth > buf.z[at]) {
        buf.z[at] = depth
        buf.id[at] = id
      }
    }
  }
}

// Pixels showing per id. Returns the number of covered pixels.
export function countPixels(buf: IdBuffer, counts: Int32Array): number {
  counts.fill(0)
  const ids = buf.id
  let covered = 0
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]
    if (id >= 0) {
      counts[id]++
      covered++
    }
  }
  return covered
}

export function countAtLeast(counts: Int32Array, minPx: number): number {
  let n = 0
  for (let i = 0; i < counts.length; i++) if (counts[i] >= minPx) n++
  return n
}

// ---- the reference rendering ------------------------------------------------
//
// Every count the article quotes is taken at one fixed scale, whatever size
// the figure is drawn on the reader's screen: REF_PITCH px per cell for a
// 10-per-side lattice, so the lattice is REF_SIDE px across.

export const REF_SIDE = 320
export const REF_PITCH = 32
// A cell "shows" when at least this many of its pixels are unoccluded.
export const MIN_PX = 16

export class Meter {
  sc: Scene
  buf: IdBuffer
  counts: Int32Array
  covered = 0
  size: number
  dims: readonly [number, number, number]
  constructor(dims: readonly [number, number, number]) {
    this.dims = dims
    const n = cellCount(dims)
    this.sc = new Scene(n)
    this.counts = new Int32Array(n)
    // room for any rotation of the lattice: its diagonal
    this.size = Math.ceil(REF_SIDE * Math.sqrt(3)) + 4
    this.buf = new IdBuffer(this.size, this.size)
  }
  // Orthographic view of the whole lattice at the reference scale.
  measure(fill: number, yaw: number, pitch: number, mask?: Uint8Array | null, fills?: Float32Array | null) {
    const side = Math.max(this.dims[0], this.dims[1], this.dims[2])
    const sc = this.sc
    sc.reset()
    cubelets(
      sc,
      this.dims,
      fill,
      { R: rotYP(yaw, pitch), cam: ORTHO, s: REF_SIDE / side, cx: this.size / 2, cy: this.size / 2 },
      mask,
      fills,
    )
    this.buf.clear()
    rasterScene(sc, this.buf)
    this.covered = countPixels(this.buf, this.counts)
    return this.counts
  }
}

// Area of the outline of a box of `side` px seen orthographically:
// the sum of its three face areas, each foreshortened by |normal · view|.
export function outlineArea(side: number, yaw: number, pitch: number): number {
  const R = rotYP(yaw, pitch)
  return side * side * (Math.abs(R[6]) + Math.abs(R[7]) + Math.abs(R[8]))
}

// The tumble used wherever the article turns a cube all the way round:
// one turn about the vertical axis while the tilt rocks once up and down,
// so all six faces come past.
export const TUMBLE_TILT = (32 * Math.PI) / 180
export const TUMBLE_STEPS = 120 // measurements per turn (3° apart)
export function tumblePose(u: number): [number, number] {
  const yaw = u * 2 * Math.PI
  return [yaw, TUMBLE_TILT * Math.sin(yaw)]
}

// The three-quarter view used for "at a glance".
export const GLANCE_YAW = (-34 * Math.PI) / 180
export const GLANCE_PITCH = (26 * Math.PI) / 180

// ---- four dimensions ---------------------------------------------------------

// A ball in the 10-per-side tesseract, used as the thing to find. Centre
// and radius are in cell units and scale with n.
export function ballMask(n: number): Uint8Array {
  const c = [0.6, 0.4, 0.5, 0.4].map((f) => f * (n - 1))
  const r = 0.31 * (n - 1)
  const out = new Uint8Array(n * n * n * n)
  let at = 0
  for (let w = 0; w < n; w++)
    for (let k = 0; k < n; k++)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const d2 = (i - c[0]) ** 2 + (j - c[1]) ** 2 + (k - c[2]) ** 2 + (w - c[3]) ** 2
          out[at++] = d2 <= r * r ? 1 : 0
        }
  return out
}

// n⁴ cells as points. Rotate in the x–w plane by alpha and the z–w plane by
// beta, drop w (orthographic), then view the resulting 3D cloud through R.
// Marks are drawn as discs; the nearer point in z wins a pixel, and w
// breaks ties, as it would for an eye looking along w.
export class Tess {
  n: number
  count: number
  x: Float32Array
  y: Float32Array
  d: Float32Array
  order: Uint32Array
  constructor(n: number) {
    this.n = n
    this.count = n * n * n * n
    this.x = new Float32Array(this.count)
    this.y = new Float32Array(this.count)
    this.d = new Float32Array(this.count)
    this.order = new Uint32Array(this.count)
  }
  project(alpha: number, beta: number, R: Mat3, s: number, cx: number, cy: number) {
    const n = this.n
    const o = (n - 1) / 2
    const ca = Math.cos(alpha)
    const sa = Math.sin(alpha)
    const cb = Math.cos(beta)
    const sb = Math.sin(beta)
    let at = 0
    for (let l = 0; l < n; l++)
      for (let k = 0; k < n; k++)
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const [x3, y3, z3, w3] = turn4(i - o, j - o, k - o, l - o, ca, sa, cb, sb)
            this.x[at] = cx + s * (R[0] * x3 + R[1] * y3 + R[2] * z3)
            this.y[at] = cy - s * (R[3] * x3 + R[4] * y3 + R[5] * z3)
            this.d[at] = R[6] * x3 + R[7] * y3 + R[8] * z3 + 1e-3 * w3
            at++
          }
  }
  sort(): Uint32Array {
    const o = this.order
    for (let i = 0; i < this.count; i++) o[i] = i
    const d = this.d
    o.sort((a, b) => d[a] - d[b])
    return o
  }
}

export function turn4(
  x: number,
  y: number,
  z: number,
  w: number,
  ca: number,
  sa: number,
  cb: number,
  sb: number,
): [number, number, number, number] {
  const x1 = x * ca + w * sa
  const w1 = -x * sa + w * ca
  const z1 = z * cb + w1 * sb
  const w2 = -z * sb + w1 * cb
  return [x1, y, z1, w2]
}

export class TessMeter {
  tess: Tess
  buf: IdBuffer
  counts: Int32Array
  size: number
  constructor(n: number) {
    this.tess = new Tess(n)
    this.counts = new Int32Array(this.tess.count)
    this.size = REF_SIDE * 2 + 8 // the tesseract's diagonal is twice its side
    this.buf = new IdBuffer(this.size, this.size)
  }
  measure(fill: number, alpha: number, beta: number, yaw: number, pitch: number) {
    const t = this.tess
    const pitchPx = REF_SIDE / t.n
    t.project(alpha, beta, rotYP(yaw, pitch), pitchPx, this.size / 2, this.size / 2)
    this.buf.clear()
    const r = (fill * pitchPx) / 2
    for (let i = 0; i < t.count; i++) rasterDisc(this.buf, t.x[i], t.y[i], r, t.d[i], i)
    countPixels(this.buf, this.counts)
    return this.counts
  }
}
