#!/usr/bin/env node
// Automated tests for the SlopSans + EDITORIAL.md prose detector, CLI linter,
// and binary-safe template upgrader.
//
//   node --test plugins/moonshine/scripts/test-slop.mjs

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  analyzeBody,
  extractBody,
  lineColAt,
  scorePassageText,
} from '../template/slop/engine.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TEMPLATE = path.resolve(HERE, '../template')
const SLOP_CLI = path.resolve(HERE, 'slop.mjs')
const UPGRADE_CLI = path.resolve(HERE, 'upgrade-still.mjs')

test('extractBody and lineColAt preserve exact offsets after YAML frontmatter', () => {
  const md = [
    '---',
    'title: Test Article',
    'description: Checking offsets',
    '---',
    '',
    'First clean paragraph.',
    '',
    "Here's the thing: this layer is not just a cache, it's a routing table.",
    '',
  ].join('\n')

  const { body, bodyStartOffset } = extractBody(md)
  assert.equal(md.slice(bodyStartOffset, bodyStartOffset + body.length), body)

  const rep = analyzeBody(body)
  assert.ok(rep.spans.length >= 2)
  for (const sp of rep.spans) {
    assert.equal(md.slice(bodyStartOffset + sp.start, bodyStartOffset + sp.end), sp.text)
  }
  const firstPos = lineColAt(md, bodyStartOffset + rep.spans[0].start)
  assert.equal(firstPos.line, 8)
  assert.equal(firstPos.column, 1)
})

test('scorePassageText matches slopsans/eval/score.py exact integer scores', () => {
  const aiSample =
    "Here's the thing about attention mechanisms: a transformer layer is not just a lookup table, it's a dynamic routing fabric that unlocks rich contextual representations across the entire sequence. Let's dive in and unpack why that matters. At its core, query-key dot products don't merely compare tokens — they orchestrate a seamless dance between local syntax and global semantics, transforming raw embeddings into actionable insight."
  const humanSample =
    "Gradient descent updates the parameter vector by subtracting the local slope times a fixed step size. On a narrow valley whose curvature along the walls is twenty times steeper than along the floor, any step large enough to make progress down the valley bounces across the walls instead. Polyak's momentum damps those oscillations because opposite-sign gradients cancel in the running velocity sum while consistent downhill components add."

  const ai = scorePassageText(aiSample)
  assert.ok(ai)
  assert.equal(ai.score, 1911)
  assert.equal(ai.flagged, true)
  assert.equal(ai.level, 'high')

  const human = scorePassageText(humanSample)
  assert.ok(human)
  assert.equal(human.score, -1489)
  assert.equal(human.flagged, false)
  assert.equal(human.level, 'clean')

  assert.equal(scorePassageText('Too short to score reliably under forty-five words.'), null)
})

test('markdown syntax masking skips code, math, directive attrs, and table placeholder dashes while catching inner prose', () => {
  const body = [
    '```js',
    "// Here's the thing — let's dive in: it's not just code, it's a test",
    '```',
    '',
    'Inline code `let\'s dive in — not just a test, it\'s ok` and math $a — b + \\text{let\'s dive in}$ stay untouched.',
    '',
    '| Optimizer | Step | Momentum |',
    '| --- | --- | --- |',
    '| SGD | 0.1 | — |',
    '',
    'The :term[bespoke ecosystem]{to=system.node} is **not just** a buzzword, it\'s flagged even with bold markup :cite[key2026].',
    '',
    ':::figure{id=let-that-sink-in}',
    '### Why momentum helps — and when it overshoots',
    'Picture this: the trajectory oscillates across the valley.',
    ':::',
  ].join('\n')

  const rep = analyzeBody(body)
  const rules = rep.spans.map((s) => `${s.kind}:${s.rule}`)

  // Code, math, table `| — |`, and figure id attribute `let-that-sink-in` must not fire.
  assert.ok(!rep.spans.some((s) => s.text.includes('let-that-sink-in')))
  assert.equal(rep.spans.filter((s) => s.rule === 'em-dash').length, 1, 'only the figure heading prose em dash fires')

  // Term label buzzword pair, bolded contrast pivot, and figure caption cue must all fire at exact slices.
  assert.ok(rules.includes('phrase:bespoke ecosystem'))
  assert.ok(rules.includes('template:not-just-its'))
  assert.ok(rules.includes('phrase:picture this'))
  for (const sp of rep.spans) {
    assert.equal(body.slice(sp.start, sp.end), sp.text)
  }
})

test('consecutive short AI paragraphs within a section trigger windowed passage detection', () => {
  const shortA =
    'At the end of the day, modern orchestration platforms unlock seamless collaboration across distributed engineering teams by streamlining complex workflows into intuitive experiences.'
  const shortB =
    'By leveraging cutting-edge automation and robust observability, organizations empower developers to focus on high-impact innovation rather than operational overhead and repetitive manual toil.'
  const body = `## Platform overview\n\n${shortA}\n\n${shortB}`
  const rep = analyzeBody(body)
  assert.ok(
    rep.flaggedBlocks.some((b) => b.passage?.flagged && b.passage?.windowed),
    'expected combined 45+ word section window to flag strong AI texture',
  )
})

test('shipped template content has zero slop flags', () => {
  const r = spawnSync(process.execPath, [SLOP_CLI, TEMPLATE], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /ok\s+0 slop flags across 5 files/)
})

test('slop.mjs CLI exits 1 on slop, 0 with --warn-only, and supports --json and shine HTML', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'moonshine-slop-test-'))
  try {
    const mdFile = path.join(dir, 'draft.md')
    writeFileSync(
      mdFile,
      "---\ntitle: Draft\n---\n\nHere's the thing: this model is not just fast, it's accurate — full stop.\n",
    )
    const failRun = spawnSync(process.execPath, [SLOP_CLI, mdFile], { encoding: 'utf8' })
    assert.equal(failRun.status, 1)
    assert.match(failRun.stdout, /draft\.md:5:1/)
    assert.match(failRun.stdout, /not-just-its|contrast pivot/)

    const warnRun = spawnSync(process.execPath, [SLOP_CLI, mdFile, '--warn-only', '--json'], {
      encoding: 'utf8',
    })
    assert.equal(warnRun.status, 0)
    const parsed = JSON.parse(warnRun.stdout)
    assert.equal(parsed.ok, false)
    assert.ok(parsed.totals.flags >= 3)

    const htmlFile = path.join(dir, 'shine.html')
    writeFileSync(
      htmlFile,
      '<!doctype html><script>const x = "let\'s dive in";</script><p>Let\'s dive in to the data.</p>',
    )
    const htmlRun = spawnSync(process.execPath, [SLOP_CLI, htmlFile, '--json', '--warn-only'], {
      encoding: 'utf8',
    })
    const htmlParsed = JSON.parse(htmlRun.stdout)
    assert.equal(htmlParsed.totals.flags, 1)
    assert.equal(htmlParsed.files[0].spans[0].rule, "let's dive in")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('upgrade-still.mjs copies slop/SlopSans.woff2 without UTF-8 corruption', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'moonshine-upgrade-slop-'))
  try {
    writeFileSync(path.join(dir, 'package.json'), readFileSync(path.join(TEMPLATE, 'package.json')))
    cpSync(path.join(TEMPLATE, 'content'), path.join(dir, 'content'), { recursive: true })
    cpSync(path.join(TEMPLATE, 'src'), path.join(dir, 'src'), { recursive: true })

    const r = spawnSync(process.execPath, [UPGRADE_CLI, dir, '--apply'], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stdout + r.stderr)

    const srcFont = readFileSync(path.join(TEMPLATE, 'slop/SlopSans.woff2'))
    const dstFont = readFileSync(path.join(dir, 'slop/SlopSans.woff2'))
    assert.ok(srcFont.equals(dstFont), 'upgraded SlopSans.woff2 must match template byte-for-byte')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
