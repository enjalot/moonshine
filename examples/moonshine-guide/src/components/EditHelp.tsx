import { useEffect, useRef, useState } from 'react'
import { coarsePointer } from '../lib/touchHold'

// The "?" at the end of the corner pill: how editing in the page works.
// The gestures are invisible until you know them, so they are one hover
// (or tap) away, and out of the way the rest of the time.
export default function EditHelp() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const touch = coarsePointer()

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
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

  return (
    <span className="mn-hud-help" ref={ref} data-open={open || undefined}>
      <button
        type="button"
        className="mn-hud-seg mn-hud-help-button"
        aria-label="How to edit this page"
        aria-expanded={open}
        aria-describedby="mn-hud-help-tip"
        onClick={() => setOpen((o) => !o)}
      >
        ?
      </button>
      <span className="mn-hud-tip" id="mn-hud-help-tip" role="tooltip">
        <strong>Editing this page</strong>
        {touch ? (
          <ul>
            <li>Touch and hold a paragraph or figure to edit it.</li>
            <li>Hold, then drag, to move a block.</li>
            <li>Tap between two blocks to add text, a diagram or an image.</li>
          </ul>
        ) : (
          <ul>
            <li>
              <kbd>⌘/Ctrl</kbd> + click a paragraph, heading or caption to edit it.
            </li>
            <li>Hover a figure for its edit and delete buttons, at the bottom right.</li>
            <li>
              <kbd>⌘/Ctrl</kbd> + drag a block to move it.
            </li>
            <li>Hover between two blocks for a + that adds text, a diagram or an image.</li>
            <li>
              <kbd>esc</kbd> cancels an edit and unpins a highlighted term.
            </li>
          </ul>
        )}
      </span>
    </span>
  )
}
