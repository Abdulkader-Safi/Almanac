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

const MAX_BYTES = 64 * 1024

/**
 * GETs a JSON document whose address a stranger gave us. HTTPS on port 443, a public host by name,
 * no redirects, 5 seconds, 64 KB. Throws on anything else.
 */
export function fetchPublicJson(address: string): Promise<unknown> {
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
        headers: { accept: 'application/json', 'user-agent': 'Almanac' },
        signal: AbortSignal.timeout(5000),
      },
      (res) => {
        if (res.statusCode !== 200) return req.destroy(new Error(`Status ${res.statusCode}`))
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_BYTES) req.destroy(new Error('Too large'))
          else chunks.push(chunk)
        })
        res.on('error', reject)
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
          } catch (error) {
            reject(error)
          }
        })
      },
    )
    req.on('error', reject)
    req.end()
  })
}
