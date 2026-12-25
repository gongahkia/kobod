import Parser from 'rss-parser'
import { parseHTML } from 'linkedom'
import { rows } from './db.js'
import { fragment } from './net.js'

const parser = new Parser()
const TRACKING = /^(utm_\w+|fbclid|gclid|mc_[ce]id|ref|ref_src|ref_url|igshid|si)$/i

export function canonical(raw) {
  const u = new URL(raw.trim())
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error('only plain http(s) URLs')
  u.hash = ''; u.hostname = u.hostname.replace(/^(www|mobile|m)\.(x|twitter)\.com$/, '$2.com').replace(/^twitter\.com$/, 'x.com')
  if (u.hostname === 'x.com') u.search = ''
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k)
  u.searchParams.sort()
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '')
  return u.href
}
const plain = html => fragment(html).textContent.replace(/\s+/g, ' ').trim().slice(0, 400)

async function read(feed, get) {
  if (feed.rss) return (await parser.parseString((await get(feed.rss)).text())).items.filter(i => i.link).map(i => ({ url: new URL(i.link, feed.rss).href, title: plain(i.title), excerpt: plain(i.contentSnippet || i.summary || i.content), published: i.isoDate }))
  const res = await get(feed.index), { document } = parseHTML(res.text()), re = new RegExp(feed.match), found = new Map()
  for (const a of document.querySelectorAll('a[href]')) {
    let u; try { u = new URL(a.getAttribute('href'), res.url) } catch { continue }
    if (u.origin !== new URL(res.url).origin || !re.test(u.pathname) || found.has(u.pathname)) continue
    const title = a.querySelector('h1,h2,h3,h4')?.textContent || a.getAttribute('aria-label') || ''
    found.set(u.pathname, { url: u.origin + u.pathname, title: title.replace(/\s+/g, ' ').trim() })
  }
  if (!found.size) throw new Error('no links matched: has the page layout changed?')
  return [...found.values()]
}

// adds new feed items to the queue and returns the sources that failed
export async function collect({ db, config, get, now = new Date() }) {
  const errors = [], stamp = now.toISOString(), cutoff = new Date(now - config.feedDays * 864e5).toISOString()
  await Promise.all(config.feeds.map(async feed => {
    try {
      const items = await read(feed, get), known = (await rows(db, 'SELECT 1 FROM sources WHERE name=?', [feed.name])).length
      const insert = items.flatMap((i, n) => {
        if (i.published && i.published < cutoff) return []
        const baseline = !i.published && !known && n > 0 // undated index: on first sight, only the top link counts as new
        let url; try { url = canonical(i.url) } catch { return [] }
        return [{ sql: `INSERT INTO items (url,title,source,kind,excerpt,status,published_at,added_at) VALUES (?,?,?,'feed',?,?,?,?) ON CONFLICT(url) DO NOTHING`, args: [url, i.title || null, feed.name, i.excerpt || null, baseline ? 'expired' : 'queued', i.published || stamp, stamp] }]
      })
      await db.batch([...insert, { sql: 'INSERT INTO sources VALUES (?,?) ON CONFLICT(name) DO UPDATE SET seen_at=excluded.seen_at', args: [feed.name, stamp] }], 'write')
    } catch (e) { errors.push({ source: feed.name, error: e.message }) }
  }))
  await rows(db, `UPDATE items SET status='expired' WHERE kind='feed' AND status='queued' AND published_at < ?`, [cutoff])
  return errors
}

// a save outranks a feed: it revives an expired, failed or duplicate item, but one that already went out stays out
export async function save({ db, now = new Date() }, { url, title, note, content }) {
  const u = canonical(url)
  await rows(db, `INSERT INTO items (url,title,source,kind,note,content,added_at,published_at) VALUES (?,?,'Saved','save',?,?,?,?)
    ON CONFLICT(url) DO UPDATE SET title=COALESCE(excluded.title,title), note=COALESCE(excluded.note,note), content=COALESCE(excluded.content,content),
      attempts=CASE WHEN status='issued' THEN attempts ELSE 0 END, status=CASE WHEN status='issued' THEN status ELSE 'queued' END, kind='save'`,
  [u, title || null, note || null, content || null, now.toISOString(), now.toISOString()])
  return (await rows(db, 'SELECT id,url,title,status,issue_date FROM items WHERE url=?', [u]))[0]
}

// something the agent came across: competes like a feed post, so it never pushes out the user's own saves
export async function find({ db, now = new Date() }, { url, title, note, content, source }) {
  const u = canonical(url), stamp = now.toISOString(), name = plain(source).slice(0, 40) || 'Found'
  await rows(db, `INSERT INTO items (url,title,source,kind,note,content,excerpt,added_at,published_at) VALUES (?,?,?,'feed',?,?,?,?,?)
    ON CONFLICT(url) DO UPDATE SET note=COALESCE(note,excluded.note), content=COALESCE(content,excluded.content), title=COALESCE(title,excluded.title)
    WHERE status='queued'`, [u, title || null, name, note || null, content || null, content ? plain(content) : null, stamp, stamp])
  return (await rows(db, 'SELECT id,url,title,status,issue_date FROM items WHERE url=?', [u]))[0]
}
