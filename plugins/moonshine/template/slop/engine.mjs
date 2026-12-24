// Shared SlopSans + Moonshine EDITORIAL.md prose detector.
//
// Zero external dependencies so it runs identically inside:
//   - template/vite-plugin-moonshine-slop.ts (dev-only HUD & wavy underlines)
//   - plugins/moonshine/scripts/slop.mjs     (CLI linter for agents & CI)
//
// Combines:
//   1. SlopSans phrase, cue, and Naive-Bayes buzzword-pair dictionary (8,937 entries)
//   2. SlopSans contrast / negation-pivot templates (ported from slopsans/build.py)
//   3. SlopSans ss03 character 1..6-gram passage scorer (rank.json, distilled from
//      EcoGPT DualDet-v3-9B at ~1% dev human false-positive rate, cutoff 1292)
//   4. High-precision structural prose tells from Moonshine's EDITORIAL.md
//      (prose em dashes, dramatic reveal punctuation, false elevation)
//
// All returned [start, end) offsets are character indices into the Velite-trimmed
// markdown `body` string — the exact coordinate space used by EditableBlock,
// rehype plugins, and .feedback/<id>.json comments.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DATA_PATH = path.join(HERE, 'data.json')

const MATTER_RE = /^---(?:\r?\n|\r)(?:([\s\S]*?)(?:\r?\n|\r))?---(?:\r?\n|\r|$)/

let cachedIndex = null

function loadIndex() {
  if (cachedIndex) return cachedIndex
  const raw = JSON.parse(readFileSync(DATA_PATH, 'utf8'))
  const cues = new Set(raw.cues ?? [])
  const learned = new Set(raw.learnedPairs ?? [])
  const byFirstWord = new Map()
  for (const phrase of raw.phrases ?? []) {
    const m = phrase.match(/^[a-z0-9']+/)
    if (!m) continue
    const fw = m[0]
    let bucket = byFirstWord.get(fw)
    if (!bucket) {
      bucket = []
      byFirstWord.set(fw, bucket)
    }
    bucket.push({
      phrase,
      kind: cues.has(phrase) ? 'cue' : learned.has(phrase) ? 'pair' : 'phrase',
    })
  }
  // Ensure longest match wins within every first-word bucket.
  for (const bucket of byFirstWord.values()) {
    bucket.sort((a, b) => b.phrase.length - a.phrase.length)
  }

  const weightsMap = new Map(Object.entries(raw.rank?.weights ?? {}))
  let maxNgram = 1
  for (const k of weightsMap.keys()) {
    if (k.length > maxNgram) maxNgram = k.length
  }

  cachedIndex = {
    version: raw.version ?? '3.100',
    attribution: raw.attribution ?? '',
    byFirstWord,
    weightsMap,
    maxNgram,
    threshold: Number(raw.rank?.threshold ?? 1292),
    warmThreshold: Number(raw.rank?.warmThreshold ?? 800),
    minWords: Number(raw.rank?.minWords ?? 45),
    maxWords: Number(raw.rank?.maxWords ?? 160),
  }
  return cachedIndex
}

// Extract the markdown body identically to Velite and scripts/suggest.mjs,
// while also recording the exact byte/char offset in `source` where `body` starts.
export function extractBody(source) {
  const leadTrim = source.length - source.trimStart().length
  const trimmed = source.trim()
  const m = trimmed.match(MATTER_RE)
  if (!m) {
    return { body: trimmed, bodyStartOffset: leadTrim }
  }
  const after = trimmed.slice(m[0].length)
  const innerTrim = after.length - after.trimStart().length
  return {
    body: after.trim(),
    bodyStartOffset: leadTrim + m[0].length + innerTrim,
  }
}

export function bodyOf(source) {
  return extractBody(source).body
}

// Convert a character offset inside `source` into 1-based { line, column }.
export function lineColAt(source, offset) {
  let line = 1
  let lastNl = -1
  const lim = Math.min(Math.max(0, offset), source.length)
  for (let i = 0; i < lim; i++) {
    if (source.charCodeAt(i) === 10) {
      line++
      lastNl = i
    }
  }
  return { line, column: lim - lastNl }
}

// Exact port of slopsans/eval/score.py clean().
export function cleanPassage(text, maxWords = 160) {
  const words = text
    .replace(/’/g, "'")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, maxWords)
  if (words.length === 0) return ''
  const s = words
    .join(' ')
    .replace(/\\n/g, ' ')
    .replace(/[0-9]+/g, '0')
    .replace(/[^a-zA-Z0 ,.'?!:;-]+/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
  return s ? ` ${s} ` : ''
}

export function countProseWords(text) {
  const cleaned = text.replace(/’/g, "'").trim()
  if (!cleaned) return 0
  return cleaned.split(/\s+/).filter((w) => /[a-zA-Z]/.test(w)).length
}

// Exact port of slopsans/eval/score.py character 1..6-gram linear ranker (ss03).
export function scorePassageText(text) {
  const idx = loadIndex()
  const words = countProseWords(text)
  if (words < idx.minWords) return null
  const cleaned = cleanPassage(text, idx.maxWords)
  if (!cleaned) return null
  const { weightsMap, maxNgram } = idx
  let total = 0
  const len = cleaned.length
  for (let n = 1; n <= maxNgram; n++) {
    const stop = len - n
    for (let i = 0; i <= stop; i++) {
      const w = weightsMap.get(cleaned.slice(i, i + n))
      if (w !== undefined) total += w
    }
  }
  return {
    score: total,
    words,
    threshold: idx.threshold,
    warmThreshold: idx.warmThreshold,
    flagged: total >= idx.threshold,
    level: total >= idx.threshold ? 'high' : total >= idx.warmThreshold ? 'warm' : 'clean',
  }
}

// Partition `body` into top-level markdown blocks with exact [start, end) offsets.
// Handles fenced code (``` / ~~~), display math ($$), container directives (:::),
// headings, GFM tables, lists, blockquotes, HTML comments, and paragraphs.
export function splitMarkdownBlocks(body) {
  const lines = []
  let pos = 0
  while (pos <= body.length) {
    const nl = body.indexOf('\n', pos)
    if (nl === -1) {
      lines.push({ text: body.slice(pos), start: pos, end: body.length, fullEnd: body.length })
      break
    }
    const text = body.slice(pos, nl).replace(/\r$/, '')
    lines.push({ text, start: pos, end: pos + text.length, fullEnd: nl + 1 })
    pos = nl + 1
  }

  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.text.trim()) {
      i++
      continue
    }

    // HTML comment block <!-- ... -->
    if (/^\s*<!--/.test(line.text)) {
      const start = line.start
      let j = i
      while (j < lines.length && !/-->/.test(lines[j].text)) j++
      const end = lines[Math.min(j, lines.length - 1)].end
      blocks.push({ type: 'html', start, end })
      i = j + 1
      continue
    }

    // Fenced code block ``` or ~~~
    const fenceMatch = line.text.match(/^(\s*)(`{3,}|~{3,})/)
    if (fenceMatch) {
      const fence = fenceMatch[2]
      const ch = fence[0]
      const reClose = new RegExp(`^\\s*${ch}{${fence.length},}\\s*$`)
      const start = line.start
      let j = i + 1
      while (j < lines.length && !reClose.test(lines[j].text)) j++
      const end = lines[Math.min(j, lines.length - 1)].end
      blocks.push({ type: 'code', start, end })
      i = j + 1
      continue
    }

    // Display math block $$ ... $$
    if (/^\s*\$\$/.test(line.text)) {
      const start = line.start
      if (/^\s*\$\$.+\$\$\s*$/.test(line.text)) {
        blocks.push({ type: 'math', start, end: line.end })
        i++
        continue
      }
      let j = i + 1
      while (j < lines.length && !/\$\$\s*$/.test(lines[j].text)) j++
      const end = lines[Math.min(j, lines.length - 1)].end
      blocks.push({ type: 'math', start, end })
      i = j + 1
      continue
    }

    // Container directive :::figure{...} ... :::
    const dirMatch = line.text.match(/^(:{3,})([a-zA-Z][\w-]*)/)
    if (dirMatch) {
      const colons = dirMatch[1]
      const name = dirMatch[2]
      const reClose = new RegExp(`^:{${colons.length},}\\s*$`)
      const start = line.start
      let j = i + 1
      while (j < lines.length && !reClose.test(lines[j].text)) j++
      const closeIdx = Math.min(j, lines.length - 1)
      const innerStart = i + 1 < closeIdx ? lines[i + 1].start : null
      const innerEnd = i + 1 < closeIdx ? lines[closeIdx - 1].end : null
      blocks.push({
        type: 'directive',
        directiveName: name,
        start,
        end: lines[closeIdx].end,
        innerStart,
        innerEnd,
      })
      i = closeIdx + 1
      continue
    }

    // ATX Heading # ...
    const headingMatch = line.text.match(/^(#{1,6})\s+/)
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        depth: headingMatch[1].length,
        start: line.start,
        end: line.end,
      })
      i++
      continue
    }

    // Horizontal rule
    if (/^\s*(?:[-*_]\s*){3,}$/.test(line.text)) {
      blocks.push({ type: 'hr', start: line.start, end: line.end })
      i++
      continue
    }

    // GFM Table
    if (
      line.text.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1].text)
    ) {
      const start = line.start
      let j = i + 2
      while (j < lines.length && lines[j].text.trim() && lines[j].text.includes('|')) j++
      blocks.push({ type: 'table', start, end: lines[j - 1].end })
      i = j
      continue
    }

    // Contiguous paragraph / list / blockquote block up to next blank line or structural opener
    const start = line.start
    const isList = /^\s*(?:[-*+]|\d+\.)\s+/.test(line.text)
    const isQuote = /^\s*>\s?/.test(line.text)
    const isFootnoteDef = /^\[\^[^\]]+\]:/.test(line.text)
    let j = i + 1
    while (j < lines.length) {
      const t = lines[j].text
      if (!t.trim()) break
      if (/^(?:\s*(`{3,}|~{3,})|\s*\$\$|:{3,}[a-zA-Z]|#{1,6}\s+|\s*<!--)/.test(t)) break
      j++
    }
    blocks.push({
      type: isFootnoteDef ? 'footnote' : isList ? 'list' : isQuote ? 'blockquote' : 'paragraph',
      start,
      end: lines[j - 1].end,
    })
    i = j
  }
  return blocks
}

// Build a character-accurate prose projection of `body.slice(start, end)`.
// Non-prose syntax (inline code, math, directive attrs, URLs, citation keys,
// markdown emphasis delimiters) is stripped or separated while every surviving
// character records its exact raw offset in `body`.
function projectProseSlice(body, start, end, { isTable = false } = {}) {
  const chars = []
  const rawIdx = []

  const pushSlice = (from, to) => {
    for (let k = from; k < to; k++) {
      chars.push(body[k])
      rawIdx.push(k)
    }
  }
  const pushSeparator = (atOffset) => {
    if (chars.length > 0 && chars[chars.length - 1] !== ' ') {
      chars.push(' ')
      rawIdx.push(atOffset)
    }
  }

  // Mask line-level markdown prefixes (headings, list markers, blockquote `>`, footnote defs)
  let lineStart = true
  let k = start
  while (k < end) {
    if (lineStart) {
      lineStart = false
      const rest = body.slice(k, end)
      const prefix =
        rest.match(/^(?:#{1,6}\s+|\[\^[^\]]+\]:\s*|\s*>\s?(?:[-*+]\s+)?|\s*(?:[-*+]|\d+\.)\s+)/)?.[0]
      if (prefix) {
        pushSeparator(k)
        k += prefix.length
        continue
      }
    }

    const ch = body[k]
    if (ch === '\n') {
      lineStart = true
      pushSlice(k, k + 1)
      k++
      continue
    }

    // Table cell boundary: break phrases across `|` so adjacent cells never fuse.
    if (isTable && ch === '|') {
      pushSeparator(k)
      k++
      continue
    }

    // HTML comment <!-- ... -->
    if (body.startsWith('<!--', k)) {
      const close = body.indexOf('-->', k + 4)
      const next = close === -1 ? end : Math.min(end, close + 3)
      pushSeparator(k)
      k = next
      continue
    }

    // Inline code `...`
    if (ch === '`') {
      let ticks = 1
      while (k + ticks < end && body[k + ticks] === '`') ticks++
      const fence = '`'.repeat(ticks)
      const close = body.indexOf(fence, k + ticks)
      if (close !== -1 && close < end) {
        pushSeparator(k)
        k = close + ticks
        continue
      }
    }

    // Display or inline math $...$
    if (ch === '$') {
      if (body[k + 1] === '$') {
        const close = body.indexOf('$$', k + 2)
        if (close !== -1 && close < end) {
          pushSeparator(k)
          k = close + 2
          continue
        }
      } else if (k + 1 < end && !/\s/.test(body[k + 1])) {
        // Inline TeX math: closing $ on same line with no space immediately before $.
        let close = k + 1
        let found = -1
        while (close < end && body[close] !== '\n') {
          if (body[close] === '$' && body[close - 1] !== '\\' && !/\s/.test(body[close - 1])) {
            found = close
            break
          }
          close++
        }
        // Guard against "$10 and $20": if content starts with digits and contains spaces + plain words, skip only real TeX.
        if (found !== -1) {
          const inner = body.slice(k + 1, found)
          const looksCurrencyPair = /^\d[\d,.]*\s+[a-zA-Z]{2,}/.test(inner)
          if (!looksCurrencyPair) {
            pushSeparator(k)
            k = found + 1
            continue
          }
        }
      }
    }

    // Inline directives: :cite[...], :inline-viz{...}, :term[label]{to=...}
    if (ch === ':' && /[a-zA-Z]/.test(body[k + 1] ?? '') && (k === start || !/[\w/]/.test(body[k - 1]))) {
      const rest = body.slice(k, end)
      const termMatch = rest.match(/^:term\[([^\]]*)\]\{[^}\n]*\}/)
      if (termMatch) {
        const labelStart = k + ':term['.length
        const labelEnd = labelStart + termMatch[1].length
        pushSlice(labelStart, labelEnd)
        k += termMatch[0].length
        continue
      }
      const dirSkip = rest.match(/^:(?:cite|inline-viz|note|ref)(?:\[[^\]]*\])?(?:\{[^}\n]*\})?/)
      if (dirSkip && (dirSkip[0].includes('[') || dirSkip[0].includes('{'))) {
        pushSeparator(k)
        k += dirSkip[0].length
        continue
      }
    }

    // Markdown image ![alt](url) -> skip
    if (ch === '!' && body[k + 1] === '[') {
      const rest = body.slice(k, end)
      const imgMatch = rest.match(/^!\[[^\]]*\]\([^)\n]*\)/)
      if (imgMatch) {
        pushSeparator(k)
        k += imgMatch[0].length
        continue
      }
    }

    // Footnote reference [^id] or Markdown link [label](url)
    if (ch === '[') {
      const rest = body.slice(k, end)
      const fnMatch = rest.match(/^\[\^[^\]]+\]/)
      if (fnMatch) {
        pushSeparator(k)
        k += fnMatch[0].length
        continue
      }
      const linkMatch = rest.match(/^\[([^\]]+)\]\([^)\n]*\)/)
      if (linkMatch) {
        const labelStart = k + 1
        const labelEnd = labelStart + linkMatch[1].length
        pushSlice(labelStart, labelEnd)
        k += linkMatch[0].length
        continue
      }
    }

    // Autolinks / bare URLs https://...
    if ((ch === 'h' || ch === 'H') && /^https?:\/\/\S+/i.test(body.slice(k, end))) {
      const m = body.slice(k, end).match(/^https?:\/\/\S+/i)
      pushSeparator(k)
      k += m[0].length
      continue
    }

    // Inline emphasis markers **, *, ~~ (strip delimiter without inserting space so **not just** stays contiguous)
    if (ch === '*' || ch === '~') {
      if (body[k + 1] === ch) {
        k += 2
        continue
      }
      if (ch === '*') {
        k += 1
        continue
      }
    }

    pushSlice(k, k + 1)
    k++
  }

  // Collapse whitespace runs to single spaces while keeping exact start/end maps.
  const normChars = []
  const normStart = []
  const normEnd = []
  let inSpace = true
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i] === '’' ? "'" : chars[i]
    if (/\s/.test(c)) {
      if (!inSpace) {
        normChars.push(' ')
        normStart.push(rawIdx[i])
        normEnd.push(rawIdx[i] + 1)
        inSpace = true
      } else if (normEnd.length > 0) {
        normEnd[normEnd.length - 1] = rawIdx[i] + 1
      }
    } else {
      normChars.push(c)
      normStart.push(rawIdx[i])
      normEnd.push(rawIdx[i] + 1)
      inSpace = false
    }
  }
  if (normChars[normChars.length - 1] === ' ') {
    normChars.pop()
    normStart.pop()
    normEnd.pop()
  }

  const text = normChars.join('')
  return {
    text,
    lower: text.toLowerCase(),
    normStart,
    normEnd,
    rawChars: chars.join(''),
    rawIdx,
  }
}

// SlopSans contrast / negation-pivot templates (slopsans/build.py lines 226-257
// + EDITORIAL.md § Banned Sentence Shapes "Negation pivot").
const CONTRAST_TEMPLATES = [
  {
    id: 'not-just-its',
    label: 'contrast pivot ("not just X, it\'s Y")',
    re: /\b(?:it's|it is|is|isn't|aren't|wasn't|weren't|doesn't|don't)\s+not\s+(?:just|merely|simply)\s+[a-z0-9' -]{2,72}?(?:,\s+|\.\s+|\s*;\s*|\s+—\s+)(?:it's|it is|they're|they are)\b/gi,
  },
  {
    id: 'not-about-its-about',
    label: 'contrast pivot ("not about X, it\'s about Y")',
    re: /\b(?:it's|it is|this is|this isn't)\s+not\s+about\s+[a-z0-9' -]{2,72}?(?:,\s+|\.\s+|\s*;\s*|\s+—\s+)(?:it's|it is)\s+about\b/gi,
  },
  {
    id: 'its-not-its',
    label: 'negation pivot ("it\'s not X, it\'s Y")',
    re: /\b(?:this isn't|it's not|it is not)\s+[a-z0-9' -]{2,56}?(?:,\s+|\.\s+|\s*;\s*|\s+—\s+)(?:it's|it is)\b/gi,
  },
  {
    id: 'dont-need-more-you-need',
    label: 'rhetorical contrast ("you don\'t need more X, you need Y")',
    re: /\byou don't need more\s+[a-z0-9' -]{2,56}?,\s+you need\b/gi,
  },
  {
    id: 'comes-into-play',
    label: 'signpost ("where X comes into play")',
    re: /\b(?:that's where|this is where|where)\s+[a-z0-9' -]{2,52}?\s+comes into play\b/gi,
  },
  {
    id: 'stop-x-start-y',
    label: 'imperative pivot ("stop X, start Y")',
    re: /\bstop\s+[a-z0-9' -]{2,48}?(?:,\s+|\s+and\s+)start\b/gi,
  },
]

const EDITORIAL_PATTERNS = [
  {
    id: 'dramatic-reveal',
    label: 'dramatic reveal punctuation (EDITORIAL.md)',
    re: /\b(?:the\s+(?:real|actual|bigger|deeper)\s+(?:issue|problem|question|secret|catch|trick|insight|lesson)|the\s+(?:result|catch|upshot|verdict|kicker|twist)|one\s+thing\s+is\s+clear|here(?:'s|\s+is)\s+why(?:\s+(?:that|this|it)\s+matters)?)\s*[:?]/gi,
  },
  {
    id: 'false-elevation',
    label: 'false elevation (EDITORIAL.md)',
    re: /\b(?:more than just|far more than|beyond merely|beyond simply)\b/gi,
  },
]

const PRIORITY = { template: 3, phrase: 2, editorial: 1 }

function resolveOverlaps(spans) {
  if (spans.length <= 1) return spans
  const ordered = [...spans].sort((a, b) => {
    const pa = PRIORITY[a.kind] ?? 0
    const pb = PRIORITY[b.kind] ?? 0
    if (pb !== pa) return pb - pa
    const la = a.end - a.start
    const lb = b.end - b.start
    if (lb !== la) return lb - la
    return a.start - b.start
  })
  const kept = []
  for (const cand of ordered) {
    if (kept.some((k) => cand.start < k.end && cand.end > k.start)) continue
    kept.push(cand)
  }
  return kept.sort((a, b) => a.start - b.start)
}

function detectSpansInProjection(body, proj, { editorial = true, emDash = true, isTable = false } = {}) {
  const idx = loadIndex()
  const { text, lower, normStart, normEnd } = proj
  if (!lower) return []
  const rawSpans = []

  // 1. SlopSans contrast / pivot templates
  for (const tpl of CONTRAST_TEMPLATES) {
    tpl.re.lastIndex = 0
    let m
    while ((m = tpl.re.exec(lower)) !== null) {
      const a = m.index
      const b = a + m[0].length - 1
      if (b < a || normStart[a] === undefined || normEnd[b] === undefined) continue
      const start = normStart[a]
      const end = normEnd[b]
      rawSpans.push({
        kind: 'template',
        source: 'slopsans',
        rule: tpl.id,
        label: tpl.label,
        start,
        end,
        text: body.slice(start, end),
      })
    }
  }

  // 2. SlopSans 8,937-entry phrase / cue / learned-pair dictionary
  const wordRe = /[a-z0-9']+/g
  let wm
  let skipUntil = -1
  while ((wm = wordRe.exec(lower)) !== null) {
    const pos = wm.index
    if (pos < skipUntil) continue
    // Must start at a true word boundary (not preceded by letter/digit)
    if (pos > 0 && /[a-z0-9']/.test(lower[pos - 1])) continue
    const bucket = idx.byFirstWord.get(wm[0])
    if (!bucket) continue
    for (const entry of bucket) {
      const endPos = pos + entry.phrase.length
      if (endPos > lower.length) continue
      if (!lower.startsWith(entry.phrase, pos)) continue
      // If phrase ends on an alphanumeric character, require word boundary after it
      const lastChar = entry.phrase[entry.phrase.length - 1]
      if (/[a-z0-9]/.test(lastChar) && endPos < lower.length && /[a-z0-9']/.test(lower[endPos])) {
        continue
      }
      const start = normStart[pos]
      const end = normEnd[endPos - 1]
      const kindLabel =
        entry.kind === 'cue'
          ? 'SlopSans cue'
          : entry.kind === 'pair'
            ? 'SlopSans buzzword pair'
            : 'SlopSans phrase'
      rawSpans.push({
        kind: 'phrase',
        source: 'slopsans',
        rule: entry.phrase,
        label: `${kindLabel} ("${entry.phrase}")`,
        start,
        end,
        text: body.slice(start, end),
      })
      skipUntil = endPos
      break
    }
  }

  // 3. Moonshine EDITORIAL.md structural checks
  if (editorial) {
    for (const pat of EDITORIAL_PATTERNS) {
      pat.re.lastIndex = 0
      let m
      while ((m = pat.re.exec(lower)) !== null) {
        const a = m.index
        const b = a + m[0].length - 1
        if (b < a || normStart[a] === undefined || normEnd[b] === undefined) continue
        const start = normStart[a]
        const end = normEnd[b]
        rawSpans.push({
          kind: 'editorial',
          source: 'editorial',
          rule: pat.id,
          label: pat.label,
          start,
          end,
          text: body.slice(start, end),
        })
      }
    }

    // Prose em dashes (skip GFM tables where `| — |` marks an empty cell)
    if (emDash && !isTable) {
      const emRe = /([A-Za-z0-9)"'\]])(\s*—\s*)(?=[A-Za-z0-9("'$])/g
      let m
      while ((m = emRe.exec(text)) !== null) {
        const dashIdx = m.index + m[1].length + m[2].indexOf('—')
        if (normStart[dashIdx] === undefined) continue
        const start = normStart[dashIdx]
        const end = normEnd[dashIdx]
        rawSpans.push({
          kind: 'editorial',
          source: 'editorial',
          rule: 'em-dash',
          label: 'em dash — use commas, periods, or restructure (EDITORIAL.md)',
          start,
          end,
          text: body.slice(start, end),
        })
      }
    }
  }

  return resolveOverlaps(rawSpans)
}

// Build a specific, actionable .feedback comment prompt for a flagged block.
export function formatBlockSlopComment(flaggedBlock) {
  const bullets = []
  for (const sp of flaggedBlock.spans) {
    const snippet = sp.text.replace(/\s+/g, ' ').trim()
    if (sp.rule === 'em-dash') {
      bullets.push(`- [em dash] avoid prose em dashes; use commas, periods, or restructure`)
    } else {
      bullets.push(`- [${sp.kind}] "${snippet}" — ${sp.label}`)
    }
  }
  if (flaggedBlock.passage?.flagged) {
    bullets.push(
      `- [passage score ${flaggedBlock.passage.score} ≥ ${flaggedBlock.passage.threshold}] strong AI prose texture across ${flaggedBlock.passage.words} words (SlopSans DualDet ranker)`,
    )
  }
  // Deduplicate identical bullet lines (e.g. multiple em dashes in one paragraph)
  const uniqueBullets = []
  const counts = new Map()
  for (const b of bullets) counts.set(b, (counts.get(b) ?? 0) + 1)
  for (const [b, n] of counts) {
    uniqueBullets.push(n > 1 ? `${b} (×${n})` : b)
  }
  return [
    'Clarify flagged slop in this passage (per EDITORIAL.md):',
    ...uniqueBullets,
    'Rebuild claims concretely around actor, mechanism, and boundary; cut rhetorical performance.',
  ].join('\n')
}

export function analyzeBody(body, options = {}) {
  const idx = loadIndex()
  const editorial = options.editorial !== false
  const emDash = options.emDash !== false

  const rawBlocks = splitMarkdownBlocks(body)
  const allSpans = []
  const blockReports = []

  // Group short consecutive prose blocks within the same section so 2-3 short
  // paragraphs of AI slop (>= 45 words combined) cannot evade passage scoring.
  let sectionShortBuffer = []
  const flushShortSectionBuffer = () => {
    if (sectionShortBuffer.length < 2) {
      sectionShortBuffer = []
      return
    }
    const combinedText = sectionShortBuffer.map((x) => x.proseText).join(' ')
    const passage = scorePassageText(combinedText)
    if (passage && passage.flagged) {
      // Attach the multi-paragraph window score to the first block in the run
      // if none of the short blocks could be scored individually.
      const lead = sectionShortBuffer[0].report
      lead.passage = {
        ...passage,
        windowed: true,
        windowEnd: sectionShortBuffer[sectionShortBuffer.length - 1].report.end,
      }
    }
    sectionShortBuffer = []
  }

  for (const blk of rawBlocks) {
    if (blk.type === 'code' || blk.type === 'math' || blk.type === 'html' || blk.type === 'hr') {
      continue
    }
    if (blk.type === 'heading') {
      flushShortSectionBuffer()
    }

    const sliceStart = blk.type === 'directive' ? blk.innerStart : blk.start
    const sliceEnd = blk.type === 'directive' ? blk.innerEnd : blk.end
    if (sliceStart === null || sliceEnd === null || sliceStart >= sliceEnd) continue

    const isTable = blk.type === 'table'
    const proj = projectProseSlice(body, sliceStart, sliceEnd, { isTable })
    const spans = detectSpansInProjection(body, proj, { editorial, emDash, isTable })
    allSpans.push(...spans)

    const passage =
      !isTable && blk.type !== 'heading' ? scorePassageText(proj.text) : null

    const report = {
      type: blk.type,
      start: blk.start,
      end: blk.end,
      proseWords: countProseWords(proj.text),
      spans,
      passage,
    }
    blockReports.push(report)

    if (!isTable && blk.type !== 'heading' && blk.type !== 'directive') {
      if (passage === null && report.proseWords > 0) {
        sectionShortBuffer.push({ proseText: proj.text, report })
      } else {
        flushShortSectionBuffer()
      }
    }
  }
  flushShortSectionBuffer()

  const flaggedBlocks = []
  for (const rep of blockReports) {
    const isFlagged = rep.spans.length > 0 || Boolean(rep.passage?.flagged)
    rep.flagged = isFlagged
    if (isFlagged) {
      flaggedBlocks.push({
        start: rep.start,
        end: rep.end,
        type: rep.type,
        excerpt: body.slice(rep.start, rep.end),
        spans: rep.spans,
        passage: rep.passage,
        comment: formatBlockSlopComment(rep),
      })
    }
  }

  const phraseCount = allSpans.filter((s) => s.kind === 'phrase').length
  const templateCount = allSpans.filter((s) => s.kind === 'template').length
  const editorialCount = allSpans.filter((s) => s.kind === 'editorial').length
  const highPassageCount = blockReports.filter((b) => b.passage?.flagged).length
  const warmPassageCount = blockReports.filter((b) => b.passage?.level === 'warm').length
  const scoredPassages = blockReports.filter((b) => b.passage !== null)
  const maxPassageScore =
    scoredPassages.length > 0 ? Math.max(...scoredPassages.map((b) => b.passage.score)) : null

  return {
    version: idx.version,
    attribution: idx.attribution,
    threshold: idx.threshold,
    warmThreshold: idx.warmThreshold,
    spans: allSpans,
    blocks: blockReports
      .filter((b) => b.passage !== null || b.spans.length > 0)
      .map((b) => ({
        start: b.start,
        end: b.end,
        type: b.type,
        flagged: b.flagged,
        spanCount: b.spans.length,
        passage: b.passage,
      })),
    flaggedBlocks,
    summary: {
      totalFlags: allSpans.length + highPassageCount,
      spanFlags: allSpans.length,
      phraseFlags: phraseCount,
      templateFlags: templateCount,
      editorialFlags: editorialCount,
      highPassages: highPassageCount,
      warmPassages: warmPassageCount,
      flaggedBlockCount: flaggedBlocks.length,
      maxPassageScore,
    },
  }
}
