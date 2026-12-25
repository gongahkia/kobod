import crypto from 'node:crypto'
import { zipSync, strToU8 } from 'fflate'
import { esc } from './extract.js'
import { cover, fontFile, longDate } from './plate.js'

// headings use the embedded face; body text is left to whatever font and size the reader has set on the Kobo
const CSS = `@font-face{font-family:"EB Garamond";src:url(garamond.woff)}
h1,h2,h3,h4,.contents,.meta{font-family:"EB Garamond",Georgia,serif;font-weight:normal}body{line-height:1.45}
h1{font-size:1.9em;line-height:1.12;margin:1.2em 0 .35em;text-align:left}h2{font-size:1.45em}h3{font-size:1.2em}h4{font-size:1.05em}h2,h3,h4{line-height:1.2;margin:1.5em 0 .4em;text-align:left}p{margin:0 0 .8em}a{color:#000}
img{max-width:100%;height:auto}figure{margin:1.4em 0;text-align:center}figcaption{font-size:.8em;line-height:1.35;margin-top:.5em;color:#444}.meta{color:#444;margin:0 0 2em}.meta a{color:#444}.note{font-style:italic;margin-bottom:1.6em}
pre{text-align:left;font-size:.72em;white-space:pre-wrap;word-wrap:break-word;border-top:1px solid #777;border-bottom:1px solid #777;padding:.7em 0}code{font-family:monospace}blockquote{margin:1.2em 0 1.2em 1.4em;font-style:italic}
table{border-collapse:collapse;font-size:.8em;width:100%}td,th{border-bottom:1px solid #999;padding:.35em .5em .35em 0;vertical-align:top;text-align:left}
.contents{font-size:1.1em;margin-top:1.6em}.contents td{border:0;padding:0 0 .8em;line-height:1.2}.contents a{color:#000;text-decoration:none}.contents .n{text-align:right;white-space:nowrap;padding-left:1.2em}.contents .group{color:#444;padding-top:.7em}.cover{margin:0;padding:0;text-align:center}.cover img{height:100%}`
const doc = (title, body, attrs = '') => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en"><head><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body${attrs}>${body}</body></html>`
export const minutes = n => Math.max(1, Math.round(n / 230))

export const count = n => n === 1 ? '1 article' : `${n} articles`
export const spell = n => n < 55 ? `${n} minute${n === 1 ? '' : 's'}` : `about ${n < 75 ? '1 hour' : `${String(Math.round(n / 30) / 2).replace('.5', '½')} hours`}`
// the user's own saves and everything else, labelled only when an issue has both
export const groups = list => { const mine = list.filter(a => a.kind === 'save'), rest = list.filter(a => a.kind !== 'save'); return mine.length && rest.length ? [['Saved by you', mine], ['Found for you', rest]] : [['', list]] }

export async function buildEpub({ date, title, intro, articles, problems, now = new Date() }) {
  const files = {}, chapters = [], images = new Map(), id = `urn:uuid:${crypto.createHash('md5').update(`kobod-${date}`).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')}`
  const { day, weekday, month } = longDate(date), total = articles.reduce((n, a) => n + minutes(a.words), 0)
  const add = (name, label, body, attrs) => { files[`OEBPS/${name}`] = doc(label, body, attrs); chapters.push({ name, label }) }
  add('cover.xhtml', 'Cover', `<div><img src="cover.png" alt="${esc(`${weekday} ${day} ${month}`)}"/></div>`, ' class="cover"')
  add('front.xhtml', 'Contents', `<h1>${esc(`${weekday}, ${day} ${month.split(' ')[0]}`)}</h1><p class="meta">${articles.length ? `${count(articles.length)}, ${spell(total)}` : 'Nothing new to read today.'}</p>${intro ? intro.split(/\n{2,}/).map(p => `<p>${esc(p)}</p>`).join('') : ''}`
    + (articles.length ? `<table class="contents">${groups(articles).map(([label, list]) => `${label ? `<tr><td class="group" colspan="2">${label}</td></tr>` : ''}${list.map(a => `<tr><td><a href="a${articles.indexOf(a) + 1}.xhtml">${esc(a.title)}</a></td><td class="n">${minutes(a.words)} min</td></tr>`).join('')}`).join('')}</table>` : ''))
  articles.forEach((a, i) => {
    for (const img of a.images) images.set(img.name, img.data)
    add(`a${i + 1}.xhtml`, a.title, `<h1>${esc(a.title)}</h1><p class="meta">${esc([a.byline, a.source === 'Saved' ? '' : a.source, `${minutes(a.words)} min`].filter((v, n, all) => v && all.indexOf(v) === n).join(', '))}<br/><a href="${esc(a.url)}">${esc(new URL(a.url).hostname)}</a></p>${a.via ? `<p class="note">${esc(a.via)}</p>` : ''}${a.note ? `<p class="note">${esc(a.note)}</p>` : ''}<div>${a.html}</div>`)
  })
  if (problems.length) add('problems.xhtml', 'Not included', `<h1>Not included</h1><p>These couldn't be fetched for this issue.</p><ul>${problems.map(p => `<li>${p.url ? `<a href="${esc(p.url)}">${esc(p.title || p.url)}</a>` : esc(p.source)}<br/><span class="meta">${esc(p.error)}</span></li>`).join('')}</ul>`)
  images.set('cover.png', await cover(date))
  files['OEBPS/nav.xhtml'] = doc('Contents', `<nav epub:type="toc"><h1>Contents</h1><ol>${chapters.map(c => `<li><a href="${c.name}">${esc(c.label)}</a></li>`).join('')}</ol></nav>`)
  files['OEBPS/toc.ncx'] = `<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${id}"/></head><docTitle><text>${esc(title)}</text></docTitle><navMap>${chapters.map((c, i) => `<navPoint id="n${i}" playOrder="${i + 1}"><navLabel><text>${esc(c.label)}</text></navLabel><content src="${c.name}"/></navPoint>`).join('')}</navMap></ncx>`
  files['OEBPS/style.css'] = CSS
  files['META-INF/container.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`
  files['OEBPS/content.opf'] = `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${esc(title)}</dc:title><dc:creator>kobod</dc:creator><dc:language>en</dc:language><dc:date>${date}</dc:date><meta name="cover" content="icover"/><meta property="dcterms:modified">${now.toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/><item id="font" href="garamond.woff" media-type="font/woff"/>${chapters.map((c, i) => `<item id="c${i}" href="${c.name}" media-type="application/xhtml+xml"/>`).join('')}${[...images.keys()].map(n => `<item id="i${n.slice(0, -4)}" href="${n}" ${n === 'cover.png' ? 'media-type="image/png" properties="cover-image"' : 'media-type="image/jpeg"'}/>`).join('')}</manifest><spine toc="ncx">${chapters.map((_, i) => `<itemref idref="c${i}"/>`).join('')}</spine></package>`
  const zip = { mimetype: [strToU8('application/epub+zip'), { level: 0 }] } // must come first, uncompressed
  for (const [name, text] of Object.entries(files)) zip[name] = strToU8(text)
  for (const [name, data] of images) zip[`OEBPS/${name}`] = [new Uint8Array(data), { level: 0 }]
  zip['OEBPS/garamond.woff'] = [new Uint8Array(fontFile), { level: 0 }]
  return Buffer.from(zipSync(zip))
}
