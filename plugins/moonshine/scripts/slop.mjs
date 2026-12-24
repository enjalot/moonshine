#!/usr/bin/env node
// Detect AI prose clichés, contrast templates, EDITORIAL.md tells, and
// high-slop passages (SlopSans + DualDet-v3-9B character n-gram ranker) in a
// moonshine project or markdown/HTML file.
//
//   node plugins/moonshine/scripts/slop.mjs <project-or-file> [<more>…]
//   node plugins/moonshine/scripts/slop.mjs <project> --json
//   node plugins/moonshine/scripts/slop.mjs <project> --strict      # also fail on warm passages (>= 800)
//   node plugins/moonshine/scripts/slop.mjs <project> --no-em-dash  # ignore prose em dashes
//   node plugins/moonshine/scripts/slop.mjs <project> --no-editorial
//   node plugins/moonshine/scripts/slop.mjs <project> --warn-only   # always exit 0
//
// Exits 0 when clean, 1 when flags are found (unless --warn-only), 2 on bad usage.
// Zero npm dependencies; shares template/slop/engine.mjs with the dev HUD.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyzeBody, extractBody, lineColAt } from '../template/slop/engine.mjs'

const args = process.argv.slice(2)
const hasFlag = (name) => {
  const i = args.indexOf(name)
  if (i === -1) return false
  args.splice(i, 1)
  return true
}

const asJson = hasFlag('--json')
const strict = hasFlag('--strict')
const noEditorial = hasFlag('--no-editorial')
const noEmDash = hasFlag('--no-em-dash')
const warnOnly = hasFlag('--warn-only')

const targets = args.filter((a) => !a.startsWith('--'))
if (targets.length === 0 || args.some((a) => a.startsWith('--'))) {
  console.error(
    'usage: node slop.mjs <project-or-file> [<more>…] [--json] [--strict] [--no-em-dash] [--no-editorial] [--warn-only]',
  )
  process.exit(2)
}

function collectFiles(target) {
  const abs = path.resolve(target)
  if (!existsSync(abs)) {
    console.error(`slop.mjs: path does not exist: ${target}`)
    process.exit(2)
  }
  const st = statSync(abs)
  if (st.isFile()) {
    return [{ root: path.dirname(abs), file: abs, rel: path.basename(abs) }]
  }
  // If it looks like a still project (has content/), walk content/**/*.md
  const contentDir = existsSync(path.join(abs, 'content')) && statSync(path.join(abs, 'content')).isDirectory()
    ? path.join(abs, 'content')
    : abs
  const found = []
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.md') || (contentDir === abs && entry.name.endsWith('.html'))) {
        found.push({ root: abs, file: full, rel: path.relative(abs, full) })
      }
    }
  }
  walk(contentDir)
  return found.sort((a, b) => a.rel.localeCompare(b.rel))
}

// Convert a shine HTML file into pseudo-markdown blocks while preserving line numbers
// closely enough for prose inspection.
function htmlToProseMarkdown(html) {
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, (m) => '\n'.repeat((m.match(/\n/g) ?? []).length))
    .replace(/<style[\s\S]*?<\/style>/gi, (m) => '\n'.repeat((m.match(/\n/g) ?? []).length))
    .replace(/<svg[\s\S]*?<\/svg>/gi, (m) => '\n'.repeat((m.match(/\n/g) ?? []).length))
    .replace(/<(?:code|pre|kbd)[^>]*>[\s\S]*?<\/(?:code|pre|kbd)>/gi, ' `code` ')
    .replace(/<\/(?:p|li|blockquote|h[1-6]|div|section|article|figcaption)>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&mdash;|&#8212;|&#x2014;/gi, '—')
    .replace(/&rsquo;|&#8217;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
  return stripped
}

const files = targets.flatMap(collectFiles)
if (files.length === 0) {
  console.error('slop.mjs: no .md or .html files found')
  process.exit(2)
}

const fileResults = []
let totalHardFlags = 0
let totalWarmPassages = 0
let totalFlaggedBlocks = 0

for (const item of files) {
  const raw = readFileSync(item.file, 'utf8')
  const isHtml = item.file.endsWith('.html')
  const { body, bodyStartOffset } = isHtml
    ? { body: htmlToProseMarkdown(raw), bodyStartOffset: 0 }
    : extractBody(raw)

  const report = analyzeBody(body, {
    editorial: !noEditorial,
    emDash: !noEmDash,
  })

  const locate = (bodyOffset) =>
    isHtml ? { line: 1, column: 1 } : lineColAt(raw, bodyStartOffset + bodyOffset)

  const spans = report.spans.map((sp) => {
    const pos = locate(sp.start)
    return { ...sp, line: pos.line, column: pos.column }
  })

  const passages = report.blocks
    .filter((b) => b.passage && (b.passage.flagged || b.passage.level === 'warm'))
    .map((b) => {
      const startPos = locate(b.start)
      const endPos = locate(b.end)
      return {
        start: b.start,
        end: b.end,
        lineStart: startPos.line,
        lineEnd: endPos.line,
        type: b.type,
        ...b.passage,
        preview: body.slice(b.start, b.end).replace(/\s+/g, ' ').trim().slice(0, 96),
      }
    })

  totalHardFlags += report.summary.totalFlags
  totalWarmPassages += report.summary.warmPassages
  totalFlaggedBlocks += report.summary.flaggedBlockCount

  fileResults.push({
    file: item.rel,
    absPath: item.file,
    summary: report.summary,
    spans,
    passages,
  })
}

if (asJson) {
  console.log(
    JSON.stringify(
      {
        ok: totalHardFlags === 0 && (!strict || totalWarmPassages === 0),
        files: fileResults,
        totals: {
          files: fileResults.length,
          flags: totalHardFlags,
          warmPassages: totalWarmPassages,
          flaggedBlocks: totalFlaggedBlocks,
        },
      },
      null,
      2,
    ),
  )
} else {
  for (const fr of fileResults) {
    const events = [
      ...fr.spans.map((sp) => ({
        line: sp.line,
        col: sp.column,
        text: `${fr.file}:${sp.line}:${sp.column}  [${sp.kind}]  ${JSON.stringify(sp.text.replace(/\s+/g, ' ').trim())} — ${sp.label}`,
      })),
      ...fr.passages
        .filter((p) => p.flagged || strict)
        .map((p) => ({
          line: p.lineStart,
          col: 1,
          text:
            `${fr.file}:${p.lineStart}-${p.lineEnd}  [${p.flagged ? 'passage' : 'warm-passage'}]  ` +
            `SlopSans DualDet score ${p.score} (${p.flagged ? `>= ${p.threshold}` : `warm >= ${p.warmThreshold}`}, ${p.words}w) — "${p.preview}…"`,
        })),
    ].sort((a, b) => a.line - b.line || a.col - b.col)

    for (const ev of events) {
      console.log(ev.text)
    }
  }

  const failed = totalHardFlags > 0 || (strict && totalWarmPassages > 0)
  if (!failed) {
    const warmNote = totalWarmPassages > 0 ? ` (${totalWarmPassages} warm passage${totalWarmPassages === 1 ? '' : 's'} below ${1292} cutoff)` : ''
    console.log(`ok  0 slop flags across ${fileResults.length} file${fileResults.length === 1 ? '' : 's'}${warmNote}`)
  } else {
    console.log(
      `\n${totalHardFlags} slop flag${totalHardFlags === 1 ? '' : 's'} across ${totalFlaggedBlocks} block${totalFlaggedBlocks === 1 ? '' : 's'} in ${fileResults.length} file${fileResults.length === 1 ? '' : 's'}` +
        (strict && totalWarmPassages > 0 ? ` (+${totalWarmPassages} warm passage${totalWarmPassages === 1 ? '' : 's'})` : '') +
        '.\nRebuild flagged passages concretely around actor, mechanism, and boundary (see EDITORIAL.md § Slop Repair).',
    )
  }
}

const hasFailure = totalHardFlags > 0 || (strict && totalWarmPassages > 0)
process.exit(!warnOnly && hasFailure ? 1 : 0)
