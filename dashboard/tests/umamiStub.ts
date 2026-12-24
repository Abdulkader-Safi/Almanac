import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

const DAY = 86_400_000
export type Website = { id: string; name: string; domain: string }

/**
 * An Umami server that answers like the documented API. Every day since `firstDay` has the same
 * visits, and a range has fewer visitors than its days added up, as with real people who come back.
 */
export async function startUmami(options: {
  key: string
  websites: Website[]
  firstDay?: string | null
  port?: number
}) {
  const state = { ...options, asked: [] as URL[], broken: null as null | number | 'html' }
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    state.asked.push(url)
    const send = (body: unknown, status = 200) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    if (state.broken === 'html') return res.end('<h1>Hello</h1>')
    if (state.broken === 302) return res.writeHead(302, { location: 'http://localhost:1/' }).end()
    if (state.broken) return send({ error: { message: 'secret detail' } }, state.broken)
    if (req.headers.authorization !== `Bearer ${state.key}`) {
      return send({ error: { code: 'unauthorized' } }, 401)
    }
    const q = url.searchParams
    if (url.pathname === '/api/websites') {
      const [page, size] = [Number(q.get('page')), Number(q.get('pageSize'))]
      const data = state.websites.slice((page - 1) * size, page * size)
      return send({ data, count: state.websites.length, page, pageSize: size })
    }
    const [, live, id, what] =
      /^\/api\/(websites|realtime)\/([^/]+)\/?(.*)$/.exec(url.pathname) ?? []
    if (!state.websites.some((one) => one.id === id)) return send({ error: {} }, 404)
    if (live === 'realtime') {
      return send({
        totals: { views: 9, visitors: 4, events: 2, countries: 1 },
        urls: { '/': 3, '/pricing': 6 },
        referrers: { 'google.com': 2 },
        countries: { KW: 4 },
        events: [{ sessionId: 'someone' }],
      })
    }
    const first = state.firstDay ? Date.parse(`${state.firstDay}T00:00:00Z`) : Infinity
    const from = Math.max(Number(q.get('startAt')), first)
    const days = Math.max(0, Math.ceil((Number(q.get('endAt')) - from) / DAY))
    const numbers = (n: number, visitors = n * 10) => ({
      visitors,
      visits: n * 20,
      pageviews: n * 50,
      bounces: n * 5,
      totaltime: n * 1200,
    })
    const page = (rows: unknown[]) => {
      const offset = Number(q.get('offset') ?? 0)
      return rows.slice(offset, offset + Number(q.get('limit') ?? 500))
    }
    switch (what) {
      case 'daterange':
        return send({
          startDate: state.firstDay && `${state.firstDay}T09:00:00Z`,
          endDate: new Date().toISOString(),
        })
      case 'active':
        return send({ visitors: 3 })
      case 'stats':
        return send(numbers(days, days * 8))
      case 'stats/series':
        return send({
          series: Array.from({ length: days }, (_, i) => ({
            // Noon, so the day is the same in every time zone of the tests.
            x: `${new Date(from + i * DAY + DAY / 2).toISOString().slice(0, 10)}T00:00:00Z`,
            ...numbers(1),
          })),
        })
      case 'metrics/expanded': {
        const names =
          q.get('type') === 'referrer' ? ['', 'google.com'] : ['/', '/pricing', '/contact']
        return send(page(names.map((name, i) => ({ name, ...numbers(days * (3 - i)) }))))
      }
      case 'metrics': {
        const kinds: Record<string, string[]> = {
          event: ['signup', 'download'],
          country: ['KW', 'AU'],
          channel: ['organicSearch', 'direct'],
          device: ['mobile', 'desktop'],
          browser: ['chrome', 'ios-webview'],
          os: ['iOS', 'Windows 10'],
        }
        return send(page(kinds[q.get('type')!].map((x, i) => ({ x, y: days * (2 - i) }))))
      }
    }
    return send({ error: {} }, 404)
  })
  await new Promise<void>((done) => server.listen(options.port ?? 0, 'localhost', done))
  return Object.assign(state, {
    link: `http://localhost:${(server.address() as AddressInfo).port}`,
    stop: () => new Promise((done) => server.close(done)),
  })
}
