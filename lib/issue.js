import { rows } from './db.js'
import { get as fetchUrl } from './net.js'
import { collect } from './sources.js'
import { extract } from './extract.js'
import { buildEpub } from './epub.js'

// the reading day starts at dayStart local time, so opening the page at 1am still gets last evening's issue
export function readingDay(config, now = new Date()) {
  const [h, m] = config.dayStart.split(':').map(Number)
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(new Date(now - (h * 60 + m) * 6e4))
}

// saves first (oldest first), then the agent's picks, then the newest from feeds
// saves from an issue nobody downloaded come back, and today's items stay in when today is rebuilt
export async function candidates(db, today, picks = []) {
  const live = `(i.status='queued' OR (i.status='issued' AND i.issue_date=?))`
  const saves = await rows(db, `SELECT i.* FROM items i LEFT JOIN issues s ON s.date=i.issue_date WHERE i.kind='save' AND (${live} OR (i.status='issued' AND s.downloaded_at IS NULL)) ORDER BY i.added_at, i.id`, [today])
  const feeds = await rows(db, `SELECT i.* FROM items i WHERE i.kind='feed' AND ${live} ORDER BY i.status='issued' DESC, i.published_at DESC, i.id`, [today])
  const picked = picks.map(id => feeds.find(f => Number(f.id) === Number(id))).filter(Boolean)
  return { saves, picked, rest: feeds.filter(f => !picked.includes(f)) }
}

export async function build({ db, config, get = fetchUrl, now = new Date(), picks = [] }) {
  const date = readingDay(config, now), sourceErrors = await collect({ db, config, get, now }), { saves, picked, rest } = await candidates(db, date, picks)
  const articles = [], problems = [...sourceErrors], updates = [], perFeed = new Map(), hashes = new Set()
  for (const item of [...saves, ...picked, ...rest]) {
    if (articles.length >= config.maxArticles) break
    if (rest.includes(item) && (perFeed.get(item.source) || 0) >= config.maxPerFeed) continue
    try {
      const a = await extract(item, get)
      const sent = hashes.has(a.hash) || (await rows(db, `SELECT 1 FROM items WHERE hash=? AND id<>? AND status='issued' AND issue_date<>?`, [a.hash, item.id, date])).length
      if (sent) { updates.push({ sql: `UPDATE items SET status='duplicate', hash=? WHERE id=?`, args: [a.hash, item.id] }); continue }
      hashes.add(a.hash); perFeed.set(item.source, (perFeed.get(item.source) || 0) + 1)
      articles.push({ ...a, title: item.title || a.title, url: item.url, source: item.source === 'Saved' ? a.site : item.source, kind: item.kind })
      updates.push({ sql: `UPDATE items SET status='issued', issue_date=?, hash=?, title=COALESCE(title,?), error=NULL WHERE id=?`, args: [date, a.hash, a.title, item.id] })
    } catch (e) {
      problems.push({ url: item.url, title: item.title, source: item.source, error: e.message })
      updates.push({ sql: `UPDATE items SET attempts=attempts+1, error=?, status=CASE WHEN attempts>=2 THEN 'failed' ELSE 'queued' END, issue_date=NULL WHERE id=?`, args: [e.message, item.id] })
    }
  }
  // offline: keep the last good issue rather than replace it with an empty one
  if (!articles.length && problems.length && sourceErrors.length === config.feeds.length) throw new Error(`every source failed: ${problems[0].error}`)
  const title = `kobod ${date}`, epub = await buildEpub({ date, title, articles, problems, now }), report = { articles: articles.map(({ title, url, source, kind, words }) => ({ title, url, source, kind, words })), problems }
  // publish and clear in one transaction: there is always exactly one issue to download
  await db.batch([...updates,
    { sql: 'UPDATE issues SET epub=NULL WHERE date<>?', args: [date] },
    { sql: `INSERT INTO issues (date,title,epub,articles,report,built_at) VALUES (?,?,?,?,?,?) ON CONFLICT(date) DO UPDATE SET epub=excluded.epub, articles=excluded.articles, report=excluded.report, built_at=excluded.built_at, downloaded_at=NULL`, args: [date, title, epub, articles.length, JSON.stringify(report), now.toISOString()] },
  ], 'write')
  return { date, bytes: epub.length, ...report }
}
export const current = async db => (await rows(db, 'SELECT * FROM issues WHERE epub IS NOT NULL ORDER BY date DESC LIMIT 1'))[0]
// the Kobo can't say what was opened, so an article counts as read once its issue was downloaded and a newer one replaced it
export async function read(db, before, limit = 10) {
  const past = await rows(db, 'SELECT report FROM issues WHERE date<? AND downloaded_at IS NOT NULL ORDER BY date DESC LIMIT ?', [before, limit])
  return past.flatMap(i => JSON.parse(i.report).articles).slice(0, limit)
}
