#!/usr/bin/env node
// Make an article's thumbnail from its hero figure: a small still, cropped
// to 4:3, that the series index shows on the article's card.
//
// A still project (the dev server or `vite preview` must be running):
//
//   node thumbnail.mjs <project> --url http://127.0.0.1:5173/
//       every article that has no `thumbnail:` yet
//   node thumbnail.mjs <project> --url <base> --article 02-momentum --figure velocity
//       one article, a named figure instead of the first on the page
//   node thumbnail.mjs <project> --url <base> --force
//       retake them all
//
// Writes public/media/thumbs/<slug>.png and sets `thumbnail:` in the
// article's frontmatter. An article with a hand-drawn thumbnail (any
// `thumbnail:` already set) is left alone unless --force or --article.
//
// Any page (a shine article, a published one):
//
//   node thumbnail.mjs --page ./index.html --out thumb.png [--selector '#hero']
//
// Options: --figure <id>   the figure's id in the page (still: the directive id)
//          --selector <css> what to capture, when it is not a figure
//          --wait <ms>      settle time before the shot (default 1500)
//          --width <px>     thumbnail width in pixels (default 480; height is 3/4)
//          --dark           take it in the dark colour scheme
//
// Needs playwright-core and a Chromium. Point PLAYWRIGHT_CORE at an install
// if it isn't resolvable from here, and CHROMIUM at a browser binary if
// Playwright's own isn't installed.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const args = process.argv.slice(2)
const flag = (name, dflt) => {
  const i = args.indexOf(name)
  if (i < 0) return dflt
  return args.splice(i, 2)[1]
}
const has = (name) => {
  const i = args.indexOf(name)
  if (i < 0) return false
  args.splice(i, 1)
  return true
}
const url = flag('--url')
const pageArg = flag('--page')
const out = flag('--out')
const only = flag('--article')
const figure = flag('--figure')
const selector = flag('--selector')
const wait = Number(flag('--wait', '1500'))
const width = Number(flag('--width', '480'))
const force = has('--force')
const dark = has('--dark')
const project = args[0]

if (!(project && url) && !(pageArg && out)) {
  console.error(
    'usage: node thumbnail.mjs <project> --url <running dev or preview url> [--article <slug>] [--figure <id>] [--force]\n' +
      '       node thumbnail.mjs --page <url or html file> --out <file.png> [--selector <css>]',
  )
  process.exit(2)
}

let chromium
try {
  ;({ chromium } = await import(process.env.PLAYWRIGHT_CORE ?? 'playwright-core'))
} catch {
  console.error(
    'thumbnail.mjs needs playwright-core. Install it (npm i -g playwright-core && npx playwright-core install chromium)\n' +
      'or set PLAYWRIGHT_CORE to an existing install. Without it, draw the thumbnail by hand (STILL.md § Thumbnails).',
  )
  process.exit(2)
}

function findChromium() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM
  const root = path.join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return undefined
  const shell = readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop()
  const bin = shell && path.join(root, shell, 'chrome-headless-shell-linux64/chrome-headless-shell')
  return bin && existsSync(bin) ? bin : undefined
}

const browser = await chromium.launch({ executablePath: findChromium(), args: ['--no-sandbox'] })
const ASPECT = 4 / 3
// Dev-only chrome and a figure's "drag me" hint line do not belong in a thumbnail.
const HIDE = '.mn-chrome, .mn-knobs, .mn-figure-controls, .mn-figure-tools, .figure-hint { display: none !important; }'

// The picture inside a still figure, without its title and caption.
const STILL_BODY = ':scope > div:not(.figure-title):not(.mn-knobs):not(.mn-chrome)'

// Find the target and return the largest centred 4:3 box inside it, in
// page coordinates. Null when the page has nothing to take.
async function locate(page) {
  await page.addStyleTag({ content: HIDE })
  let target
  if (selector) target = page.locator(selector).first()
  else if (figure) target = page.locator(`[id="${figure}"]`).first()
  else {
    // The hero: the first figure on the page big enough to be one. An
    // inline sparkline or an icon is not it.
    await page
      .waitForFunction(() => document.querySelector('figure, .figure, svg, canvas'), null, { timeout: 8000 })
      .catch(() => {})
    const found = await page.evaluate(() => {
      const all = [...document.querySelectorAll('figure.figure:not(.figure-missing), .figure, figure, svg, canvas')]
      const hero = all.find((el) => {
        const r = el.getBoundingClientRect()
        return r.width >= 240 && r.height >= 120
      })
      if (hero) hero.setAttribute('data-mn-thumb', '')
      return Boolean(hero)
    })
    if (!found) return null
    target = page.locator('[data-mn-thumb]').first()
  }
  await target.scrollIntoViewIfNeeded()
  await page.waitForTimeout(wait)
  // Figures mount lazily, so measure after the wait.
  let el = target
  if (!selector) {
    // Inside the figure, take the picture: a still figure's body, otherwise
    // its largest drawing (a shine figure's first child is often a row of
    // controls).
    const picked = await target.evaluate((fig, stillBody) => {
      const mark = (n) => (n.setAttribute('data-mn-thumb-body', ''), true)
      if (fig.matches('figure.figure')) {
        const body = fig.querySelector(stillBody)
        return body ? mark(body) : false
      }
      const area = (n) => n.getBoundingClientRect().width * n.getBoundingClientRect().height
      const drawings = [...fig.querySelectorAll('svg, canvas')].filter((n) => area(n) > 240 * 120)
      const biggest = drawings.sort((a, b) => area(b) - area(a))[0]
      return biggest ? mark(biggest) : false
    }, STILL_BODY)
    if (picked) el = page.locator('[data-mn-thumb-body]').first()
  }
  // A wide, short figure (most diagrams) would lose both ends to a 4:3
  // crop: pad it above and below instead, so the whole width is kept.
  await el.evaluate((n, aspect) => {
    const r = n.getBoundingClientRect()
    if (r.width / r.height <= aspect * 1.2) return
    const pad = (r.width / aspect - r.height) / 2
    n.style.boxSizing = 'content-box'
    n.style.paddingTop = n.style.paddingBottom = `${pad}px`
  }, ASPECT)
  await el.scrollIntoViewIfNeeded()
  const box = await el.boundingBox()
  if (!box || box.width < 40 || box.height < 30) return null
  const w = Math.min(box.width, box.height * ASPECT)
  const h = w / ASPECT
  const scroll = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }))
  return {
    x: box.x + scroll.x + (box.width - w) / 2,
    y: box.y + scroll.y + (box.height - h) / 2,
    width: w,
    height: h,
  }
}

// Two passes: measure the box at a normal screen, then load the page again
// at the device scale that makes the box exactly `width` pixels wide, so
// the PNG is small without any image library.
async function shoot(pageUrl, file) {
  const scheme = dark ? 'dark' : 'light'
  const viewport = { width: 1100, height: 900 }
  let ctx = await browser.newContext({ viewport, colorScheme: scheme })
  let page = await ctx.newPage()
  await page.goto(pageUrl, { waitUntil: 'load' })
  const first = await locate(page)
  await ctx.close()
  if (!first) return false
  ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: width / first.width })
  page = await ctx.newPage()
  await page.goto(pageUrl, { waitUntil: 'load' })
  const clip = await locate(page)
  if (!clip) {
    await ctx.close()
    return false
  }
  mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file, clip, fullPage: true })
  await ctx.close()
  return true
}

function walk(dir, base = dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) return walk(p, base)
    return name.endsWith('.md') ? [path.relative(base, p).split(path.sep).join('/')] : []
  })
}

const MATTER = /^---\r?\n([\s\S]*?)\r?\n---/

function setThumbnail(file, value) {
  const src = readFileSync(file, 'utf8')
  const m = src.match(MATTER)
  if (!m) return false
  const line = `thumbnail: ${value}`
  const fm = /^thumbnail:.*$/m.test(m[1]) ? m[1].replace(/^thumbnail:.*$/m, line) : `${m[1]}\n${line}`
  writeFileSync(file, src.replace(MATTER, `---\n${fm}\n---`))
  return true
}

let failed = 0
if (pageArg) {
  const target = /^[a-z]+:\/\//.test(pageArg) ? pageArg : pathToFileURL(path.resolve(pageArg)).href
  if (await shoot(target, path.resolve(out))) console.log(`wrote ${out}`)
  else {
    console.error(`nothing to capture on ${pageArg}; pass --selector, or draw the thumbnail by hand`)
    failed++
  }
} else {
  const content = path.join(project, 'content')
  const files = walk(content)
  // The slug the template gives each file (velite.config.ts).
  const articles = files.map((rel) => ({ rel, slug: rel.replace(/\.md$/, '').replace(/\//g, '-') }))
  const single = articles.length === 1
  const base = url.endsWith('/') ? url : `${url}/`
  for (const a of articles) {
    if (only && a.slug !== only) continue
    // The series intro has no card.
    if (!single && /(^|-)index$/.test(a.slug)) continue
    const file = path.join(content, a.rel)
    const fm = readFileSync(file, 'utf8').match(MATTER)?.[1] ?? ''
    if (/^thumbnail:/m.test(fm) && !force && !only) {
      console.log(`skip  ${a.slug} (has a thumbnail; --force retakes it)`)
      continue
    }
    const rel = `media/thumbs/${a.slug}.png`
    if (await shoot(single ? base : `${base}${a.slug}`, path.join(project, 'public', rel))) {
      setThumbnail(file, rel)
      console.log(`wrote public/${rel}  →  thumbnail: in content/${a.rel}`)
    } else {
      console.error(`none  ${a.slug}: no figure found${figure ? ` with id "${figure}"` : ''}; draw one by hand (STILL.md § Thumbnails)`)
      failed++
    }
  }
  if (only && !articles.some((a) => a.slug === only)) {
    console.error(`no article with slug "${only}" (have: ${articles.map((a) => a.slug).join(', ')})`)
    failed++
  }
}

await browser.close()
process.exit(failed ? 1 : 0)
