import { Children, type ReactNode } from 'react'
import { citeKeys, refId, references, useCiteNumber } from '../lib/citations'

// `:cite[key]` (or `:cite[a;b]`): bracketed superscript numbers that link
// to the work's entry in the References list. Hovering one previews the
// entry in place (NotePopover), so the reader need not leave the sentence.
function One({ k }: { k: string }) {
  const n = useCiteNumber(k)
  if (!references[k]) {
    // Loud on the page; `npm run build` refuses it outright (velite.config.ts).
    return (
      <span className="mn-cite-missing" title={`No "${k}" in content/references.json`}>
        {k}?
      </span>
    )
  }
  return (
    <a href={`#${refId(k)}`} data-cite={k} aria-label={`Reference ${n}: ${references[k].title}`}>
      {n}
    </a>
  )
}

export default function Cite({ children }: { children?: ReactNode }) {
  const label = Children.toArray(children)
    .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
    .join('')
  const keys = citeKeys(label)
  if (keys.length === 0) return null
  return (
    <sup className="mn-cite">
      {keys.map((k, i) => (
        <span key={k}>
          {i > 0 && ','}
          <One k={k} />
        </span>
      ))}
    </sup>
  )
}
