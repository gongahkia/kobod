// screenshots at the Clara's 1072 x 1448 into out/shots, using live articles in a throwaway database: npm run shots -- [URL read yesterday] [URLs saved today]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { unzipSync } from 'fflate'
import { createApp } from '../server.js'
import { openDb, rows } from '../lib/db.js'
import { build, current } from '../lib/issue.js'
import { save } from '../lib/sources.js'

const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', out = `${process.cwd()}/out`
fs.rmSync(`${out}/shots`, { recursive: true, force: true }); fs.mkdirSync(`${out}/shots`, { recursive: true }); fs.rmSync(`${out}/shots.db`, { force: true })
const db = await openDb('file:out/shots.db'), config = JSON.parse(fs.readFileSync('config.json')), readerKey = 'screenshot-key'
const [first, ...others] = process.argv.slice(2), yesterday = new Date(Date.now() - 864e5)
if (first) await save({ db, now: yesterday }, { url: first })
await build({ db, config: { ...config, maxArticles: 3 }, now: yesterday }); await rows(db, `UPDATE issues SET downloaded_at='x'`) // so today has something under Read
for (const url of others) await save({ db }, { url })
await build({ db, config })
const server = createApp({ db, config, agentKey: 'x'.repeat(24), readerKey }).listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r))
const files = unzipSync(new Uint8Array((await current(db)).epub)); fs.mkdirSync(`${out}/shots/epub`)
for (const [n, d] of Object.entries(files)) if (n.startsWith('OEBPS/')) fs.writeFileSync(`${out}/shots/epub/${n.slice(6)}`, d)
// Chrome can hang while quitting, so stop it as soon as it reports the file
const shot = (name, url, height = 724) => new Promise((resolve, reject) => {
  const p = spawn(chrome, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=2', `--window-size=536,${height}`, `--user-data-dir=${out}/shots/profile-${name}`, `--screenshot=${out}/shots/${name}.png`, url]), timer = setTimeout(() => p.kill('SIGKILL'), 30_000)
  let log = '', done = false
  p.stderr.on('data', d => { log += d; if (/bytes written to file/.test(log)) { done = true; p.kill('SIGKILL') } })
  p.on('error', reject); p.on('close', () => { clearTimeout(timer); done ? resolve() : reject(new Error(`${name}: no screenshot\n${log.slice(-500)}`)) })
})
const base = `http://127.0.0.1:${server.address().port}/k/${readerKey}`
await Promise.all([shot('page', base), shot('page-full', base, 1240), shot('contents', `file://${out}/shots/epub/front.xhtml`), shot('article', `file://${out}/shots/epub/a2.xhtml`)])
fs.copyFileSync(`${out}/shots/epub/cover.png`, `${out}/shots/cover.png`)
for (const f of fs.readdirSync(`${out}/shots`)) if (f.startsWith('profile-')) fs.rmSync(`${out}/shots/${f}`, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
console.log(fs.readdirSync(`${out}/shots`).join(' ')); process.exit(0)
