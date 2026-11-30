import { Scene, rotYP, tile, type Placement } from './lib/lattice.ts'

// Five 10 × 10 walls of tiles: laid flat as a cross (fold 0) or folded into
// a room seen through its open side (fold 1). Shared by the figure and by
// scripts/quote.ts.

const N = 10
const HALF = N / 2
const GAP = 0.05
// Focal length 2 with the frame's half-width as the unit: standing 10 back
// from a 10-wide opening, the opening exactly fills the frame.
const F = 2
const IDENTITY = rotYP(0, 0)
// one light level per wall: back, right, left, top, bottom
const WALL_SHADE = [0.94, 0.84, 0.72, 0.66, 1]

// Distance from the opening at which everything just fits the frame.
function fitDistance(theta: number) {
  return Math.max(0, N * Math.sin(theta) + 2 * N * Math.cos(theta))
}

export function buildRoom(sc: Scene, fold: number, step: number, pl: Omit<Placement, 'R' | 'cam'>) {
  const theta = (fold * Math.PI) / 2
  const c = Math.cos(theta)
  const s = Math.sin(theta)
  const fit = fitDistance(theta)
  const D = fit * (1 - step)
  const place: Placement = { ...pl, R: IDENTITY, cam: { ortho: false, D, F }, near: 0.3 }
  sc.reset()
  const p = new Array<number>(12)
  for (let wall = 0; wall < 5; wall++)
    for (let a = 0; a < N; a++)
      for (let b = 0; b < N; b++) {
        // a runs along the hinge, b away from it (or along y on the back wall)
        const a0 = a - HALF + GAP
        const a1 = a + 1 - HALF - GAP
        const b0 = b + GAP
        const b1 = b + 1 - GAP
        const corners: [number, number][] = [
          [a0, b0],
          [a1, b0],
          [a1, b1],
          [a0, b1],
        ]
        for (let m = 0; m < 4; m++) {
          const [u, v] = corners[m]
          let x: number
          let y: number
          let z: number
          if (wall === 0) {
            x = u
            y = v - HALF
            z = -N
          } else {
            const out = HALF + v * c
            z = -N + v * s
            if (wall === 1) [x, y] = [out, u]
            else if (wall === 2) [x, y] = [-out, u]
            else if (wall === 3) [x, y] = [u, out]
            else [x, y] = [u, -out]
          }
          p[m * 3] = x
          p[m * 3 + 1] = y
          p[m * 3 + 2] = z
        }
        tile(sc, wall * 100 + a * N + b, p, place, WALL_SHADE[wall])
      }
}

