import { useCallback, useLayoutEffect, useState } from 'react'

// The width a figure really has, in CSS pixels, as it changes.
//
// A fixed viewBox="0 0 680 400" scaled into a phone column takes its text
// down with it: 13px labels render at 5px, which nobody sees on a desktop.
// Lay the figure out at the measured width instead. One unit is then one
// pixel, 13px text is 13px at every width, and `narrow` says when to change
// the layout rather than squeeze it (fewer ticks, stacked panels, a label
// above its bar instead of beside it):
//
//   const { ref, width, narrow } = useFigureWidth()
//   const x = d3.scaleLinear([0, 1], [narrow ? 32 : 48, width - 12])
//   return (
//     <div ref={ref}>
//       <svg viewBox={`0 0 ${width} ${H}`} width="100%" role="img" aria-label="…">
//         <text style={{ fontSize: 'var(--mn-fig-text)' }}>…</text>
//       </svg>
//     </div>
//   )
//
// Put the ref on the element the drawing fills: in a two-panel figure, one
// hook per panel, so each lays out at its own width. Keep the svg at
// width="100%" (not {width}), or a grid or flex panel can't shrink again.

// Used only until the element is measured, which is before the first paint.
const UNMEASURED = 640

export function useFigureWidth(narrowBelow = 520) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [measured, setMeasured] = useState(0)
  useLayoutEffect(() => {
    if (!el) return
    const measure = () => {
      const s = getComputedStyle(el)
      setMeasured(Math.floor(el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  const width = measured > 0 ? measured : UNMEASURED
  // A callback ref, so an element that mounts late is still measured.
  const ref = useCallback((node: HTMLElement | null) => setEl(node), [])
  return { ref, width, narrow: width < narrowBelow }
}
