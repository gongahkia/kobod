import dns from 'node:dns'
import net from 'node:net'
import { Agent, fetch } from 'undici'
import { parseHTML } from 'linkedom'

export const fragment = html => parseHTML(`<!DOCTYPE html><html><body>${html || ''}</body></html>`).document.body // linkedom needs the full wrapper

const blocked = new net.BlockList()
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) blocked.addSubnet(ip, bits)
export const isPublic = ip => {
  if (net.isIPv4(ip)) return !blocked.check(ip)
  const first = parseInt(ip.split(':')[0] || '0', 16)
  return first >= 0x2000 && first <= 0x3fff && !/^(2002:|2001:0{0,4}:)/i.test(ip) // global unicast only, minus 6to4 and Teredo
}

// checked at connect time, so a hostname can't resolve to something else after the check
const lookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, found) => {
  if (err) return cb(err)
  if (!found.length || found.some(a => !isPublic(a.address))) return cb(new Error(`blocked address for ${host}`))
  opts.all ? cb(null, found) : cb(null, found[0].address, found[0].family)
})
const guarded = new Agent({ connect: { lookup, timeout: 10_000 } }), open = new Agent()
const UA = 'Mozilla/5.0 (compatible; kobod/0.1)'

export async function get(url, { maxBytes = 8e6, timeout = 20_000, allowPrivate = false, accept = '*/*' } = {}) {
  const signal = AbortSignal.timeout(timeout)
  for (let hop = 0; hop < 6; hop++) {
    const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, '')
    if (!/^https?:$/.test(u.protocol)) throw new Error(`unsupported scheme ${u.protocol}`)
    if (!allowPrivate && net.isIP(host) && !isPublic(host)) throw new Error(`blocked address ${host}`) // lookup is skipped for literal IPs
    const res = await fetch(u, { dispatcher: allowPrivate ? open : guarded, redirect: 'manual', signal, headers: { 'user-agent': UA, accept } })
      .catch(e => { throw new Error(e.cause?.message || e.message) })
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.get('location')) { await res.body?.cancel(); url = new URL(res.headers.get('location'), u).href; continue }
    if (!res.ok) { await res.body?.cancel(); throw new Error(`HTTP ${res.status}`) }
    const chunks = []; let size = 0
    for await (const c of res.body) { size += c.length; if (size > maxBytes) throw new Error(`larger than ${maxBytes} bytes`); chunks.push(c) }
    const body = Buffer.concat(chunks), type = res.headers.get('content-type') || ''
    return { url: u.href, type, body, text: () => new TextDecoder(/charset=["']?([\w-]+)/i.exec(type)?.[1] || 'utf-8').decode(body) }
  }
  throw new Error('too many redirects')
}
