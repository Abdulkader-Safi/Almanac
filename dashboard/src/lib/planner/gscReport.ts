import type { Payload } from 'payload'

import { ToolError } from '@/mcp/tool'

import { dateIn, GSC_TIME_ZONE, isFinal, oldestGscDate } from '../dates'
import { askGsc } from './askGsc'
import { reasonOf, type Origin } from './ensure'
import type { Need, ReportType } from './gsc'
import type { Filter } from './readGsc'
import { report } from './reportCache'

const MOST = 25_000 // rows Google sends at once

/** Asks Google for exactly this report, and saves the answer. For what the daily rows can't answer. */
export async function gscReport(
  payload: Payload,
  need: Omit<Need, 'dataset' | 'searchType'> & {
    searchType: ReportType
    /** Only what Google's AI answers brought. */
    scope?: 'generativeAi'
  },
  asked: string[],
  filters: Filter[],
) {
  const { property, signal } = need
  const today = dateIn(GSC_TIME_ZONE)
  const oldest = oldestGscDate(today)
  const from = need.from
  const to = need.to < today ? need.to : today
  const requestBody = {
    startDate: from,
    endDate: to,
    type: need.searchType,
    ...(need.scope && { scope: need.scope }),
    dimensions: asked,
    dimensionFilterGroups: filters.length ? [{ filters }] : undefined,
    dataState: 'all',
    rowLimit: MOST, // ponytail: one page. Fetch more if someone needs row 25,001 of such a report.
  }
  let calls = 0
  const counted = {
    ...need,
    onCall: () => {
      calls++
      need.onCall?.()
    },
  }
  const ask = async () => {
    const data = await askGsc(payload, counted, 'gsc', (api, options) =>
      api.searchanalytics.query({ siteUrl: need.siteUrl, requestBody }, options),
    )
    return { rows: data.rows ?? [] }
  }
  const saved = await report(
    payload,
    {
      source: 'gsc',
      propertyRef: property,
      kind: 'report',
      request: requestBody,
      dates: { from, to, timeZone: GSC_TIME_ZONE },
    },
    ask,
  ).catch((error) => {
    throw new ToolError(reasonOf(error, signal))
  })
  const rows = saved.result.rows.map(({ keys, clicks, impressions, ctr, position }) => ({
    ...Object.fromEntries(asked.map((name, i) => [name, keys?.[i] ?? ''])),
    clicks: clicks ?? 0,
    impressions: impressions ?? 0,
    ctr: ctr ?? 0,
    position: position ?? (need.scope ? null : 0), // AI answers have none
  }))
  const dates = asked.includes('date')
    ? rows.map((row) => (row as { date?: string }).date!).sort()
    : isFinal(to, GSC_TIME_ZONE)
      ? [to]
      : []
  const truncated = rows.length >= MOST
  const notes = []
  if (saved.problem) notes.push(`${reasonOf(saved.problem, signal)} This is an older saved copy.`)
  if (from < oldest) notes.push(`Google keeps 16 months: dates before ${oldest} may be left out.`)
  if (truncated)
    notes.push('Google sent its first 25,000 rows. There are more, so narrow the question.')
  const origin: Origin = {
    source: saved.fromGoogle ? 'google' : 'history',
    googleCalls: calls,
    fetchedAt: saved.fetchedAt,
    dataThrough: dates.at(-1) ?? null,
    truncated,
    notes,
  }
  return { rows, origin }
}
