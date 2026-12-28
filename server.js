import crypto from 'node:crypto'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import express from 'express'
import { openDb, rows } from './lib/db.js'
import { get as fetchUrl } from './lib/net.js'
import { collect, find, save } from './lib/sources.js'
import { build, candidates, current, nextDay, readingDay } from './lib/issue.js'
import { esc } from './lib/extract.js'
import { FIRST_ARTICLE, groups, minutes } from './lib/epub.js'
import { fontFile, longDate } from './lib/cover.js'

const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest())

const safe = fn => (req, res, next) => fn(req, res, next).catch(next) // Express 4 doesn't catch async errors

export function createApp({ db, config, agentKey, readerKey, xBrowsing = false, get = fetchUrl, clock = () => new Date() }) {
  if (!(agentKey?.length >= 24)) throw new Error('KOBOD_AGENT_KEY must be at least 24 characters')
  if (!(readerKey?.length >= 12)) throw new Error('KOBOD_READER_KEY must be at least 12 characters')
  const app = express(), state = { building: null, error: null, failedAt: 0 }
  const doc = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8'), guide = doc('./agent/guide.md').replace('{{X}}', () => doc(xBrowsing ? './agent/x-on.md' : './agent/x-off.md').trim())
  app.disable('x-powered-by')
  const start = opts => state.building ||= build({ db, config, get, now: clock(), ...opts })
    .then(r => { state.error = null; state.failedAt = 0; return r }, e => { state.error = e.message; state.failedAt = Date.now(); console.error('build failed:', e.message) }).finally(() => { state.building = null })

  app.get('/healthz', (_, res) => res.json({ ok: true }))
  app.get('/agent.md', (_, res) => res.type('text/markdown').send(guide))

  const api = express.Router()
  api.use((req, res, next) => same(req.get('authorization') || '', `Bearer ${agentKey}`) ? next() : res.status(401).json({ error: 'missing or wrong bearer key' }), express.json({ limit: '1mb' }))
  api.get('/candidates', safe(async (_, res) => {
    const errors = await collect({ db, config, get, now: clock() }), c = await candidates(db, readingDay(config, clock()))
    const brief = i => ({ id: Number(i.id), title: i.title || new URL(i.url).pathname.split('/').pop().replace(/-/g, ' '), url: i.url, source: i.source, published: i.published_at, excerpt: i.excerpt })
    res.json({ date: readingDay(config, clock()), maxArticles: config.maxArticles, saves: c.saves.map(brief), feeds: c.rest.map(brief), errors })
  }))
  api.post('/items', safe(async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [req.body]
    if (!items.length || items.length > 50) return res.status(400).json({ error: 'send 1 to 50 items' })
    const out = []
    for (const i of items) {
      const bad = ['title', 'content', 'source'].find(k => i?.[k] != null && typeof i[k] !== 'string')
      if (typeof i?.url !== 'string' || bad) { out.push({ url: i?.url ?? null, error: bad ? `${bad} must be text` : 'url is required' }); continue }
      if (i.found === true && !xBrowsing && /^https?:\/\/([\w-]+\.)*(x|twitter)\.com([/:?#]|$)/i.test(i.url.trim())) { out.push({ url: i.url, error: 'X browsing is off: send X links only when the user gave them to you, without "found"' }); continue }
      out.push(await (i.found === true ? find : save)({ db, now: clock() }, i).catch(e => ({ url: i.url, error: e.message })))
    }
    res.status(out.every(o => o.error) ? 400 : 200).json({ items: out })
  }))
  api.post('/build', safe(async (req, res) => {
    const { picks = [], force = false } = req.body || {}
    if (!Array.isArray(picks)) return res.status(400).json({ error: 'picks is a list of ids' })
    const issue = await current(db)
    if (issue?.date === readingDay(config, clock()) && issue.downloaded_at && force !== true) return res.status(409).json({ error: "today's issue is already on the reader: nothing to do, or send force:true to replace it" })
    if (state.building) return res.status(409).json({ error: 'a build is already running: check /api/status, then retry' })
    start({ picks }); res.status(202).json({ building: true, check: '/api/status' })
  }))
  api.get('/status', safe(async (_, res) => {
    const issue = await current(db), queue = await rows(db, 'SELECT kind, status, COUNT(*) AS n FROM items GROUP BY kind, status')
    res.json({ today: readingDay(config, clock()), building: !!state.building, lastError: state.error, issue: issue && { date: issue.date, articles: Number(issue.articles), builtAt: issue.built_at, downloadedAt: issue.downloaded_at, ...JSON.parse(issue.report) }, queue: queue.map(q => ({ kind: q.kind, status: q.status, count: Number(q.n) })) })
  }))
  app.use('/api', api)

  // the Kobo browser is old: no script, no flex or grid, and sizes follow the screen width because its pixel ratio varies by model
  const css = `@font-face{font-family:"EB Garamond";src:url(/garamond.woff) format("woff")}html{font-size:18px;font-size:3.5vw}body{font-family:"EB Garamond",Georgia,serif;margin:0 auto;padding:1.7rem 1.7rem 2.4rem;max-width:32rem;line-height:1.3;color:#000;background:#fff}
h1{font-size:1.85rem;line-height:1.15;font-weight:normal;margin:0 0 1.3rem}p{margin:0 0 1.3rem}a:focus{outline:3px solid #777}
a{color:#000;text-decoration:none}
table{border-collapse:collapse;width:100%;font-size:1.15rem;line-height:1.2}td{padding:0 0 .75rem;vertical-align:top}.n{text-align:right;white-space:nowrap;padding-left:1.4rem}.group{color:#444;padding-top:1rem}
@media (min-width:700px) and (-webkit-min-device-pixel-ratio:1.5),(min-width:1100px){html{font-size:18px}}`
  const page = (body, refresh) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>kobod</title>${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ''}<style>${css}</style></head><body>${body}</body></html>`
  app.get('/garamond.woff', (_, res) => res.set('cache-control', 'public, max-age=31536000').type('font/woff').send(fontFile))
  const reader = express.Router({ mergeParams: true })
  reader.use((req, res, next) => { res.set({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'" }); same(req.params.key, readerKey) ? next() : res.status(404).send('Not found') })
  // opening kobod in the browser or the app starts today's issue if the agent never came
  const open = async () => {
    const today = readingDay(config, clock()), issue = await current(db)
    if (issue?.date !== today && Date.now() - state.failedAt > 10 * 6e4) start()
    return { today, issue, waiting: !!state.building && issue?.date !== today }
  }
  // the date and every title download the whole issue: there is no separate button
  reader.get('/', safe(async (req, res) => {
    const { today, issue, waiting } = await open(), base = `/k/${encodeURIComponent(req.params.key)}`
    if (waiting) return res.send(page(`<h1>${longDate(today)}</h1><p>Making today's issue. This takes a minute or two, and the page refreshes by itself.</p>`, 15))
    const failed = state.error ? `<p>Today's issue couldn't be made: ${esc(state.error)}. ${issue ? 'This is the last good one. ' : ''}Reload in 10 minutes to try again.</p>` : ''
    if (!issue) return res.send(page(`<h1>${longDate(today)}</h1>${failed || '<p>No issue yet.</p>'}`))
    const { articles } = JSON.parse(issue.report), file = `${base}/kobod.epub`, contents = groups(articles).map(([label, list]) => `<tr><td class="group" colspan="2">${label}</td></tr>${list.map(a => `<tr><td><a href="${file}">${esc(a.title)}</a></td><td class="n">${minutes(a.words)} min</td></tr>`).join('')}`).join('')
    res.send(page(`<h1><a href="${file}">${longDate(issue.date)}</a></h1>${failed}${articles.length ? '' : '<p>Nothing new to read today.</p>'}<table>${contents}</table>`, state.building ? 15 : 0))
  }))
  // for the app on the Kobo: what's in the issue, and how to check it arrived whole
  reader.get('/issue.json', safe(async (_, res) => {
    const { today, issue, waiting } = await open(), epub = issue && Buffer.from(issue.epub), articles = issue ? JSON.parse(issue.report).articles : []
    res.json({ today: longDate(today), building: waiting, error: state.error, next: nextDay(config, clock()), issue: issue && { date: issue.date, title: longDate(issue.date), builtAt: issue.built_at, bytes: epub.length, sha256: crypto.createHash('sha256').update(epub).digest('hex'),
      groups: groups(articles).map(([label, list]) => ({ label, articles: list.map(a => ({ url: a.url, title: a.title, minutes: minutes(a.words), toc: articles.indexOf(a) + FIRST_ARTICLE })) })) } })
  }))
  const received = builtAt => rows(db, 'UPDATE issues SET downloaded_at=? WHERE built_at=?', [clock().toISOString(), builtAt])
  reader.post('/received', express.json({ limit: '1kb' }), safe(async (req, res) => {
    if (typeof req.body?.builtAt !== 'string') return res.status(400).json({ error: 'builtAt is required' })
    await received(req.body.builtAt); res.json({ ok: true })
  }))
  reader.get('/kobod.epub', safe(async (req, res) => {
    const issue = await current(db)
    if (!issue) return res.status(404).send('No issue yet')
    res.set({ 'content-type': 'application/epub+zip', 'content-disposition': 'attachment; filename="kobod.epub"' }).send(Buffer.from(issue.epub))
    if (req.method === 'GET' && !req.query.confirm) res.on('finish', () => received(issue.built_at).catch(e => console.error(e.message))) // the app confirms for itself, once the file is checked
  }))
  app.use('/k/:key', reader)
  app.use((err, _req, res, _next) => { console.error(err.message); res.status(err.status || 500).json({ error: err.status ? err.message : 'internal error' }) })
  return Object.assign(app, { idle: () => state.building })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (fs.existsSync('.env')) process.loadEnvFile('.env')
  if (process.env.RENDER && !process.env.TURSO_DATABASE_URL) throw new Error('TURSO_DATABASE_URL is required on Render: its free disk is wiped on every restart')
  const app = createApp({ db: await openDb(), config: JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url))), agentKey: process.env.KOBOD_AGENT_KEY, readerKey: process.env.KOBOD_READER_KEY, xBrowsing: process.env.KOBOD_X_BROWSING === 'on' })
  const port = process.env.PORT || 3100
  app.listen(port, () => console.log(`kobod on http://localhost:${port}`))
}
