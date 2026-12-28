// runs the Kobo app in KOReader at the Clara's 1072 x 1448, against a real kobod server: KOREADER=/path/to/KOReader.app npm run kobo -- [--live] [URLs to save]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { createApp } from '../server.js'
import { openDb } from '../lib/db.js'
import { get } from '../lib/net.js'
import { save } from '../lib/sources.js'
import { article, prose, rss, web } from '../test/helpers.js'

const koreader = process.env.KOREADER || '/Applications/KOReader.app', args = process.argv.slice(2), live = args[0] === '--live', out = path.resolve(process.env.OUT || (live ? 'out/kobo-live' : 'out/kobo')), home = `${out}/home`, readerKey = 'kobo-app-test-key'
if (!fs.existsSync(`${koreader}/Contents/MacOS/koreader`)) throw new Error('KOReader.app not found: set KOREADER to its path')
fs.rmSync(out, { recursive: true, force: true }); for (const d of ['plugins', 'patches', 'settings', 'books', 'kobod']) fs.mkdirSync(`${home}/${d}`, { recursive: true })
fs.symlinkSync(path.resolve('kobo/kobod.koplugin'), `${home}/plugins/kobod.koplugin`); fs.copyFileSync('scripts/kobo.lua', `${home}/patches/2-kobod-test.lua`)
const db = await openDb(`file:${out}/kobod.db`), long = (title, seed, n) => article(title, seed, Array.from({ length: n }, (_, i) => `<p>${prose(`${seed}${i}`, 90)}</p>`).join('')), day = n => new Date(Date.now() + (n - 1) * 864e5)
const pages = { 'https://a.com/saved': long('A saved article with a title long enough to need two lines', 'saved', 6), 'https://a.com/later': long('Saved for tomorrow', 'later', 4) }
for (const n of [0, 1, 2, 3, 4, 5]) pages[`https://a.com/${n}`] = long(`Found article ${n}`, `found${n}`, 5)
pages['https://feed.test/rss'] = rss([0, 1, 2, 3, 4, 5].map(n => [`https://a.com/${n}`, `Found article ${n}`, day(0) - n * 36e5]))
const config = { ...JSON.parse(fs.readFileSync('config.json')), ...(live ? { maxArticles: 5 } : { maxArticles: 3, feeds: [{ name: 'Feed', rss: 'https://feed.test/rss' }] }) }
for (const url of live ? args.slice(1) : ['https://a.com/saved']) await save({ db }, { url })
const state = () => { try { return fs.readFileSync(`${out}/day`, 'utf8').split(' ') } catch { return ['0'] } }
const app = createApp({ db, config, agentKey: 'x'.repeat(24), readerKey, get: live ? get : web(pages), clock: () => new Date(Date.now() + state()[0] * 864e5) })
let later = false, stuck = false
const server = http.createServer(async (req, res) => {
  if (state()[0] === '1' && !later && !live) { later = true; await save({ db }, { url: 'https://a.com/later' }) }
  if (state()[1] === 'broken' && req.url.includes('kobod.epub')) { res.writeHead(200, { 'content-length': 9e5 }); res.write(Buffer.alloc(2e4)); return setTimeout(() => res.destroy(), 200) } // Wi-Fi drops halfway
  app(req, res)
}).listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r))
fs.writeFileSync(`${home}/kobod/link.txt`, `http://127.0.0.1:${server.address().port}/k/${readerKey}\n`)
fs.writeFileSync(`${home}/settings.reader.lua`, `return { color_rendering = false, language = "en", home_dir = "${home}/books", quickstart_shown_version = 9999999999 }\n`)
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, KO_HOME: home, KOBOD_TEST_OUT: out, KOBOD_TEST_PATIENCE: live ? '90' : '12', EMULATE_READER_W: '1072', EMULATE_READER_H: '1448', EMULATE_READER_DPI: '300', SDL_VIDEODRIVER: process.env.SHOW ? '' : 'dummy', SDL_VIDEO_DRIVER: process.env.SHOW ? '' : 'dummy' }
const p = spawn(`${koreader}/Contents/MacOS/koreader`, [], { env }), timer = setTimeout(() => { stuck = true; p.kill('SIGKILL') }, live ? 240_000 : 60_000)
let log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { log += d })
await new Promise(r => p.on('close', r)); clearTimeout(timer); fs.writeFileSync(`${out}/koreader.log`, log)
const result = fs.existsSync(`${out}/result.txt`) ? fs.readFileSync(`${out}/result.txt`, 'utf8') : ''; console.log(result || log.slice(-3000))
const good = !stuck && /^DONE$/m.test(result) && !/^FAIL/m.test(result) && !/kobod: font/.test(log); console.log(good ? 'Kobo app: all checks passed' : `Kobo app: FAILED, see ${out}/koreader.log`); process.exit(good ? 0 : 1)
