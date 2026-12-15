import { useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'

// Hovering or focusing a superscript shows what it points at, in place: a
// footnote (`[^key]` in the markdown) or a reference (`:cite[key]`). The
// reader keeps their place; the popover stays while the pointer is on it,
// so links inside can be followed, and "View in …" jumps to the entry.
//
// One listener on the article, and the popover's content is the entry
// itself as already rendered at the end of the page, so the two always say
// the same thing.

type Pop = { id: string; kind: 'note' | 'reference'; num: string; html: string; x: number; y: number; above: boolean }

const LINKS = 'a[data-footnote-ref], a[data-cite]'

export default function NotePopover({ containerRef }: { containerRef: RefObject<HTMLElement | null> }) {
  const [pop, setPop] = useState<Pop | null>(null)
  const hideTimer = useRef<number | null>(null)

  useEffect(() => {
    const root = containerRef.current
    if (!root) return
    const cancelHide = () => {
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current)
      hideTimer.current = null
    }
    // A moment to travel from the number to the popover.
    const scheduleHide = () => {
      cancelHide()
      hideTimer.current = window.setTimeout(() => setPop(null), 190)
    }
    const linkOf = (e: Event) => {
      const link = (e.target as HTMLElement | null)?.closest?.(LINKS) as HTMLAnchorElement | null
      return link && root.contains(link) ? link : null
    }
    const open = (link: HTMLAnchorElement) => {
      const href = link.getAttribute('href') || ''
      if (!href.startsWith('#')) return
      const id = decodeURIComponent(href.slice(1))
      const target = document.getElementById(id)
      if (!target || !root.contains(target)) return
      const clone = target.cloneNode(true) as HTMLElement
      clone.querySelectorAll('a[data-footnote-backref]').forEach((b) => b.remove())
      const html = clone.innerHTML.trim()
      if (!html) return
      const r = link.getBoundingClientRect()
      const pad = 16
      const maxW = Math.min(370, window.innerWidth - pad * 2)
      const x = Math.max(pad + maxW / 2, Math.min(window.innerWidth - pad - maxW / 2, r.left + r.width / 2))
      const above = r.top > 190
      cancelHide()
      setPop({
        id,
        kind: link.hasAttribute('data-cite') ? 'reference' : 'note',
        num: (link.textContent || '').trim(),
        html,
        x,
        y: above ? r.top - 8 : r.bottom + 8,
        above,
      })
    }
    const onOver = (e: Event) => {
      const link = linkOf(e)
      if (link) open(link)
    }
    const onOut = (e: Event) => {
      if (linkOf(e)) scheduleHide()
    }
    const onPop = (e: Event) => {
      if (!(e.target as HTMLElement | null)?.closest?.('.mn-note-pop')) return
      if (e.type === 'pointerover') cancelHide()
      else scheduleHide()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPop(null)
    }
    const close = () => setPop(null)
    root.addEventListener('pointerover', onOver)
    root.addEventListener('pointerout', onOut)
    root.addEventListener('focusin', onOver)
    root.addEventListener('focusout', onOut)
    document.addEventListener('pointerover', onPop)
    document.addEventListener('pointerout', onPop)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, { passive: true })
    return () => {
      cancelHide()
      root.removeEventListener('pointerover', onOver)
      root.removeEventListener('pointerout', onOut)
      root.removeEventListener('focusin', onOver)
      root.removeEventListener('focusout', onOut)
      document.removeEventListener('pointerover', onPop)
      document.removeEventListener('pointerout', onPop)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close)
    }
  }, [containerRef])

  if (!pop) return null
  // In <body>, not the article: the article's children stay one-to-one
  // with markdown blocks (see BlockReorderLayer).
  return createPortal(
    <aside
      className={`mn-note-pop${pop.above ? ' is-above' : ''}`}
      style={{ left: pop.x, top: pop.y }}
      role="tooltip"
    >
      <div className="mn-note-pop-head">
        <span className="mn-note-pop-num">
          {pop.kind === 'reference' ? 'Reference' : 'Note'} {pop.num}
        </span>
        <a className="mn-note-pop-jump" href={`#${pop.id}`} onClick={() => setPop(null)}>
          View in {pop.kind === 'reference' ? 'references' : 'notes'} ↓
        </a>
      </div>
      {/* The entry's own markup, cloned from this page. */}
      <div className="mn-note-pop-body" dangerouslySetInnerHTML={{ __html: pop.html }} />
    </aside>,
    document.body,
  )
}
