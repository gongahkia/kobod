import fs from 'node:fs'
import { createRequire } from 'node:module'
import opentype from 'opentype.js'
import sharp from 'sharp'

const file = createRequire(import.meta.url).resolve('@fontsource/eb-garamond/files/eb-garamond-latin-500-normal.woff')
export const fontFile = fs.readFileSync(file)
const font = opentype.parse(fontFile.buffer.slice(fontFile.byteOffset, fontFile.byteOffset + fontFile.length))
export const longDate = date => { const d = new Date(`${date}T00:00:00Z`), f = o => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(d); return `${f({ weekday: 'long' })}, ${f({ day: 'numeric', month: 'long', year: 'numeric' })}` }

// text becomes outlines, so the cover looks the same on a server with no fonts installed
const centred = (text, y, size) => { const p = font.getPath(text, 0, y, size), b = p.getBoundingBox(); return `<g transform="translate(${536 - (b.x1 + b.x2) / 2} 0)"><path d="${p.toPathData(2)}"/></g>` }
export const cover = date => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1072" height="1448"><rect width="100%" height="100%" fill="#fff"/>${centred(longDate(date), 640, 72)}${centred('kobod', 1330, 46)}</svg>`)).greyscale().png({ compressionLevel: 9 }).toBuffer()
