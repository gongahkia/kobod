import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { EpubCheck } from '@likecoin/epubcheck-ts'
import { unzipSync, strFromU8 } from 'fflate'
import { buildEpub } from '../lib/epub.js'
import { extract, liftByline } from '../lib/extract.js'
import { fragment } from '../lib/net.js'
import { article, png, prose, web } from './helpers.js'

const nasty = `<script>alert(1)</script><p onclick="x()">Text & <b>bold</b> <a href="javascript:alert(1)">bad</a> <a href="/rel">good</a><div>block in p</div></p><h2><p>odd heading</p></h2><li>stray</li>
  <ul>text<li>one</li></ul><table><tr><td colspan="2" style="x">cell</td></tr></table><pre><code>if (a &lt; b) {\n  go()\n}</code></pre><img src="/ok.png" alt="A &quot;chart&quot;"><img src="/ok.png"><img src="/dot.png"><img src="/gone.png" alt="missing"><iframe src="https://evil.test"></iframe>\u0007`
const get = async () => web({ 'https://a.com/x': article('Title <&>', 'body', nasty), 'https://a.com/ok.png': await png(2000, 1000), 'https://a.com/dot.png': await png(1, 1) })

test('hostile HTML becomes a valid EPUB with images and without scripts', async () => {
  const a = await extract({ url: 'https://a.com/x' }, await get()), epub = await buildEpub({ date: '2026-12-25', title: 'kobod 2026-12-25', articles: [{ ...a, url: 'https://a.com/x', source: 'S & <Co>', kind: 'save' }], problems: [{ source: 'Feed', error: 'HTTP 500 <x>' }, { url: 'https://b.com/?a=1&b=2', error: 'gone' }] })
  const files = unzipSync(epub), html = strFromU8(files['OEBPS/a1.xhtml'])
  assert.equal(epub.subarray(30, 58).toString(), 'mimetypeapplication/epub+zip')
  assert.doesNotMatch(html, /script|onclick|javascript:|iframe|style=/); assert.match(html, /href="https:\/\/a\.com\/rel"/); assert.match(html, /a &lt; b\) \{\n {2}go/); assert.match(html, /Image not included: missing/)
  assert.equal(Object.keys(files).filter(f => f.endsWith('.jpg')).length, 1)
  assert.match(strFromU8(files['OEBPS/content.opf']), /href="cover\.png"[^>]*properties="cover-image"/)
  assert.match(html, /<h1><a href="https:\/\/a\.com\/x">Title &lt;&amp;&gt;<\/a><\/h1><p class="meta">S &amp; &lt;Co&gt;, \d+ min<\/p><div>/)
  assert.equal((await sharp(Buffer.from(files[Object.keys(files).find(f => f.endsWith('.jpg'))])).metadata()).channels, 1) // monochrome
  const r = await EpubCheck.validate(epub); assert.deepEqual(r.messages.filter(m => /error|fatal/i.test(m.severity)), [])
})
test('an empty issue is still a valid EPUB', async () => {
  const r = await EpubCheck.validate(await buildEpub({ date: '2026-12-25', title: 'k', articles: [], problems: [] })); assert.equal(r.valid, true)
})
test('X posts: agent text is used, a cut-off post is refused, a linked article is followed', async () => {
  const url = 'https://x.com/u/status/1', o = html => JSON.stringify({ author_name: 'U', html: `<blockquote><p>${html}</p></blockquote>` }), at = `https://publish.twitter.com/oembed?omit_script=1&dnt=true&url=${encodeURIComponent(url)}`
  assert.equal((await extract({ url, title: 'T', content: `<p>${prose('full')}</p>` }, web({}))).title, 'T')
  await assert.rejects(extract({ url }, web({ [at]: o(`${prose('cut', 40)}… <a href="https://t.co/a">pic.twitter.com/a</a>`) })), /only shows part/)
  const linked = await extract({ url }, web({ [at]: o('Read this <a href="https://t.co/b">https://t.co/b</a>'), 'https://t.co/b': '<META http-equiv="refresh" content="0;URL=https://a.com/z">', 'https://a.com/z': article('Linked', 'linked') }))
  assert.equal(linked.title, 'Linked'); assert.equal(linked.site, 'a.com')
})
test('figures in "media" wrappers survive, and label-only graphics become text', async () => {
  const fig = '<div class="media-column"><div class="sponsor"><figure class="ad-media"><img src="/chart.png" alt="Chart"><figcaption>Caption</figcaption></figure></div></div>', cell = '<table><tr><th>Speed</th><td><span role="img" aria-label="Limited"></span></td></tr></table>'
  const a = await extract({ url: 'https://a.com/x' }, web({ 'https://a.com/x': article('T', 'body', `${fig}${cell}<svg role="img" aria-label="A tilted axis"><path d="M0 0"/></svg>`), 'https://a.com/chart.png': await png() }))
  assert.equal(a.images.length, 1); assert.match(a.html, /Caption/); assert.match(a.html, /<td><em>Limited<\/em><\/td>/); assert.match(a.html, /Graphic not included: A tilted axis/)
})
test('an author and date line is set properly, and ordinary openings are left alone', () => {
  const lift = (html, by) => { const b = fragment(html); return [liftByline(b, by), b.textContent.trim()] }
  assert.deepEqual(lift('<header><p><span>By <!-- -->The Team</span><span><time datetime="2026-12-16T09:00:00-08:00">2026.12.16</time></span></p></header><p>Body</p>', 'The Team'), ['The Team, 16 December 2026', 'Body'])
  assert.deepEqual(lift('<p>21st December 2026</p><p>Body</p>', 'Someone'), ['21 December 2026', 'Body']); assert.deepEqual(lift('<p>Dec 3, 2026</p><p>Body</p>'), ['3 December 2026', 'Body'])
  assert.deepEqual(lift('<p>October 2023</p><p>Body</p>'), ['October 2023', 'Body'])
  for (const p of ['Released on 3 May 2026.', 'Hello there', 'Ana wrote this']) assert.deepEqual(lift(`<p>${p}</p>`, 'Ana'), ['', p])
})
