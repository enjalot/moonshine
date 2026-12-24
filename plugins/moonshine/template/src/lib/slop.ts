// Client wrappers for the dev-only Slop Lens endpoint (`/__moonshine/slop`).
// Hard-gated on EDIT_ENABLED so esbuild eliminates everything here in a
// production `vite build`.

import { EDIT_ENABLED } from './EditContext'

const BASE = '/__moonshine/slop'

export type SlopSpanKind = 'phrase' | 'template' | 'editorial'

export type SlopSpan = {
  kind: SlopSpanKind
  source: 'slopsans' | 'editorial'
  rule: string
  label: string
  start: number
  end: number
  text: string
}

export type SlopPassageScore = {
  score: number
  words: number
  threshold: number
  warmThreshold: number
  flagged: boolean
  level: 'high' | 'warm' | 'clean'
  windowed?: boolean
  windowEnd?: number
}

export type SlopBlockSummary = {
  start: number
  end: number
  type: string
  flagged: boolean
  spanCount: number
  passage: SlopPassageScore | null
}

export type SlopFlaggedBlock = {
  start: number
  end: number
  type: string
  excerpt: string
  spans: SlopSpan[]
  passage: SlopPassageScore | null
  comment: string
}

export type SlopSummary = {
  totalFlags: number
  spanFlags: number
  phraseFlags: number
  templateFlags: number
  editorialFlags: number
  highPassages: number
  warmPassages: number
  flaggedBlockCount: number
  maxPassageScore: number | null
}

export type SlopReport = {
  version: string
  attribution: string
  threshold: number
  warmThreshold: number
  spans: SlopSpan[]
  blocks: SlopBlockSummary[]
  flaggedBlocks: SlopFlaggedBlock[]
  summary: SlopSummary
}

export async function analyzeSlop(
  body: string,
  options?: { editorial?: boolean; emDash?: boolean; signal?: AbortSignal },
): Promise<SlopReport | null> {
  if (!EDIT_ENABLED) return null
  try {
    const res = await fetch(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        body,
        editorial: options?.editorial !== false,
        emDash: options?.emDash !== false,
      }),
      signal: options?.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as Partial<SlopReport> & { ok?: boolean }
    if (!data.ok || !Array.isArray(data.spans)) return null
    return data as SlopReport
  } catch {
    return null
  }
}

let fontStyleInjected = false

export function ensureSlopFontLoaded(): void {
  if (!EDIT_ENABLED || fontStyleInjected || typeof document === 'undefined') return
  fontStyleInjected = true
  const style = document.createElement('style')
  style.setAttribute('data-moonshine-slop-font', '1')
  style.textContent = `
    @font-face {
      font-family: 'Slop Sans';
      src: url('${BASE}/SlopSans.woff2') format('woff2');
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
  `
  document.head.appendChild(style)
}
