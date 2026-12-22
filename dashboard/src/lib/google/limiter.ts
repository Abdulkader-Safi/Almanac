import { and, eq, sql } from '@payloadcms/db-postgres/drizzle'
import { Cron } from 'croner'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Payload } from 'payload'

import { ToolError } from '@/mcp/tool'
import type { QuotaUsage } from '@/payload-types'

import { dateIn, GSC_TIME_ZONE, setting } from '../dates'
import { apiDenied } from './errors'

/** Google's limits for one property. */
const limits = {
  gsc: { minute: 1_200, day: Infinity },
  gsc_inspect: { minute: 600, day: 2_000 },
  ga4: { minute: Infinity, day: Infinity }, // Google counts the tokens, and answers 429 at the end
} satisfies Record<QuotaUsage['source'], object>

const names = {
  gsc: 'Search Console quota',
  gsc_inspect: 'URL inspection quota',
  ga4: 'Analytics quota',
}

/** Keeps the name `ToolError`, so its message reaches the user. `quota` tells it apart for sync. */
export class QuotaError extends ToolError {
  readonly quota = true
  /** `until` is when asking again makes sense, if that is later than the next hour. */
  constructor(
    message: string,
    readonly until?: Date,
  ) {
    super(message)
  }
}

/** When Google starts counting a day's quota again: midnight Pacific Time. */
export const quotaReset = () => new Cron('0 0 * * *', { timezone: GSC_TIME_ZONE }).nextRun()!

export type Quota = {
  source: QuotaUsage['source']
  propertyRef: number
  /** Background work. It gets half of each minute, so a person's question never waits for it. */
  sync?: boolean
}

/** Google's quota day starts at midnight Pacific Time. */
const quotaHour = (now: Date) => ({
  day: dateIn(GSC_TIME_ZONE, now),
  hour: Number(
    now.toLocaleString('en-US', { timeZone: GSC_TIME_ZONE, hour: 'numeric', hourCycle: 'h23' }),
  ),
})

/** Google's daily tokens for a standard property. Analytics 360 has ten times as many. */
export const GA4_TOKENS = 200_000
/** What one project, so this Almanac, may use of a property in an hour. */
export const GA4_TOKENS_HOUR = 14_000
/** What sync may use of them. */
export const ga4SyncBudget = () =>
  (GA4_TOKENS * setting('ALMANAC_GA4_SYNC_BUDGET_PERCENT', 50)) / 100

/** The GA4 tokens a property used since midnight Pacific Time. */
export async function tokensUsed(payload: Payload, propertyRef: number) {
  const t = payload.db.tables.quota_usage
  const { day, hour } = quotaHour(new Date())
  const rows = await payload.db.drizzle
    .select({ hour: t.hour, units: t.units, syncUnits: t.syncUnits })
    .from(t)
    .where(and(eq(t.source, 'ga4'), eq(t.propertyRef, propertyRef), eq(t.day, day)))
  return {
    today: rows.reduce((sum, row) => sum + Number(row.units), 0),
    sync: rows.reduce((sum, row) => sum + Number(row.syncUnits), 0),
    hour: Number(rows.find((row) => row.hour === hour)?.units ?? 0),
  }
}

/**
 * Stops before Google does. Google blocks a project for an hour after 10 server errors on one
 * property. Up to four requests are under way at once, so this stops earlier, and sync earliest.
 */
async function checkGa4(payload: Payload, { source, propertyRef, sync }: Quota) {
  const t = payload.db.tables.quota_usage
  const { day, hour } = quotaHour(new Date())
  const rows = await payload.db.drizzle
    .select({ hour: t.hour, syncUnits: t.syncUnits, errors: t.errors })
    .from(t)
    .where(and(eq(t.source, source), eq(t.propertyRef, propertyRef), eq(t.day, day)))
  if (Number(rows.find((row) => row.hour === hour)?.errors ?? 0) >= (sync ? 3 : 6)) {
    throw new QuotaError(
      'Google Analytics keeps failing for this property, so Almanac stopped asking. Try again in an hour.',
    )
  }
  const used = rows.reduce((sum, row) => sum + Number(row.syncUnits), 0)
  if (sync && used >= ga4SyncBudget()) {
    throw new QuotaError(
      `Sync used its ${ga4SyncBudget().toLocaleString('en-US')} Google tokens for today. It goes on after midnight Pacific Time.`,
      quotaReset(),
    )
  }
}

async function countError(payload: Payload, { source, propertyRef }: Quota) {
  const t = payload.db.tables.quota_usage
  await payload.db.drizzle
    .insert(t)
    .values({ source, propertyRef, ...quotaHour(new Date()), errors: 1 })
    .onConflictDoUpdate({
      target: [t.source, t.propertyRef, t.day, t.hour],
      set: { errors: sql`${t.errors} + 1` },
    })
}

/** Counts the tokens a GA4 answer says it cost. A realtime report has its own quota and says nothing. */
async function countTokens(
  payload: Payload,
  { source, propertyRef, sync }: Quota,
  answer: unknown,
) {
  type Answer = { data?: { propertyQuota?: { tokensPerDay?: { consumed?: number } } } }
  const units = (answer as Answer | undefined)?.data?.propertyQuota?.tokensPerDay?.consumed
  if (!units) return
  const t = payload.db.tables.quota_usage
  const syncUnits = sync ? units : 0
  await payload.db.drizzle
    .insert(t)
    .values({ source, propertyRef, ...quotaHour(new Date()), units, syncUnits })
    .onConflictDoUpdate({
      target: [t.source, t.propertyRef, t.day, t.hour],
      set: { units: sql`${t.units} + ${units}`, syncUnits: sql`${t.syncUnits} + ${syncUnits}` },
    })
}

/**
 * Counts one call, for the app and the worker together. Returns 0 when it may go ahead, else how many
 * milliseconds to wait before asking again.
 */
async function reserve(payload: Payload, { source, propertyRef, sync }: Quota) {
  const { drizzle, tables } = payload.db
  const t = tables.quota_usage
  const now = new Date()
  const { day, hour } = quotaHour(now)
  const minute = now.getUTCMinutes()

  return drizzle.transaction(async (tx) => {
    const name = `almanac:quota:${source}:${propertyRef}`
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${name}))`)
    const rows = await tx
      .select({ hour: t.hour, units: t.units, minute: t.minute, minuteUnits: t.minuteUnits })
      .from(t)
      .where(and(eq(t.source, source), eq(t.propertyRef, propertyRef), eq(t.day, day)))
    const current = rows.find((row) => row.hour === hour)
    const thisMinute = current?.minute === minute ? Number(current.minuteUnits) : 0
    const today = rows.reduce((sum, row) => sum + Number(row.units), 0)

    if (today >= limits[source].day) {
      throw new QuotaError(
        `Google's daily ${names[source]} for this property is used up, try again after midnight Pacific Time.`,
        quotaReset(),
      )
    }
    if (thisMinute >= limits[source].minute / (sync ? 2 : 1)) {
      return 60_000 - (now.getTime() % 60_000)
    }
    const syncUnits = sync ? 1 : 0
    await tx
      .insert(t)
      .values({ source, propertyRef, day, hour, units: 1, syncUnits, minute, minuteUnits: 1 })
      .onConflictDoUpdate({
        target: [t.source, t.propertyRef, t.day, t.hour],
        set: {
          units: sql`${t.units} + 1`,
          syncUnits: sql`${t.syncUnits} + ${syncUnits}`,
          minute,
          minuteUnits: thisMinute + 1,
        },
      })
    return 0
  })
}

type GoogleError = {
  status?: number
  message?: string
  response?: { data?: { error?: { errors?: { reason?: string }[] } } }
}
const isQuota = ({ status, message = '', response }: GoogleError) =>
  (status === 429 && !apiDenied({ message })) ||
  (status === 403 &&
    /quota|rateLimit|rate limit/i.test(
      `${message} ${response?.data?.error?.errors?.map((e) => e.reason).join(' ')}`,
    ))

/** Renewing a login takes no signal, so the call itself may not stop when time is up. */
const aborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  )

/**
 * The way to every Google call that counts against a property's quota. Waits its turn, and tries again
 * after quota and server errors. `signal` ends the waiting.
 */
export async function callGoogle<T>(
  payload: Payload,
  quota: Quota,
  call: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const tries = quota.sync ? 5 : 3
  for (let n = 1; ; n++) {
    if (quota.source === 'ga4') await checkGa4(payload, quota)
    else {
      for (let wait; (wait = await reserve(payload, quota));) {
        await sleep(wait, undefined, { signal })
      }
    }
    try {
      signal?.throwIfAborted()
      const answer = await (signal ? Promise.race([call(), aborted(signal)]) : call())
      if (quota.source === 'ga4') await countTokens(payload, quota, answer)
      return answer
    } catch (error) {
      const problem = (error ?? {}) as GoogleError
      const overQuota = isQuota(problem)
      const broken = (problem.status ?? 0) >= 500
      if (broken && quota.source === 'ga4') await countError(payload, quota)
      // GA4 blocks the whole project for an hour after 10 server errors, so those aren't repeated.
      const again = overQuota || (broken && quota.source !== 'ga4')
      if (n < tries && !signal?.aborted && again) {
        // 1, 2, 4 and 8 seconds, each up to half longer so that calls don't come back together.
        await sleep(1_000 * 2 ** (n - 1) * (1 + Math.random() / 2), undefined, { signal })
        continue
      }
      if (!overQuota) throw error
      throw new QuotaError(
        `Google's ${names[quota.source]} for this property is used up, try again in 15 minutes.`,
      )
    }
  }
}
