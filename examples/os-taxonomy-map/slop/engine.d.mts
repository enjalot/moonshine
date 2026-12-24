export type SlopSpanKind = 'phrase' | 'template' | 'editorial'

export interface SlopSpan {
  kind: SlopSpanKind
  source: 'slopsans' | 'editorial'
  rule: string
  label: string
  start: number
  end: number
  text: string
}

export interface SlopPassageScore {
  score: number
  words: number
  threshold: number
  warmThreshold: number
  flagged: boolean
  level: 'high' | 'warm' | 'clean'
  windowed?: boolean
  windowEnd?: number
}

export interface SlopBlockSummary {
  start: number
  end: number
  type: string
  flagged: boolean
  spanCount: number
  passage: SlopPassageScore | null
}

export interface SlopFlaggedBlock {
  start: number
  end: number
  type: string
  excerpt: string
  spans: SlopSpan[]
  passage: SlopPassageScore | null
  comment: string
}

export interface SlopSummary {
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

export interface SlopAnalysis {
  version: string
  attribution: string
  threshold: number
  warmThreshold: number
  spans: SlopSpan[]
  blocks: SlopBlockSummary[]
  flaggedBlocks: SlopFlaggedBlock[]
  summary: SlopSummary
}

export function extractBody(source: string): { body: string; bodyStartOffset: number }
export function bodyOf(source: string): string
export function lineColAt(source: string, offset: number): { line: number; column: number }
export function scorePassageText(text: string): SlopPassageScore | null
export function analyzeBody(
  body: string,
  options?: { editorial?: boolean; emDash?: boolean },
): SlopAnalysis
