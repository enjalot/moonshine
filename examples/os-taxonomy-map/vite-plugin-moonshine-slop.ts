import type { Plugin } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { analyzeBody } from './slop/engine.mjs'

// Dev-only Slop Lens endpoint (`apply: 'serve'`).
//
// Evaluates the article's markdown body against SlopSans's phrase/template
// dictionary, SlopSans's DualDet-v3-9B character n-gram passage ranker, and
// Moonshine's EDITORIAL.md structural prose tells, returning exact [start, end)
// source offsets into `body` so the browser can draw wavy-red underlines on
// Source Serif 4 prose, show passage-score heat in the margin, and queue
// `.feedback/<id>.json` rewrite comments with zero production bundle bytes.
//
// Routes (under /__moonshine/slop):
//   GET  /capabilities     → { enabled: true }
//   GET  /SlopSans.woff2   → optional Slop Sans font preview binary
//   POST /                 → { body, editorial?, emDash? } → SlopAnalysis

type Json = Record<string, unknown>

export default function moonshineSlopPlugin(): Plugin {
  return {
    name: 'moonshine-slop',
    apply: 'serve',
    configureServer(server) {
      const projectRoot = path.resolve(server.config.root)
      const fontPath = path.resolve(projectRoot, 'slop', 'SlopSans.woff2')

      const send = (res: ServerResponse, status: number, body: Json) => {
        res.statusCode = status
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(body))
      }

      async function readBody(req: IncomingMessage): Promise<Json> {
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        if (chunks.length === 0) return {}
        return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Json
      }

      server.middlewares.use('/__moonshine/slop', async (req, res) => {
        const url = (req.url || '/').split('?')[0] || '/'
        const method = req.method || 'GET'

        try {
          if (method === 'GET') {
            if (url === '/capabilities') {
              send(res, 200, { enabled: true })
              return
            }
            if (url === '/SlopSans.woff2') {
              try {
                const buf = await fs.readFile(fontPath)
                res.statusCode = 200
                res.setHeader('content-type', 'font/woff2')
                res.setHeader('cache-control', 'public, max-age=86400')
                res.end(buf)
              } catch {
                send(res, 404, { ok: false, error: 'SlopSans.woff2 not found' })
              }
              return
            }
            send(res, 404, { ok: false, error: 'not found' })
            return
          }

          if (method !== 'POST') {
            send(res, 405, { ok: false, error: 'method not allowed' })
            return
          }

          const ctype = String(req.headers['content-type'] ?? '').toLowerCase()
          if (!ctype.startsWith('application/json')) {
            send(res, 403, { ok: false, error: 'content-type must be application/json' })
            return
          }
          const fetchSite = req.headers['sec-fetch-site']
          if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
            send(res, 403, { ok: false, error: 'cross-site requests are not allowed' })
            return
          }

          if (url === '/' || url === '') {
            const payload = await readBody(req)
            const body = typeof payload.body === 'string' ? payload.body : ''
            const editorial = payload.editorial !== false
            const emDash = payload.emDash !== false
            const analysis = analyzeBody(body, { editorial, emDash })
            send(res, 200, { ok: true, ...analysis })
            return
          }

          send(res, 404, { ok: false, error: 'not found' })
        } catch (err) {
          send(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) })
        }
      })
    },
  }
}
