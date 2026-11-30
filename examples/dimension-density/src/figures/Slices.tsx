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
    ctx.font = '13px "Source Sans 3", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    for (let t = 0; t < n; t++) {
      const k = n - 1 - t // layer t = 0 is the one that faces us at the start
      const x0 = (t % cols) * (size + gap)
      const y0 = Math.floor(t / cols) * (size + gap + top) + top
      ctx.fillStyle = css(theme.text2)
      ctx.fillText(String(t + 1), x0 + size / 2, y0 - 5)
      const full = css(tones[t])
      const faint = css(mix(theme.unseen, tones[t], 0.42))
      const off = css(theme.unseen)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const lv = level[i + n * (j + n * k)]
          ctx.fillStyle = lv >= 2 ? full : lv === 1 ? faint : off
          ctx.fillRect(x0 + i * cell + 0.5, y0 + (n - 1 - j) * cell + 0.5, cell - 1, cell - 1)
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
