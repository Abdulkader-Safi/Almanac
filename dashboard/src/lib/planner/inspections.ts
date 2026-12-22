import type { searchconsole_v1 } from 'googleapis/build/src/apis/searchconsole'
import type { Payload } from 'payload'

import { askGsc } from './askGsc'
import type { Need } from './gsc'

type Result = searchconsole_v1.Schema$UrlInspectionResult
export type Inspection = {
  result: Result
  fetchedAt: Date
  fromGoogle: boolean
  /** Why Google couldn't be asked, when this is an older copy. */
  problem?: unknown
}
const DAY = 24 * 60 * 60_000

/** What Google knows about one URL. Asked at most once a day, and every answer is kept. */
export async function inspect(
  payload: Payload,
  need: Pick<Need, 'property' | 'siteUrl' | 'signal' | 'onCall'>,
  url: string,
): Promise<Inspection> {
  const { docs } = await payload.find({
    collection: 'url-inspections',
    where: { property: { equals: need.property }, url: { equals: url } },
    sort: '-fetchedAt',
    limit: 1,
    depth: 0,
  })
  const old = docs[0] && {
    result: docs[0].result as Result,
    fetchedAt: new Date(docs[0].fetchedAt),
    fromGoogle: false,
  }
  if (old && Date.now() - old.fetchedAt.getTime() < DAY) return old

  const fetchedAt = new Date()
  try {
    const data = await askGsc(payload, need, 'gsc_inspect', (api, options) =>
      api.urlInspection.index.inspect(
        { requestBody: { inspectionUrl: url, siteUrl: need.siteUrl } },
        options,
      ),
    )
    const result = data.inspectionResult ?? {}
    const { verdict, coverageState, lastCrawlTime } = result.indexStatusResult ?? {}
    await payload.create({
      collection: 'url-inspections',
      data: {
        property: need.property,
        url,
        verdict,
        coverageState,
        lastCrawlTime,
        result: result as Record<string, unknown>,
        fetchedAt: fetchedAt.toISOString(),
      },
    })
    return { result, fetchedAt, fromGoogle: true }
  } catch (problem) {
    if (old) return { ...old, problem }
    throw problem
  }
}
