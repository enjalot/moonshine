import { Stage, css, layerTones, mix, type Frame } from './lib/stage'

// The cube's layers laid flat, side by side: the layout that hides nothing
// and costs one grid of screen per layer. Used as a scoreboard: a cell
// lights when `level[id]` is 1 (faintly) or 2 (fully).
export default function Slices(props: { n: number; level: Uint8Array; version: string | number; label: string }) {
  const { n, level } = props
  const cols = Math.ceil(n / 2)
  const draw = (f: Frame) => {
    const { ctx, w, theme } = f
    const gap = 10
    const top = 18
    const size = (w - gap * (cols - 1)) / cols
    const cell = size / n
    const tones = layerTones(theme, n)
    const off = css(theme.unseen)
    const cellW = Math.max(1, cell - 1)
    ctx.font = '13px "Source Sans 3", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    // Pass 1: labels and unseen cells (one fillStyle for all 10 layers).
    ctx.fillStyle = css(theme.text2)
    for (let t = 0; t < n; t++) {
      const x0 = (t % cols) * (size + gap)
      const y0 = Math.floor(t / cols) * (size + gap + top) + top
      ctx.fillText(String(t + 1), x0 + size / 2, y0 - 5)
    }
    ctx.fillStyle = off
    for (let t = 0; t < n; t++) {
      const k = n - 1 - t
      const x0 = (t % cols) * (size + gap)
      const y0 = Math.floor(t / cols) * (size + gap + top) + top
      const base = n * n * k
      for (let j = 0; j < n; j++) {
        const row = base + n * j
        const py = y0 + (n - 1 - j) * cell + 0.5
        for (let i = 0; i < n; i++) {
          if (level[row + i] === 0) ctx.fillRect(x0 + i * cell + 0.5, py, cellW, cellW)
        }
      }
    }
    // Pass 2: faint and full cells, grouped by colour per layer.
    for (let t = 0; t < n; t++) {
      const k = n - 1 - t
      const x0 = (t % cols) * (size + gap)
      const y0 = Math.floor(t / cols) * (size + gap + top) + top
      const base = n * n * k
      let hasFaint = false
      let hasFull = false
      for (let m = 0; m < n * n; m++) {
        const lv = level[base + m]
        if (lv === 1) hasFaint = true
        else if (lv >= 2) hasFull = true
      }
      if (hasFaint) {
        ctx.fillStyle = css(mix(theme.unseen, tones[t], 0.42))
        for (let j = 0; j < n; j++) {
          const row = base + n * j
          const py = y0 + (n - 1 - j) * cell + 0.5
          for (let i = 0; i < n; i++) if (level[row + i] === 1) ctx.fillRect(x0 + i * cell + 0.5, py, cellW, cellW)
        }
      }
      if (hasFull) {
        ctx.fillStyle = css(tones[t])
        for (let j = 0; j < n; j++) {
          const row = base + n * j
          const py = y0 + (n - 1 - j) * cell + 0.5
          for (let i = 0; i < n; i++) if (level[row + i] >= 2) ctx.fillRect(x0 + i * cell + 0.5, py, cellW, cellW)
        }
      }
    }
  }
  return (
    <div>
      {/* version is read so that a change in the tally repaints */}
      <Stage
        key={cols}
        height={(w) => {
          const size = (w - 10 * (cols - 1)) / cols
          return Math.ceil(n / cols) * (size + 28) - 10
        }}
        draw={draw}
        label={`${props.label} (${props.version})`}
      />
    </div>
  )
}
