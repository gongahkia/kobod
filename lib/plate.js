import fs from 'node:fs'
import { createRequire } from 'node:module'
import opentype from 'opentype.js'
import sharp from 'sharp'

// the day's number, constructed from a square, its circle and its diagonals, as Renaissance printers drew their letters
// text becomes outlines here, so it looks the same on a server with no fonts installed
const file = createRequire(import.meta.url).resolve('@fontsource/eb-garamond/files/eb-garamond-latin-500-normal.woff')
export const fontFile = fs.readFileSync(file)
const font = opentype.parse(fontFile.buffer.slice(fontFile.byteOffset, fontFile.byteOffset + fontFile.length))

const centred = (text, cx, y, size) => { const p = font.getPath(text, 0, y, size), b = p.getBoundingBox(); return `<g transform="translate(${cx - (b.x1 + b.x2) / 2} 0)"><path d="${p.toPathData(2)}"/></g>` }
function construction(day, x, y, s, line) {
  const b = font.getPath(day, 0, 0, 1000).getBoundingBox(), size = 1000 * Math.min(s * .56 / (b.y2 - b.y1), s * .74 / (b.x2 - b.x1)), c = s / 2, k = size / 1000
  return `<g fill="none" stroke="#777" stroke-width="${line}"><rect x="${x}" y="${y}" width="${s}" height="${s}"/><circle cx="${x + c}" cy="${y + c}" r="${c}"/><path d="M${x} ${y}l${s} ${s}M${x + s} ${y}l${-s} ${s}M${x + c} ${y}v${s}M${x} ${y + c}h${s}"/></g>${centred(day, x + c, y + c - (b.y1 + b.y2) / 2 * k, size)}`
}
const parts = date => { const d = new Date(`${date}T00:00:00Z`), f = o => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(d); return { day: String(d.getUTCDate()), weekday: f({ weekday: 'long' }), month: f({ month: 'long', year: 'numeric' }) } }
const png = (w, h, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`)).greyscale().png({ compressionLevel: 9 }).toBuffer()

export const longDate = parts
export const plate = date => png(480, 480, construction(parts(date).day, 3, 3, 474, 3))
export const cover = date => { const { day, weekday, month } = parts(date); return png(1072, 1448, `${centred(weekday, 536, 230, 104)}${construction(day, 176, 338, 720, 3)}${centred(month, 536, 1204, 76)}${centred('kobod', 536, 1352, 46)}`) }
