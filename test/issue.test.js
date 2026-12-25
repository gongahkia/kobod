import test from 'node:test'
import assert from 'node:assert/strict'
import { rows } from '../lib/db.js'
import { build, current, readingDay } from '../lib/issue.js'
import { canonical, find, save } from '../lib/sources.js'
import { config, tempDb, article, rss, web } from './helpers.js'

const day = d => new Date(`2026-12-${d}T06:30:00+08:00`), titles = r => r.articles.map(a => a.title), feed = 'https://feed.test/rss'
const downloaded = db => rows(db, `UPDATE issues SET downloaded_at='x' WHERE epub IS NOT NULL`)

test('reading day follows Singapore and starts at 05:00', () => {
  assert.equal(readingDay(config, new Date('2026-12-26T04:59:00+08:00')), '2026-12-25')
  assert.equal(readingDay(config, new Date('2026-12-26T05:00:00+08:00')), '2026-12-26')
})
test('canonical URLs drop tracking and unify X hosts', () => {
  assert.equal(canonical('https://A.com/p/?utm_source=x&b=2&a=1#frag'), 'https://a.com/p?a=1&b=2')
  assert.equal(canonical('https://mobile.twitter.com/u/status/1?s=20'), 'https://x.com/u/status/1')
  assert.throws(() => canonical('file:///etc/passwd')); assert.throws(() => canonical('https://user:pw@a.com/'))
})
test('each day replaces the last issue and repeats nothing', async t => {
  const db = await tempDb(t), pages = { 'https://a.com/1': article('One', 'one'), 'https://a.com/2': article('Two', 'two'), [feed]: rss([['https://a.com/1', 'One', day(24)]]) }
  assert.deepEqual(titles(await build({ db, config, get: web(pages), now: day(25) })), ['One'])
  await downloaded(db); pages[feed] = rss([['https://a.com/1', 'One', day(24)], ['https://a.com/2', 'Two', day(25)]])
  assert.deepEqual(titles(await build({ db, config, get: web(pages), now: day(26) })), ['Two'])
  assert.equal((await rows(db, 'SELECT date FROM issues WHERE epub IS NOT NULL')).length, 1)
  await downloaded(db); const empty = await build({ db, config, get: web(pages), now: day(27) })
  assert.equal(empty.articles.length, 0); assert.equal((await current(db)).date, '2026-12-27') // a quiet day still clears
})
test('saves come first, and return if nobody downloaded the issue', async t => {
  const db = await tempDb(t), get = web({ 'https://a.com/s': article('Mine', 'mine'), 'https://a.com/f': article('Feed one', 'feed'), [feed]: rss([['https://a.com/f', 'Feed one', day(24)]]) })
  await save({ db, now: day(24) }, { url: 'https://a.com/s?utm_source=x' })
  assert.deepEqual(titles(await build({ db, config, get, now: day(25) })), ['Mine', 'Feed one'])
  assert.deepEqual(titles(await build({ db, config, get, now: day(26) })), ['Mine'])
  await downloaded(db); assert.deepEqual(titles(await build({ db, config, get, now: day(27) })), [])
})
test('rebuilding today keeps its articles', async t => {
  const db = await tempDb(t), get = web({ 'https://a.com/f': article('F', 'feed'), [feed]: rss([['https://a.com/f', 'F', day(24)]]) })
  await build({ db, config, get, now: day(25) }); assert.deepEqual(titles(await build({ db, config, get, now: day(25) })), ['F'])
})
test('same text at two addresses goes out once', async t => {
  const db = await tempDb(t), get = web({ 'https://a.com/1': article('Same', 'same'), 'https://b.com/1': article('Same', 'same'), [feed]: rss([]) })
  for (const url of ['https://a.com/1', 'https://b.com/1']) await save({ db, now: day(24) }, { url })
  assert.equal((await build({ db, config, get, now: day(25) })).articles.length, 1)
})
test('a failed save is reported, tried three times, then given up', async t => {
  const db = await tempDb(t), get = web({ [feed]: rss([]) }); await save({ db, now: day(20) }, { url: 'https://a.com/gone' })
  for (const d of [21, 22, 23]) assert.match((await build({ db, config, get, now: day(d) })).problems[0].error, /404/)
  assert.equal((await rows(db, 'SELECT status FROM items'))[0].status, 'failed')
  assert.equal((await build({ db, config, get, now: day(24) })).problems.length, 0)
})
test('offline keeps the last good issue', async t => {
  const db = await tempDb(t), pages = { 'https://a.com/f': article('F', 'feed'), [feed]: rss([['https://a.com/f', 'F', day(24)]]) }
  await build({ db, config, get: web(pages), now: day(25) })
  await assert.rejects(build({ db, config, get: web({}), now: day(26) }), /every source failed/); assert.equal((await current(db)).date, '2026-12-25')
})
test('picks lead, one feed cannot fill the issue, and picks may exceed the feed limit', async t => {
  const db = await tempDb(t), urls = [1, 2, 3, 4].map(n => `https://a.com/${n}`), pages = { [feed]: rss(urls.map((u, n) => [u, `T${n + 1}`, day(24) - n * 1000])) }
  urls.forEach((u, n) => { pages[u] = article(`T${n + 1}`, `seed${'abcd'[n]}`) })
  assert.deepEqual(titles(await build({ db, config, get: web(pages), now: day(25) })), ['T1', 'T2'])
  const ids = (await rows(db, 'SELECT id FROM items ORDER BY title DESC')).map(r => Number(r.id))
  assert.deepEqual(titles(await build({ db, config, get: web(pages), now: day(26), picks: ids.slice(0, 2) })), ['T4', 'T3'])
})
test('an undated index page only offers its top link the first time', async t => {
  const c = { ...config, feeds: [{ name: 'Idx', index: 'https://i.test/blog', match: '^/blog/[^/]+$' }] }, db = await tempDb(t), list = p => p.map(x => `<a href="/blog/${x}"><h3>${x}</h3></a>`).join('')
  const pages = { 'https://i.test/blog': list(['b', 'a']) }; for (const x of 'abc') pages[`https://i.test/blog/${x}`] = article(x, `seed${x}`)
  assert.deepEqual(titles(await build({ db, config: c, get: web(pages), now: day(25) })), ['b'])
  await downloaded(db); pages['https://i.test/blog'] = list(['c', 'b', 'a'])
  assert.deepEqual(titles(await build({ db, config: c, get: web(pages), now: day(26) })), ['c'])
})
test('finds compete like feed posts and never push out saves', async t => {
  const c = { ...config, maxArticles: 2, feeds: [{ name: 'Feed', rss: feed }] }, db = await tempDb(t), body = s => `<h2>Part</h2><p>${s.repeat(200)}</p>`, get = web({ 'https://a.com/s': article('Mine', 'mine'), [feed]: rss([]) }), ids = []
  for (const n of [1, 2, 3]) ids.push(Number((await find({ db, now: day(24) }, { url: `https://x.com/u/status/${n}`, title: `X${n}`, content: body(`${'abc'[n - 1]} `), source: 'X' })).id))
  await save({ db, now: day(25) }, { url: 'https://a.com/s' })
  const r = await build({ db, config: c, get, now: day(25), picks: [ids[2]] }); assert.deepEqual(titles(r), ['Mine', 'X3']); assert.equal(r.articles[1].source, 'X')
  assert.equal((await find({ db, now: day(26) }, { url: 'https://twitter.com/u/status/3?s=20', source: 'X' })).status, 'issued') // the agent sees it already went out
  await downloaded(db); assert.deepEqual(titles(await build({ db, config: c, get, now: day(26) })).sort(), ['X1', 'X2'])
})
test('saving something the agent found makes it a save', async t => {
  const db = await tempDb(t), url = 'https://x.com/u/status/9'
  await find({ db, now: day(24) }, { url, title: 'T', content: '<p>Long text</p>', source: 'X' }); await save({ db, now: day(24) }, { url })
  assert.deepEqual({ ...(await rows(db, 'SELECT kind, content FROM items'))[0] }, { kind: 'save', content: '<p>Long text</p>' })
})
