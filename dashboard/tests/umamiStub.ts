import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

const DAY = 86_400_000
export type Website = { id: string; name: string; domain: string }

/**
 * An Umami server that answers like version 3.5.1 on Postgres, checked against its source. Its
 * documentation is ahead of it. Every day since `firstDay` has the same visits, and a range has
 * fewer visitors than its days added up, as with real people who come back.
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
        totals: { views: 9, visitors: 7, events: 2, countries: 1 }, // visitors of each minute, added
        urls: { '/': 3, '/pricing': 6 },
        referrers: { 'google.com': 2 },
        countries: { KW: 4 },
        events: [
          ...Array.from({ length: 4 }, () => ({ __type: 'session', sessionId: 'someone' })),
          ...Array.from({ length: 11 }, () => ({ __type: 'pageview', sessionId: 'someone' })),
        ],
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
      case 'pageviews': {
        // Longer than about seven months, Umami changes days to months without a word.
        const asked = (Number(q.get('endAt')) - Number(q.get('startAt'))) / DAY
        const unit = asked > 215 ? 'month' : q.get('unit')
        const spots = (y: number) =>
          Array.from({ length: unit === 'month' ? 1 : days }, (_, i) => ({
            // Noon, so the day is the same in every time zone of the tests.
            x: `${new Date(from + i * DAY + DAY / 2).toISOString().slice(0, 10)}T00:00:00Z`,
            y,
          }))
        return send({ pageviews: spots(50), sessions: spots(10) })
      }
      case 'metrics/expanded': {
        const type = q.get('type')
        const names = { referrer: ['google.com', 'bing.com'], channel: ['organicSearch', 'direct'] }
        const list = names[type as keyof typeof names] ?? ['/', '/pricing', '/contact']
        const rows = list.map((name, i) => ({
          name,
          ...numbers(days * (3 - i)),
          bounces: 0,
          totaltime: 0,
        }))
        return send(type === 'channel' ? rows : page(rows))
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
