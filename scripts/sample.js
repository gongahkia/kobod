// builds a real issue from the live feeds plus any URLs you pass, in a throwaway database: npm run sample -- https://example.com/post
import fs from 'node:fs'
import { openDb } from '../lib/db.js'
import { build, current } from '../lib/issue.js'
import { save } from '../lib/sources.js'

fs.mkdirSync('out', { recursive: true }); fs.rmSync('out/sample.db', { force: true })
const db = await openDb('file:out/sample.db'), config = JSON.parse(fs.readFileSync('config.json'))
for (const url of process.argv.slice(2)) await save({ db }, { url })
const r = await build({ db, config })
fs.writeFileSync('out/sample.epub', Buffer.from((await current(db)).epub))
for (const a of r.articles) console.log(`${String(a.words).padStart(6)} words  ${a.source}: ${a.title}`)
for (const p of r.problems) console.log(`  FAILED  ${p.url || p.source}: ${p.error}`)
console.log(`out/sample.epub, ${Math.round(r.bytes / 1024)} KB`)
