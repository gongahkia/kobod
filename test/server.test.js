import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createApp } from '../server.js'
import { get as realGet, isPublic } from '../lib/net.js'
import { config, tempDb, article, rss, web } from './helpers.js'

const agentKey = 'agent-key-for-tests-only-1234', readerKey = 'reader-tests', auth = { authorization: `Bearer ${agentKey}`, 'content-type': 'application/json' }
async function serve(t, pages, opts = {}) {
  let now = new Date('2026-12-25T06:30:00+08:00')
  const app = createApp({ db: await tempDb(t), config, agentKey, readerKey, get: web(pages), clock: () => now, ...opts }), s = http.createServer(app)
  await new Promise(r => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); s.close() })
  const base = `http://127.0.0.1:${s.address().port}`
  return { app, setNow: d => { now = new Date(d) }, req: (p, o) => fetch(base + p, o), post: (p, b) => fetch(base + p, { method: 'POST', headers: auth, body: JSON.stringify(b) }) }
}
const pages = { 'https://a.com/f': article('Feed <b>', 'feed'), 'https://a.com/s': article('Mine', 'mine'), 'https://feed.test/rss': rss([['https://a.com/f', 'Feed one', '2026-12-24']]) }

test('keys are required', async t => {
  const { req } = await serve(t, pages)
  assert.equal((await req('/api/status')).status, 401); assert.equal((await req('/api/status', { headers: { authorization: 'Bearer nope' } })).status, 401)
  assert.equal((await req('/k/wrong')).status, 404); assert.equal((await req('/k/wrong/kobod.epub')).status, 404)
  assert.throws(() => createApp({ agentKey: '', readerKey }), /AGENT_KEY/)
})
test('agent flow: save, look, build, download, then no needless rebuild', async t => {
  const { app, req, post } = await serve(t, pages)
  const saved = await (await post('/api/items', { items: [{ url: 'https://a.com/s' }, { url: 'nonsense' }, { url: 'https://a.com/q', content: 5 }] })).json()
  assert.equal(saved.items[0].status, 'queued'); assert.ok(saved.items[1].error); assert.match(saved.items[2].error, /content must be text/)
  const c = await (await req('/api/candidates', { headers: auth })).json(); assert.equal(c.saves.length, 1); assert.equal(c.feeds[0].title, 'Feed one')
  assert.equal((await post('/api/build', { picks: [c.feeds[0].id] })).status, 202); await app.idle()
  const s = await (await req('/api/status', { headers: auth })).json(); assert.equal(s.issue.articles.length, 2); assert.equal(s.issue.downloadedAt, null)
  const e = await req(`/k/${readerKey}/kobod.epub`); assert.equal(e.headers.get('content-type'), 'application/epub+zip'); assert.equal(Buffer.from(await e.arrayBuffer()).subarray(0, 2).toString(), 'PK')
  await new Promise(r => setTimeout(r, 100)); assert.ok((await (await req('/api/status', { headers: auth })).json()).issue.downloadedAt)
  assert.equal((await post('/api/build', {})).status, 409); assert.equal((await post('/api/build', { force: true })).status, 202); await app.idle()
})
test('opening the page builds the issue when no agent did, once a day', async t => {
  const { app, req, setNow } = await serve(t, pages)
  assert.match(await (await req(`/k/${readerKey}`)).text(), /Making today's issue/); await app.idle()
  assert.match(await (await req(`/k/${readerKey}`)).text(), /Friday, 25 December 2026[\s\S]*>Download</); assert.equal(app.idle(), null)
  setNow('2026-12-26T06:30:00+08:00'); assert.match(await (await req(`/k/${readerKey}`)).text(), /Making today's issue/); await app.idle()
})
test('a failed build says so and does not loop', async t => {
  const { app, req } = await serve(t, {}); await req(`/k/${readerKey}`); await app.idle()
  assert.match(await (await req(`/k/${readerKey}`)).text(), /couldn't be made: every source failed/); assert.equal(app.idle(), null)
})
test('the page has three groups, and yesterday counts as read only if it was downloaded', async t => {
  const live = { ...pages, 'https://a.com/new': article('Newer', 'newer') }, { app, req, post, setNow } = await serve(t, live), open = async () => { await req(`/k/${readerKey}`); await app.idle(); return (await req(`/k/${readerKey}`)).text() }
  await post('/api/items', { url: 'https://a.com/s' }); let html = await open()
  assert.match(html, /Friday, 25 December 2026[\s\S]*Saved by you[\s\S]*Mine[\s\S]*Found for you[\s\S]*Feed one/); assert.doesNotMatch(html, />Read<|<form|<img|https?:/)
  await (await req(`/k/${readerKey}/kobod.epub`)).arrayBuffer(); await new Promise(r => setTimeout(r, 100))
  live['https://feed.test/rss'] = rss([['https://a.com/new', 'Newer', '2026-12-25']]); setNow('2026-12-26T06:30:00+08:00'); html = await open()
  assert.match(html, /Found for you[\s\S]*Newer[\s\S]*>Read<[\s\S]*Mine[\s\S]*Feed one/); assert.doesNotMatch(html, /Saved by you/)
  live['https://feed.test/rss'] = rss([]); setNow('2026-12-27T06:30:00+08:00'); assert.doesNotMatch(await open(), /Newer/) // never downloaded, so not read
})
test('the fetcher refuses private addresses, also through a hostname', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1']) assert.equal(isPublic(ip), false, ip)
  assert.equal(isPublic('1.1.1.1'), true); assert.equal(isPublic('2606:4700:4700::1111'), true)
  for (const u of ['http://127.0.0.1:8080/', 'http://[::1]:8080/', 'http://localhost:8080/', 'http://2130706433/']) await assert.rejects(realGet(u), /blocked address/, u)
  await assert.rejects(realGet('file:///etc/passwd'), /unsupported scheme/)
})
test('X browsing is off unless switched on, and the agent guide says which', async t => {
  const found = ['https://x.com/u/status/1', 'https://mobile.twitter.com/u/status/2', 'https://X.com/u/status/3'].map(url => ({ url, found: true, source: 'X', content: '<p>Text</p>' }))
  const off = await serve(t, pages), on = await serve(t, pages, { xBrowsing: true }), send = async (s, items) => (await (await s.post('/api/items', { items })).json()).items
  assert.ok((await send(off, found)).every(i => /X browsing is off/.test(i.error))); assert.ok((await send(on, found)).every(i => i.status === 'queued'))
  assert.equal((await send(off, [{ url: 'https://x.com/u/status/1' }]))[0].status, 'queued') // the user's own X links still work
  assert.equal((await send(off, [{ url: 'https://netflix.com/x', found: true }]))[0].status, 'queued')
  const guide = async s => (await s.req('/agent.md')).text(); assert.match(await guide(off), /Browsing X is off/); assert.match(await guide(on), /Browsing X is on/); for (const s of [off, on]) assert.doesNotMatch(await guide(s), /\{\{X\}\}/)
})
