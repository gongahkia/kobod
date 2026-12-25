import fs from 'node:fs'
import { createClient } from '@libsql/client'

export async function openDb(url = process.env.TURSO_DATABASE_URL, authToken = process.env.TURSO_AUTH_TOKEN) {
  if (!url) { fs.mkdirSync('data', { recursive: true }); url = 'file:data/kobod.db' }
  const db = createClient({ url, authToken })
  await db.batch([
    `CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY, url TEXT NOT NULL UNIQUE, title TEXT, source TEXT NOT NULL, kind TEXT NOT NULL, note TEXT, excerpt TEXT, content TEXT,
      status TEXT NOT NULL DEFAULT 'queued', hash TEXT, issue_date TEXT, attempts INTEGER NOT NULL DEFAULT 0, error TEXT, published_at TEXT, added_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS items_status ON items(status, kind)`,
    `CREATE TABLE IF NOT EXISTS issues (
      date TEXT PRIMARY KEY, title TEXT NOT NULL, epub BLOB, articles INTEGER NOT NULL, report TEXT NOT NULL, built_at TEXT NOT NULL, downloaded_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS sources (name TEXT PRIMARY KEY, seen_at TEXT NOT NULL)`,
  ], 'write')
  return db
}
export const rows = async (db, sql, args = []) => (await db.execute({ sql, args })).rows
