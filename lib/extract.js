import crypto from 'node:crypto'
import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import sharp from 'sharp'
import { fragment } from './net.js'

sharp.concurrency(1); sharp.cache(false) // Render free has 512 MB
const KEEP = new Set('p br hr h2 h3 h4 h5 h6 ul ol li dl dt dd blockquote pre code em strong b i u s sub sup small mark kbd samp var cite q a img figure figcaption table thead tbody tfoot tr th td div'.split(' '))
const DROP = new Set('script style noscript iframe object embed svg math form input button select textarea video audio canvas template head title link meta source nav'.split(' '))
const BLOCK = new Set('p h2 h3 h4 h5 h6 ul ol dl blockquote pre figure table div hr'.split(' ')), VOID = new Set(['br', 'hr', 'img'])
const PHRASING_ONLY = new Set('p h2 h3 h4 h5 h6 pre dt'.split(' '))
export const esc = s => String(s ?? '').replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const words = s => (s.match(/[\p{L}\p{N}]+/gu) || []).length

// rewrites untrusted HTML as well-formed XHTML using only the tags in KEEP
export function toXhtml(root, base, images = []) {
  const walk = (node, parent, depth) => {
    if (node.nodeType === 3) return /^(ul|ol|dl|table|thead|tbody|tfoot|tr)$/.test(parent) ? '' : esc(node.textContent)
    if (node.nodeType !== 1 || depth > 200) return ''
    let tag = node.localName.toLowerCase()
    if (DROP.has(tag)) return ''
    if (tag === 'h1') tag = 'h2'
    if (tag === 'img') {
      const src = node.getAttribute('src') || node.getAttribute('data-src') || (node.getAttribute('srcset') || '').trim().split(/\s+/)[0]
      let u; try { u = new URL(src, base) } catch { return '' }
      if (!src || !/^https?:$/.test(u.protocol)) return ''
      images.push(u.href)
      return `<img src="kobod-image-${images.length - 1}" alt="${esc(node.getAttribute('alt'))}"/>`
    }
    const inPhrasing = PHRASING_ONLY.has(parent)
    const unwrap = !KEEP.has(tag) || (inPhrasing && BLOCK.has(tag)) || (tag === 'a' && parent === 'a')
      || (tag === 'li' && !/^(ul|ol)$/.test(parent)) || (/^d[td]$/.test(tag) && parent !== 'dl') || (tag === 'figcaption' && parent !== 'figure')
      || (tag === 'tr' && !/^(table|thead|tbody|tfoot)$/.test(parent)) || (/^t[dh]$/.test(tag) && parent !== 'tr') || (/^(thead|tbody|tfoot)$/.test(tag) && parent !== 'table')
    const inner = [...node.childNodes].map(c => walk(c, unwrap ? parent : tag, depth + 1)).join('')
    if (unwrap) return inPhrasing && BLOCK.has(tag) ? `${inner}${parent === 'pre' ? '\n' : ' '}` : inner
    if (VOID.has(tag)) return `<${tag}/>`
    if (!inner.trim() && !/^t[dh]$/.test(tag)) return tag === 'code' || tag === 'pre' ? '' : inner
    let attrs = ''
    if (tag === 'a') { try { const u = new URL(node.getAttribute('href'), base); if (/^https?:$/.test(u.protocol)) attrs = ` href="${esc(u.href)}"` } catch { /* a dead link keeps its text */ } }
    if (/^t[dh]$/.test(tag)) for (const k of ['colspan', 'rowspan']) if (/^[1-9]\d?$/.test(node.getAttribute(k) || '')) attrs += ` ${k}="${node.getAttribute(k)}"`
    return `<${tag}${attrs}>${inner}</${tag}>`
  }
  return [...root.childNodes].map(n => walk(n, 'div', 0)).join('')
}

async function embed(html, urls, get) {
  const images = []; let budget = 6e6
  for (const [n, url] of urls.entries()) {
    const re = new RegExp(`<img src="kobod-image-${n}" alt="([^"]*)"/>`), seen = images.find(i => i.url === url)
    if (seen) { html = html.replace(re, (_, alt) => `<img src="${seen.name}" alt="${alt}"/>`); continue }
    try {
      if (images.length >= 25 || budget <= 0) throw new Error('image budget spent')
      const { data, info } = await sharp((await get(url, { accept: 'image/png,image/jpeg,image/*;q=0.8' })).body, { limitInputPixels: 4e7 }).rotate().resize({ width: 1072, height: 1448, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).toColourspace('b-w').jpeg({ quality: 78 }).toBuffer({ resolveWithObject: true })
      if (info.width < 48 || info.height < 48) { html = html.replace(re, ''); continue } // icons and tracking pixels
      const name = `${crypto.createHash('sha1').update(url).digest('hex').slice(0, 16)}.jpg`
      budget -= data.length; images.push({ url, name, data }); html = html.replace(re, (_, alt) => `<img src="${name}" alt="${alt}"/>`)
    } catch { html = html.replace(re, (_, alt) => `<em>[Image not included${alt ? `: ${alt}` : ''}]</em>`) }
  }
  return { html, images }
}

async function finish({ title, site, body, base, url, min = 80 }, get) {
  const urls = [], xhtml = toXhtml(body, base, urls), text = body.textContent.replace(/\s+/g, ' ').trim(), count = words(text)
  if (count < min) throw new Error(`only ${count} words extracted`)
  return { title: title?.trim() || url, site: site?.trim() || new URL(base).hostname.replace(/^www\./, ''), words: count, hash: crypto.createHash('sha256').update(text.toLowerCase()).digest('hex'), ...await embed(xhtml, urls, get) }
}

// some blogs open with an author and date that only their own styling separates: lift that line out and set it properly
const DATE = /\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b|\b(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(?:\d{1,2}(?:st|nd|rd|th)?,?\s+)?\d{4}\b/i
const spaced = n => n.nodeType === 3 ? n.textContent : [...n.childNodes].map(spaced).join(' ') // neighbouring elements often have no space between them
export function liftByline(body, byline = '') {
  const squash = t => t.replace(/\s+/g, ' ').trim(), first = [...body.querySelectorAll('header,address,p,time')].find(e => squash(e.textContent)), text = first ? squash(spaced(first)) : ''
  if (!text || text.length > 100 || !squash(spaced(body)).startsWith(text)) return ''
  const name = squash(byline).replace(/^by\s+/i, ''), printed = DATE.exec(text)?.[0], named = !!name && text.includes(name)
  if (!printed && !named || /[\p{L}\p{N}]/u.test(text.replace(name, ' ').replace(printed || '', ' ').replace(/\b(by|published|posted|on)\b/gi, ' '))) return ''
  const iso = /^\d{4}-\d{2}-\d{2}/.exec(first.querySelector('time[datetime]')?.getAttribute('datetime') || '')?.[0] || printed?.replace(/(\d)(st|nd|rd|th)\b/i, '$1').replace(/^(\d{4})[./](\d{1,2})[./](\d{1,2})$/, (_, y, m, d) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`)
  const when = iso ? new Date(/^\d{4}-/.test(iso) ? iso : `${iso} UTC`) : null, date = when && !Number.isNaN(+when) && /\d.*\d{4}|^\d{4}-/.test(iso) ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(when) : printed
  first.remove()
  return [named && name, date].filter(Boolean).join(', ')
}

async function page(url, get) {
  const res = await get(url, { accept: 'text/html,application/xhtml+xml' })
  if (!/html/i.test(res.type)) throw new Error(`not a web page (${res.type || 'no content type'})`)
  const { document } = parseHTML(res.text())
  for (const img of document.querySelectorAll('img')) { // lazy images keep the real address elsewhere
    const lazy = img.getAttribute('data-src') || img.getAttribute('data-original')
    if (lazy) img.setAttribute('src', lazy)
  }
  for (const fig of document.querySelectorAll('figure')) { // Readability drops figures whose wrappers have names like "media-column"
    fig.removeAttribute('class'); fig.removeAttribute('id')
    while (fig.parentNode?.localName === 'div' && fig.parentNode.children.length === 1 && fig.parentNode.textContent.trim() === fig.textContent.trim()) fig.parentNode.replaceWith(fig)
  }
  for (const el of document.querySelectorAll('[role="img"][aria-label]')) { // drawn with CSS or SVG: keep at least the label
    if (el.localName === 'img' || (el.localName !== 'svg' && el.textContent.trim())) continue
    const label = document.createElement('em'), text = el.getAttribute('aria-label')
    label.textContent = el.closest('td,th') ? text : `[Graphic not included: ${text}]`; el.replaceWith(label)
  }
  const a = new Readability(document, { maxElemsToParse: 60_000 }).parse()
  if (!a) throw new Error('no article text found')
  const body = fragment(a.content), by = liftByline(body, a.byline || '')
  return { ...await finish({ title: a.title, site: a.siteName, body, base: res.url, url }, get), by }
}

// X shows signed-out servers nothing, so use its public embed: short posts in full, long ones cut off, Articles as a link only
async function xPost(url, get) {
  const o = JSON.parse((await get(`https://publish.twitter.com/oembed?omit_script=1&dnt=true&url=${encodeURIComponent(url)}`)).text())
  const post = fragment(o.html).querySelector('blockquote p')
  const links = [...post.querySelectorAll('a')].filter(a => /^https:\/\/t\.co\//.test(a.getAttribute('href') || '') && !/^pic\./.test(a.textContent))
  for (const a of links) {
    const target = await get(a.getAttribute('href')).then(r => /http-equiv=["']?refresh["']?[^>]*url=([^"'>]+)/i.exec(r.text())?.[1] || r.url).catch(() => null)
    if (!target || /^https?:\/\/([\w-]+\.)?(x|twitter|t)\.(com|co)\//.test(target)) continue
    const linked = await page(target, get).catch(() => null)
    if (linked) return linked
  }
  if (/…\s*(pic\.\S+)?\s*$/.test(post.textContent) || words(post.textContent) < 15) throw new Error('X only shows part of this post: have the agent send its text as "content"')
  return finish({ title: `${o.author_name} on X`, site: 'X', body: post, base: url, url, min: 1 }, get)
}

export async function extract(item, get) {
  if (item.content) return finish({ title: item.title, body: fragment(item.content), base: item.url, url: item.url, min: 1 }, get)
  return new URL(item.url).hostname === 'x.com' ? xPost(item.url, get) : page(item.url, get)
}
