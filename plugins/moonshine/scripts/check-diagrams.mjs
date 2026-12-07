// Measures every diagram (and SVG figure) on a page at several screen widths.
// Checks rendered label sizes (including icon-tile labels), text clipped outside
// the drawing, overlapping labels, edge crossings away from endpoints, captions,
// and sideways scroll on phones.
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

for (const url of urls) {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    await page.goto(url, { waitUntil: 'load' })
    // Figures mount lazily on scroll, and scrollHeight grows as narrow
    // layouts expand, so keep scrolling until we reach the real bottom.
    for (let pass = 0; pass < 40; pass++) {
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
      return { pageScrolls, rows }
    })

    if (report.pageScrolls) {
      if (strict) failures++
      console.log(`WARN ${width}px  PAGE SCROLLS SIDEWAYS  ${url}`)
    }
    for (const r of report.rows) {
      const sizeOk = r.minPx === null || r.minPx >= min - 0.01
      const geomIssues = []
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
    if (!report.rows.length) console.log(`--   ${width}px  no diagrams  ${url}`)
    await page.close()
  }
}

await browser.close()
if (failures) {
  console.error(`${failures} diagram check(s) failed`)
  process.exit(1)
}
