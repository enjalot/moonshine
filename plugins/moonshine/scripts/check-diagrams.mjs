// Measures every diagram and every other SVG figure on a page at several
// screen widths. Checks rendered label sizes, text clipped outside the
// drawing, overlapping labels, captions, sideways scroll on phones and, for
// diagrams, edge crossings away from endpoints.
//
// Text under --min fails, at any width: in a custom figure that is every
// label, in a built-in diagram the node labels (link labels may go to about
// 11px). A figure that shows small text on purpose (a picture of a drawing
// shrinking) opts out with data-mn-small-text on any element around it.
// Text drawn on a canvas and text in HTML are not measured.
//
//   node check-diagrams.mjs <url> [<url>…] [--widths 360,390,768,1100,1440] [--min 13] [--strict]
//
// Needs playwright-core and a Chromium. Point PLAYWRIGHT_CORE at an
// install if it isn't resolvable from here, and CHROMIUM at a browser
// binary if Playwright's own isn't installed.
//
// The rendered size is measured, not trusted: each SVG label's font-size
// times the scale of its transform to the screen, read from the DOM.

import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const flag = (name, dflt) => {
  const i = args.indexOf(name)
  if (i < 0) return dflt
  const [v] = args.splice(i, 2).slice(1)
  return v
}
const hasFlag = (name) => {
  const i = args.indexOf(name)
  if (i < 0) return false
  args.splice(i, 1)
  return true
}
const widths = flag('--widths', '360,390,768,1100,1440').split(',').map(Number)
const min = Number(flag('--min', '13'))
const strict = hasFlag('--strict')
const urls = args
if (!urls.length) {
  console.error('usage: node check-diagrams.mjs <url> [<url>…] [--widths 360,390,768,1100,1440] [--min 13] [--strict]')
  process.exit(2)
}

const { chromium } = await import(process.env.PLAYWRIGHT_CORE ?? 'playwright-core')

function findChromium() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM
  const root = path.join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return undefined
  const shell = readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop()
  return shell ? path.join(root, shell, 'chrome-headless-shell-linux64/chrome-headless-shell') : undefined
}

const browser = await chromium.launch({ executablePath: findChromium(), args: ['--no-sandbox'] })
let failures = 0

// A few pages are measured at once; the lines print in order.
const jobs = urls.flatMap((url) => widths.map((width) => ({ url, width })))
const reports = []
let next = 0
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (next < jobs.length) {
      const i = next++
      reports[i] = await measure(jobs[i].url, jobs[i].width)
    }
  }),
)
reports.forEach((report, i) => {
  if (urls.length > 1 && i % widths.length === 0) console.log(jobs[i].url)
  print(jobs[i].url, jobs[i].width, report)
})

async function measure(url, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  const response = await page.goto(url, { waitUntil: 'load' })
  // An error page has no figures, which would read as a clean result.
  if (response && !response.ok()) {
    console.error(`${url} answered ${response.status()}`)
    process.exit(2)
  }
  // Figures mount lazily on scroll, and scrollHeight grows as narrow
  // layouts expand, so keep scrolling until we reach the real bottom.
  for (let pass = 0; pass < 250; pass++) {
    const done = await page.evaluate(() => {
      window.scrollBy(0, 500)
      return window.scrollY + window.innerHeight >= document.body.scrollHeight - 4
    })
    await page.waitForTimeout(100)
    if (done) {
      await page.waitForTimeout(250)
      const stillDone = await page.evaluate(() => window.scrollY + window.innerHeight >= document.body.scrollHeight - 4)
      if (stillDone) break
    }
  }
  await page.waitForTimeout(600)

  const report = await page.evaluate(() => {
    const area = (r) => Math.max(0, r.width) * Math.max(0, r.height)
    const inside = (r, b, slack = 2) =>
      r.left >= b.left - slack && r.right <= b.right + slack && r.top >= b.top - slack && r.bottom <= b.bottom + slack
    const cross = (p, q, r, s) => {
      const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0])
      if (Math.abs(d) < 1e-9) return null
      const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d
      const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d
      return t > 0 && t < 1 && u > 0 && u < 1 ? [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])] : null
    }
    const nearEnd = (pt, pts, d = 10) =>
      Math.hypot(pt[0] - pts[0][0], pt[1] - pts[0][1]) < d ||
      Math.hypot(pt[0] - pts[pts.length - 1][0], pt[1] - pts[pts.length - 1][1]) < d

    const pageScrolls = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    const rows = [...document.querySelectorAll('.mn-diagram-flow')].map((flow, i) => {
      const fig = flow.closest('figure')
      const svg = flow.querySelector('svg')
      const scroller = flow.closest('.mn-diagram-scroll')
      const primaryEls = [...flow.querySelectorAll('.mn-dg-label, .mn-dg-tile-label')]
      const primarySizes = primaryEls.map((l) => {
        const m = l.getScreenCTM()
        return parseFloat(getComputedStyle(l).fontSize) * (m ? Math.hypot(m.a, m.b) : 1)
      })

      // All rendered text inside the SVG (node, tile, edge, group, badge, annot).
      const textEls = svg
        ? [...svg.querySelectorAll('text')].filter((el) => {
            if (!el.textContent?.trim()) return false
            const cs = getComputedStyle(el)
            return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0'
          })
        : []
      const texts = textEls
        .map((el) => {
          const r = el.getBoundingClientRect()
          const m = el.getScreenCTM()
          const px = parseFloat(getComputedStyle(el).fontSize) * (m ? Math.hypot(m.a, m.b) : 1)
          return { text: el.textContent.trim().slice(0, 40), px, r, el }
        })
        .filter((t) => t.r.width > 0 && t.r.height > 0)

      const svgRect = svg?.getBoundingClientRect()
      const textOutside = svgRect ? texts.filter((t) => !inside(t.r, svgRect, 3)).map((t) => t.text) : []

      const overlaps = []
      for (let a = 0; a < texts.length; a++) {
        for (let b = a + 1; b < texts.length; b++) {
          const ra = texts[a].r
          const rb = texts[b].r
          const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
          const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
          if (w > 1 && h > 1 && w * h > 0.15 * Math.min(area(ra), area(rb))) {
            overlaps.push(`${texts[a].text} × ${texts[b].text}`)
          }
        }
      }

      // Edge-edge crossings away from their endpoints (junctions don't count).
      const lineEls = svg ? [...svg.querySelectorAll('.mn-dg-edge-line')] : []
      const polylines = []
      for (const el of lineEls) {
        let len = 0
        try {
          len = el.getTotalLength()
        } catch {
          continue
        }
        const m = el.getScreenCTM()
        if (!m || len < 16) continue
        const pts = []
        const step = Math.max(4, len / 180)
        for (let d = 0; d <= len; d += step) {
          const p = el.getPointAtLength(d)
          pts.push([p.x * m.a + p.y * m.c + m.e, p.x * m.b + p.y * m.d + m.f])
        }
        const end = el.getPointAtLength(len)
        pts.push([end.x * m.a + end.y * m.c + m.e, end.x * m.b + end.y * m.d + m.f])
        polylines.push(pts)
      }
      let crossings = 0
      for (let a = 0; a < polylines.length; a++) {
        for (let b = a + 1; b < polylines.length; b++) {
          let hit = false
          for (let p = 1; p < polylines[a].length && !hit; p++) {
            for (let q = 1; q < polylines[b].length && !hit; q++) {
              const x = cross(polylines[a][p - 1], polylines[a][p], polylines[b][q - 1], polylines[b][q])
              if (x && !nearEnd(x, polylines[a]) && !nearEnd(x, polylines[b])) hit = true
            }
          }
          if (hit) crossings++
        }
      }

      return {
        i,
        id: fig?.id || `diagram-${i}`,
        wide: fig?.classList.contains('figure-wide') ?? false,
        w: svgRect ? Math.round(svgRect.width) : 0,
        h: svgRect ? Math.round(svgRect.height) : 0,
        labels: primarySizes.length,
        minPx: primarySizes.length ? Math.min(...primarySizes) : null,
        minAnyPx: texts.length ? Math.min(...texts.map((t) => t.px)) : null,
        layout: flow.dataset.layout,
        scrolls: scroller ? scroller.scrollWidth > scroller.clientWidth + 1 : false,
        caption: Boolean(fig?.querySelector('figcaption')),
        textOutside,
        overlaps,
        crossings,
      }
    })

    // Every other figure drawn in SVG. Inline marks (a sparkline in a
    // sentence) have no figure around them and are not checked.
    const visible = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    const upright = (m) => Math.abs(m.a * m.b) < 1e-6 && Math.abs(m.c * m.d) < 1e-6
    // A still figure is a <figure>, a shine figure a <div class="figure">.
    const frames = [...document.querySelectorAll('figure, .figure')].filter((f) => !f.parentElement.closest('figure, .figure'))
    const custom = frames.flatMap((fig, i) => {
      const texts = [...fig.querySelectorAll('svg text')]
        .filter((el) => el.textContent.trim() && !el.closest('.mn-diagram-flow, .mn-diagram-editor') && visible(el))
        .map((el) => {
          const m = el.getScreenCTM()
          const text = el.textContent.trim().slice(0, 40)
          const px = parseFloat(getComputedStyle(el).fontSize) * (m ? Math.hypot(m.c, m.d) : 1)
          return { el, text, px, r: el.getBoundingClientRect(), upright: !m || upright(m), exempt: Boolean(el.closest('[data-mn-small-text]')) }
        })
        .filter((t) => t.r.width > 0 && t.r.height > 0)
      if (!texts.length) return []
      const box = fig.getBoundingClientRect()
      const overlaps = []
      for (let a = 0; a < texts.length; a++) {
        for (let b = a + 1; b < texts.length; b++) {
          const [s, t] = [texts[a], texts[b]]
          // A slanted label's box is mostly empty, and the same words drawn
          // twice in one place are a halo.
          if (!s.upright || !t.upright || s.exempt || t.exempt) continue
          const w = Math.min(s.r.right, t.r.right) - Math.max(s.r.left, t.r.left)
          const h = Math.min(s.r.bottom, t.r.bottom) - Math.max(s.r.top, t.r.top)
          if (s.text === t.text && w > 0.9 * s.r.width && h > 0.9 * s.r.height) continue
          // A text box is taller than its letters, so stacked lines may
          // touch: count it when a real part of a letter's height is shared.
          if (w > 2 && h > 0.3 * Math.min(s.r.height, t.r.height)) overlaps.push(`${s.text} × ${t.text}`)
        }
      }
      const measured = texts.filter((t) => !t.exempt)
      const smallest = measured.reduce((m, t) => (m && m.px <= t.px ? m : t), null)
      return [
        {
          i,
          id: fig.id || `figure-${i}`,
          wide: fig.classList.contains('figure-wide'),
          w: Math.round(box.width),
          h: Math.round(box.height),
          minPx: smallest?.px ?? null,
          smallest: smallest?.text,
          layout: 'custom',
          scrolls: false,
          caption: Boolean(fig.querySelector('figcaption, .figure-caption')),
          textOutside: measured.filter((t) => t.r.left < box.left - 1 || t.r.right > box.right + 1).map((t) => t.text),
          overlaps,
          crossings: 0,
        },
      ]
    })
    const canvases = frames.filter((f) => f.querySelector('canvas')).length
    return { pageScrolls, canvases, rows: [...rows, ...custom] }
  })
  await page.close()
  return report
}

function print(url, width, report) {
  if (report.pageScrolls) {
    if (strict) failures++
    console.log(`WARN ${width}px  PAGE SCROLLS SIDEWAYS  ${url}`)
  }
  for (const r of report.rows) {
    const sizeOk = r.minPx === null || r.minPx >= min - 0.01
    const geomIssues = []
    if (!sizeOk && r.smallest) geomIssues.push(`small:"${r.smallest}"`)
    if (r.textOutside.length) geomIssues.push(`clipped:${r.textOutside.length}`)
    if (r.overlaps.length) geomIssues.push(`overlap:${r.overlaps.length}(${r.overlaps.slice(0, 2).join('; ')})`)
    if (r.crossings) geomIssues.push(`cross:${r.crossings}`)
    if (r.scrolls) geomIssues.push('scrolls')
    if (!r.caption) geomIssues.push('no-caption')
    const strictFail = strict && (r.textOutside.length > 0 || r.overlaps.length > 0 || r.crossings > 0)
    const ok = sizeOk && !strictFail
    if (!ok) failures++
    const flags = geomIssues.length ? `  [${geomIssues.join(', ')}]` : ''
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${String(width).padStart(4)}px  ${r.id.padEnd(18)}  ${String(r.w).padStart(3)}×${String(r.h).padEnd(3)}  ` +
        `labels ${r.minPx !== null ? r.minPx.toFixed(1) : '-'}px  ${(r.layout ?? '?').padEnd(6)}${r.wide ? ' wide' : ' col '}${flags}`,
    )
  }
  if (!report.rows.length) console.log(`--   ${width}px  no SVG text to measure  ${url}`)
  if (report.canvases) console.log(`note ${String(width).padStart(4)}px  ${report.canvases} figure(s) draw on a canvas: their text is not measured, look at it`)
}

await browser.close()
if (failures) {
  console.error(`${failures} diagram check(s) failed`)
  process.exit(1)
}
