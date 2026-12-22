import { and, eq } from '@payloadcms/db-postgres/drizzle'
import type { OAuth2Client } from 'google-auth-library'
import { searchconsole } from 'googleapis/build/src/apis/searchconsole'
import type { Payload } from 'payload'

import { saveGscRows, type GscRow } from '@/db/gscRows'
import { ToolError } from '@/mcp/tool'

import { dateIn, GSC_TIME_ZONE } from '../dates'
import { callGoogle } from '../google/limiter'
import { ensureDates, type Asking, type Origin } from './ensure'

export type SearchType = GscRow['searchType']
export type Dataset = GscRow['dataset']
type Dimension = 'query' | 'page' | 'country' | 'device'

export const datasets: Record<Dataset, Dimension[]> = {
  total: [],
  query: ['query'],
  page: ['page'],
  country: ['country'],
  device: ['device'],
  query_page: ['query', 'page'],
}
const names: Record<SearchType, string> = {
  web: 'web search',
  image: 'image search',
  video: 'video search',
  news: 'the News tab',
  discover: 'Discover',
  googleNews: 'Google News',
}

/** Google refuses these pairs. */
export const unsupported = (searchType: SearchType, dimensions: string[]) => {
  const refused: Partial<Record<SearchType, string[]>> = {
    discover: ['query', 'device'],
    googleNews: ['query'],
  }
  return dimensions.find((dimension) => refused[searchType]?.includes(dimension))
}
export function mustSupport(searchType: SearchType, dimensions: string[]) {
  const dimension = unsupported(searchType, dimensions)
  if (dimension) {
    throw new ToolError(`Google doesn't break ${names[searchType]} down by ${dimension}.`)
  }
}

const PAGE = 25_000 // the most rows Google sends at once
const DAY_CAP = 50_000 // the most it has for one day and search type

/** The first date Google still has: it keeps 16 months. */
export function oldestGscDate(today: string) {
  const [y, m, d] = today.split('-').map(Number)
  const lastOfMonth = new Date(Date.UTC(y, m - 16, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 17, Math.min(d, lastOfMonth))).toISOString().slice(0, 10)
}

export type Need = {
  property: number
  siteUrl: string
  searchType: SearchType
  dataset: Dataset
  from: string
  to: string
} & Asking
/** Asks Google for every row of one range of dates. */
async function fetchRows(
  payload: Payload,
  auth: OAuth2Client,
  need: Need,
  { from, to }: { from: string; to: string },
  onCall: () => void,
) {
  const { property, siteUrl, searchType, dataset, sync, signal } = need
  const dimensions = datasets[dataset]
  const api = searchconsole({ version: 'v1', auth })
  const rows: GscRow[] = []
  for (let startRow = 0; ; startRow += PAGE) {
    const requestBody = {
      startDate: from,
      endDate: to,
      type: searchType,
      dimensions: ['date', ...dimensions],
      dataState: 'all', // with the newest, unfinished days, as Search Console itself shows them
      rowLimit: PAGE,
      startRow,
    }
    const { data } = await callGoogle(
      payload,
      { source: 'gsc', propertyRef: property, sync },
      () => {
        onCall()
        return api.searchanalytics.query({ siteUrl, requestBody }, { signal, retry: false })
      },
      signal,
    )
    for (const { keys, clicks, impressions, ctr, position } of data.rows ?? []) {
      rows.push({
        property,
        searchType,
        dataset,
        date: keys![0],
        ...Object.fromEntries(dimensions.map((name, i) => [name, keys![i + 1]])),
        clicks: clicks ?? 0,
        impressions: impressions ?? 0,
        ctr: ctr ?? 0,
        position: position ?? 0, // Discover and Google News have none
      })
    }
    if ((data.rows?.length ?? 0) < PAGE) return rows
  }
}

/** Makes sure history holds these dates. See `ensureDates`. */
export async function ensureGsc(payload: Payload, need: Need): Promise<Origin> {
  const { property, searchType, dataset } = need
  mustSupport(searchType, datasets[dataset])
  const { gsc_rows: r } = payload.db.tables
  return ensureDates<GscRow>(payload, need, {
    source: 'gsc',
    property,
    dataset: `${searchType}:${dataset}`,
    timeZone: GSC_TIME_ZONE,
    oldest: oldestGscDate(dateIn(GSC_TIME_ZONE)),
    limits: 'Google keeps 16 months',
    fetch: async (auth, dates, onCall) => {
      const rows = await fetchRows(payload, auth, need, dates, onCall)
      return { rows, cut: (_, count) => count >= DAY_CAP }
    },
    table: r,
    these: and(eq(r.property, property), eq(r.searchType, searchType), eq(r.dataset, dataset))!,
    save: (tx, rows) => saveGscRows(tx, payload.db.tables, rows),
  })
}
