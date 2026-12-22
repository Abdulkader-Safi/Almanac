import { createHash } from 'node:crypto'
import { z } from 'zod'

import { normalised } from '@/lib/planner/reportCache'
import type { Origin } from '@/lib/planner/ensure'

import { ToolError } from './tool'

/** What an app gets at most: some cut off longer answers without saying so. */
export const MAX_CHARS = 150_000

export const paging = {
  row_limit: z
    .number()
    .int()
    .min(1)
    .max(1_000)
    .default(100)
    .describe('Rows to return, up to 1,000.'),
  cursor: z
    .string()
    .optional()
    .describe(
      'meta.nextCursor of the last answer, to get the next rows. Keep the other arguments.',
    ),
}

/** Which question a cursor belongs to. `row_limit` may change from page to page. */
const questionOf = (args: object) => {
  const question = normalised({ ...args, cursor: undefined, row_limit: undefined })
  return createHash('sha256').update(question).digest('base64url').slice(0, 12)
}

/** Where to start reading, from the cursor in the arguments. */
export function offsetOf(args: { cursor?: string }) {
  if (!args.cursor) return 0
  const [offset, question] = Buffer.from(args.cursor, 'base64url').toString().split(' ')
  if (!/^\d{1,9}$/.test(offset) || question !== questionOf(args)) {
    throw new ToolError(
      'This cursor belongs to another question. Send the same arguments as before, or leave the cursor out.',
    )
  }
  return Number(offset)
}

const combined = (origins: Origin[]) => {
  const sources = new Set(origins.map((origin) => origin.source))
  const times = origins.flatMap((origin) => origin.fetchedAt?.getTime() ?? [])
  return {
    source: sources.size === 1 ? origins[0].source : ('mixed' as const),
    fetchedAt: times.length ? new Date(Math.min(...times)).toISOString() : null,
    dataThrough:
      origins
        .flatMap((origin) => origin.dataThrough ?? [])
        .sort()
        .at(-1) ?? null,
    truncated: origins.some((origin) => origin.truncated),
    notes: [...new Set(origins.flatMap((origin) => origin.notes))],
  }
}

/** An answer without pages, with the `meta` every tool gives. */
export function result(body: object, origins: Origin[], notes: string[] = []) {
  const { notes: found, ...meta } = combined(origins)
  const all = [...found, ...notes]
  return { meta: { ...meta, nextCursor: null, ...(all.length && { notes: all }) }, ...body }
}

/**
 * One page of rows. `rows` starts at the cursor and holds one more than `row_limit` when there are more.
 * Rows that don't fit in the largest answer go to the next page.
 */
export function page(
  args: { row_limit: number; cursor?: string },
  body: object,
  rows: object[],
  origins: Origin[],
  notes: string[] = [],
) {
  const offset = offsetOf(args)
  const shown = rows.slice(0, args.row_limit)
  const { meta, ...rest } = result({ ...body, rows: shown }, origins, notes)
  // Room for the cursor, which is not there yet.
  let size = JSON.stringify({ meta, ...rest }).length + 100
  while (size > MAX_CHARS && shown.length > 1) size -= JSON.stringify(shown.pop()).length + 1
  const more = rows.length > shown.length
  const next = `${offset + shown.length} ${questionOf(args)}`
  const nextCursor = more ? Buffer.from(next).toString('base64url') : null
  return { meta: { ...meta, nextCursor }, ...rest, rows: shown }
}
