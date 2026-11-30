import { rotYP, type Placement } from './lib/lattice.ts'

const F = 1.43 // about a 70° field of view

// The flight: in through the front, weaving, and out toward the back.
export function flightPose(u: number): { pos: [number, number, number]; yaw: number } {
  return {
    pos: [2.5 * Math.sin(2 * Math.PI * u), 1.5 * Math.sin(4 * Math.PI * u), 12 - 17 * u],
    yaw: 0.3 * Math.sin(4 * Math.PI * u),
  }
}

export function flightPlacement(u: number, look: [number, number], s: number, cx: number, cy: number): Placement {
  const { pos, yaw } = flightPose(u)
  // the view rotation is the inverse of the camera's heading
  const R = rotYP(-(yaw + look[0]), -look[1])
  const T: [number, number, number] = [
    -(R[0] * pos[0] + R[1] * pos[1] + R[2] * pos[2]),
    -(R[3] * pos[0] + R[4] * pos[1] + R[5] * pos[2]),
    -(R[6] * pos[0] + R[7] * pos[1] + R[8] * pos[2]),
  ]
  return { R, T, cam: { ortho: false, D: 0, F }, s, cx, cy, near: 0.25 }
}
