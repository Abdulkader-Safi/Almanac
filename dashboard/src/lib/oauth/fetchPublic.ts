import { lookup } from 'node:dns'
import { request } from 'node:https'
import { BlockList, isIP, isIPv6, type LookupFunction } from 'node:net'

const inside = new BlockList()
for (const range of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
]) {
  const [net, bits] = range.split('/')
  inside.addSubnet(net, Number(bits), 'ipv4')
}
// These carry an IPv4 address inside, or are for examples.
inside.addSubnet('2001::', 23, 'ipv6')
inside.addSubnet('2001:db8::', 32, 'ipv6')
inside.addSubnet('2002::', 16, 'ipv6')
const publicV6 = new BlockList()
publicV6.addSubnet('2000::', 3, 'ipv6')

/** False for loopback, private and reserved addresses. */
export const isPublicAddress = (address: string) =>
  isIPv6(address)
    ? publicV6.check(address, 'ipv6') && !inside.check(address, 'ipv6')
    : !inside.check(address, 'ipv4')

/** Checks the address the connection really uses, so a name can't change its answer in between. */
const publicOnly: LookupFunction = (hostname, options, done) =>
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return done(error, '')
    if (!found.length || !found.every(({ address }) => isPublicAddress(address))) {
      return done(new Error(`${hostname} is not a public address`), '')
    }
    if (options.all) done(null, found)
    else done(null, found[0].address, found[0].family)
  })

/** An answer with another status than 200. `location` is where a redirect points. */
export class StatusError extends Error {
  constructor(
    readonly status: number,
    readonly location?: string,
  ) {
    super(`Status ${status}`)
  }
}

/**
 * GETs a document whose address a stranger gave us. HTTPS on port 443, a public host by name, no
 * redirects, and nothing over `maxBytes`. Throws on anything else.
 */
export function fetchPublic(
  address: string,
  { accept, maxBytes, signal }: { accept: string; maxBytes: number; signal: AbortSignal },
): Promise<Buffer> {
  const url = new URL(address)
  if (url.protocol !== 'https:' || url.port || isIP(url.hostname.replace(/[[\]]/g, ''))) {
    return Promise.reject(new Error('Not a public HTTPS address'))
  }
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        agent: false,
        lookup: publicOnly,
        headers: { accept, 'user-agent': 'Almanac' },
        signal,
      },
      (res) => {
        if (res.statusCode !== 200) {
          return req.destroy(new StatusError(res.statusCode ?? 0, res.headers.location))
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > maxBytes) req.destroy(new Error('Too large'))
          else chunks.push(chunk)
        })
        res.on('error', reject)
        res.on('end', () => resolve(Buffer.concat(chunks)))
      },
    )
    req.on('error', reject)
    req.end()
  })
}

/** The same for a JSON document, in 5 seconds and 64 KB. */
export async function fetchPublicJson(address: string): Promise<unknown> {
  const signal = AbortSignal.timeout(5_000)
  const text = await fetchPublic(address, {
    accept: 'application/json',
    maxBytes: 64 * 1024,
    signal,
  })
  return JSON.parse(text.toString('utf8'))
}
