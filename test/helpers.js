import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { openDb } from '../lib/db.js'

export const config = { timezone: 'Asia/Singapore', dayStart: '05:00', maxArticles: 4, maxPerFeed: 2, feedDays: 10, feeds: [{ name: 'Feed', rss: 'https://feed.test/rss' }] }
export const tempDb = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobod-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return openDb(`file:${path.join(dir, 't.db')}`) }
export const prose = (seed, n = 150) => Array.from({ length: n }, (_, i) => `${seed}${i % 17} word`).join(' ')
export const article = (title, seed, extra = '') => `<html><head><title>${title}</title></head><body><article><h1>${title}</h1><p>${prose(seed)}</p>${extra}<p>${prose(`${seed}more`)}</p></article></body></html>`
export const rss = items => `<?xml version="1.0"?><rss version="2.0"><channel><title>F</title>${items.map(([url, title, date]) => `<item><link>${url}</link><title>${title}</title><pubDate>${new Date(date).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`
export const png = (w = 400, h = 300) => sharp({ create: { width: w, height: h, channels: 4, background: { r: 200, g: 20, b: 20, alpha: 0.5 } } }).png().toBuffer()
// stands in for the network: a map of URL to body, where an Error value is thrown
export const web = pages => async url => {
  const v = pages[url]
  if (v == null) throw new Error('HTTP 404')
  if (v instanceof Error) throw v
  return { url, type: Buffer.isBuffer(v) ? 'image/png' : 'text/html; charset=utf-8', body: Buffer.from(v), text: () => v.toString() }
}
