import type { ReactNode } from 'react'
import type { SlopMarkData } from '../lib/rehype-slop'

type Props = {
  node?: { data?: { mnSlop?: SlopMarkData } }
  children?: ReactNode
}

// Dev-only inline decoration for a SlopSans / EDITORIAL.md span: draws a
// SlopSans-red wavy underline directly on Moonshine's Source Serif 4 prose
// and exposes the exact rule reason on hover.
export default function SlopMark({ node, children }: Props) {
  const mark = node?.data?.mnSlop
  if (!mark) return <>{children}</>
  return (
    <span
      className={`mn-slop-mark mn-slop-${mark.kind}`}
      data-slop-kind={mark.kind}
      title={mark.label}
    >
      {children}
    </span>
  )
}
