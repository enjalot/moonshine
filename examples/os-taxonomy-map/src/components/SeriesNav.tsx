import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { SeriesPlace } from '../lib/series'

// One quiet line above an article's title when it belongs to a series: the
// series (a link back to its index), which part this is (a menu of every
// part), and arrows to the parts either side. The footer repeats prev/next
// for the reader who finished; this is for the one who just arrived.
export default function SeriesNav({ place }: { place: SeriesPlace }) {
  const { title, parts, index, prev, next } = place
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLSpanElement>(null)
  const { pathname } = useLocation()

  // Following a link in the menu closes it.
  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (parts.length === 0) return null
  const step = (to: typeof prev, label: string, arrow: string) =>
    to ? (
      <Link to={`/${to.slug}`} className="mn-series-step" title={`${label}: ${to.title}`} aria-label={`${label}: ${to.title}`}>
        <span aria-hidden>{arrow}</span>
      </Link>
    ) : (
      <span className="mn-series-step" aria-hidden data-off>
        {arrow}
      </span>
    )

  return (
    <nav className="mn-series-nav" aria-label="Series">
      <Link to="/" className="mn-series-home">
        {title}
      </Link>
      <span className="mn-series-menu" ref={menu}>
        <button type="button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}>
          {index >= 0 ? `Part ${index + 1} of ${parts.length}` : `${parts.length} parts`}
          <span aria-hidden className="mn-series-caret">
            ▾
          </span>
        </button>
        {open && (
          <ol className="mn-series-list">
            {parts.map((p, i) => (
              <li key={p.slug}>
                <Link to={`/${p.slug}`} aria-current={i === index ? 'page' : undefined}>
                  <span className="mn-series-num">{String(i + 1).padStart(2, '0')}</span>
                  {p.title}
                </Link>
              </li>
            ))}
          </ol>
        )}
      </span>
      <span className="mn-series-steps">
        {step(prev, 'Previous', '←')}
        {step(next, 'Next', '→')}
      </span>
    </nav>
  )
}
