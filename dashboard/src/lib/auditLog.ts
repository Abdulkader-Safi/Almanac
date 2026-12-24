import { sql } from '@payloadcms/db-postgres'
import { and, desc } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { AuditLog } from '@/payload-types'

const DAY = 86_400_000

/** The filters of the audit log, as they stand in its address. `days` is null for all time. */
export function auditFilters(query: URLSearchParams) {
  const user = Number(query.get('user'))
  const days = query.get('days')
  return {
    user: Number.isInteger(user) && user > 0 && user < 2 ** 31 ? user : null,
    property: query.get('property') || null,
    tool: query.get('tool') || null,
    days: days === 'all' ? null : days === '7' || days === '90' ? Number(days) : 30,
    errors: query.get('errors') === '1',
  }
}
export type AuditFilters = ReturnType<typeof auditFilters>

type Args = Record<string, unknown> | null

/**
 * The properties an entry is about. A denied call reached none, so this reads what was asked for:
 * otherwise nobody could see which property someone tried.
 */
export function propertiesOf({ properties, args }: Pick<AuditLog, 'properties' | 'args'>) {
  const list = (properties ?? []) as string[]
  if (list.length) return list
  const { site_url, property_id, website_id } = (args as Args) ?? {}
  if (typeof site_url === 'string') return [site_url]
  if (typeof website_id === 'string') return [`umami/${website_id}`]
  if (typeof property_id === 'string')
    return [`properties/${property_id.replace('properties/', '')}`]
  return []
}

const table = (payload: Payload) => payload.db.tables.audit_log

const matching = ({ user, property, tool, days, errors }: AuditFilters) =>
  and(
    user ? sql`user_id = ${user}` : undefined,
    property
      ? sql`(properties @> ${JSON.stringify([property])}::jsonb
          or args->>'site_url' = ${property}
          or 'umami/' || (args->>'website_id') = ${property}
          or 'properties/' || replace(args->>'property_id', 'properties/', '') = ${property})`
      : undefined,
    tool ? sql`tool = ${tool}` : undefined,
    days ? sql`at >= ${new Date(Date.now() - days * DAY).toISOString()}` : undefined,
    errors ? sql`outcome <> 'ok'` : undefined,
  )

// Postgres gives numbers and times of this table as text.
const entry = (row: Record<string, unknown>) => {
  const number = (value: unknown) => (value === null ? null : Number(value))
  return {
    ...row,
    at: new Date(row.at as string).toISOString(),
    googleCalls: Number(row.googleCalls),
    resultChars: number(row.resultChars),
    durationMs: number(row.durationMs),
  } as unknown as AuditLog & { user: number | null }
}

/** What each column of the audit log sorts by, in the order of its table. */
export const auditSorts = [
  sql`at`,
  sql`lower(user_email)`,
  sql`lower(client_name)`,
  sql`tool`,
  // ponytail: a GA4 property sorts by its number, though the table shows its name.
  sql`coalesce(properties->>0, args->>'site_url', args->>'property_id', args->>'website_id', args->>'user', args->>'account')`,
  sql`source::text`,
  sql`outcome::text`,
]
/** Reads "-3" from the address: column 3, the last first. Null for anything else. */
export function auditSort(text: unknown) {
  const [, minus, column] = /^(-?)(\d)$/.exec(typeof text === 'string' ? text : '') ?? []
  return column && auditSorts[Number(column)]
    ? { column: Number(column), desc: minus === '-' }
    : null
}

const newestFirst = (payload: Payload) => [desc(table(payload).at), desc(table(payload).id)]

export async function auditPage(
  payload: Payload,
  filters: AuditFilters,
  page: number,
  size: number,
  sort: ReturnType<typeof auditSort> = null,
) {
  const { drizzle } = payload.db
  const [{ rows }, docs] = await Promise.all([
    drizzle.execute(
      sql`select count(*) as total from audit_log where ${matching(filters) ?? sql`true`}`,
    ),
    drizzle
      .select()
      .from(table(payload))
      .where(matching(filters))
      .orderBy(
        ...(sort
          ? [sql`${auditSorts[sort.column]} ${sort.desc ? sql`desc` : sql`asc`} nulls last`]
          : []),
        ...newestFirst(payload),
      )
      .limit(size)
      .offset((page - 1) * size),
  ])
  return { total: Number(rows[0].total), docs: docs.map(entry) }
}

/** Every matching entry, newest first, a batch at a time. One written meanwhile is not in it. */
export async function* auditEntries(payload: Payload, filters: AuditFilters, size = 1000) {
  const where = matching(filters)
  let after: { at: string; id: number } | undefined
  while (true) {
    const docs = await payload.db.drizzle
      .select()
      .from(table(payload))
      .where(and(where, after && sql`(at, id) < (${after.at}, ${after.id})`))
      .orderBy(...newestFirst(payload))
      .limit(size)
    if (docs.length) yield docs.map(entry)
    if (docs.length < size) return
    after = docs.at(-1) as unknown as { at: string; id: number }
  }
}

const columns: [string, (entry: AuditLog) => unknown][] = [
  ['Time (UTC)', ({ at }) => at.slice(0, 19).replace('T', ' ')],
  ['User', ({ userEmail }) => userEmail],
  ['App', ({ clientName }) => clientName],
  ['Tool or action', ({ tool }) => tool],
  ['Properties', (e) => propertiesOf(e).join(', ')],
  ['Source', ({ source }) => source],
  ['Google calls', ({ googleCalls }) => googleCalls],
  ['Characters', ({ resultChars }) => resultChars],
  ['Milliseconds', ({ durationMs }) => durationMs],
  ['Outcome', ({ outcome }) => outcome],
  ['Error', ({ error }) => error],
  ['Details', ({ args }) => args && JSON.stringify(args)],
]

/**
 * A spreadsheet runs a cell that starts like a formula, and people outside choose some of this text.
 * Excel in many countries also splits at semicolons, whatever the quotes say, so what follows one
 * (or a tab or a new line) is guarded like the start.
 */
const cell = (value: unknown) => {
  const text = String(value ?? '').replace(/(?<=^|[;\t\r\n])(?=[\s"']*[=+\-@])/g, "'")
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
const line = (cells: unknown[]) => `${cells.map(cell).join(',')}\r\n`

export const csvHead = `\uFEFF${line(columns.map(([name]) => name))}` // the mark makes Excel read UTF-8
export const csvLine = (entry: AuditLog) => line(columns.map(([, value]) => value(entry)))

const list = new Intl.ListFormat('en')
type Names = { whom: string; properties: string[]; args: Record<string, unknown> }

/** What each admin action did, after the name of who did it. */
const sentences: Record<string, (names: Names) => string> = {
  create_user: ({ whom, args }) =>
    `added ${whom} as ${args.role === 'admin' ? 'an admin' : 'a user'}`,
  edit_user: ({ whom, args }) =>
    args.was ? `changed the email of ${args.was} to ${whom}` : `changed the name of ${whom}`,
  change_role: ({ whom, args }) => `made ${whom} ${args.role === 'admin' ? 'an admin' : 'a user'}`,
  disable_user: ({ whom }) => `disabled ${whom}`,
  enable_user: ({ whom }) => `enabled ${whom}`,
  set_password: ({ whom }) => `set a new password for ${whom}`,
  reset_password: () => 'chose a new password through an email link',
  sign_out_apps: ({ whom }) => `signed ${whom} out of their AI apps`,
  delete_user: ({ whom }) => `deleted ${whom}`,
  assign_property: ({ whom, properties }) => `assigned ${list.format(properties)} to ${whom}`,
  unassign_property: ({ whom, properties }) => `removed ${list.format(properties)} from ${whom}`,
  connect_account: ({ args }) => `connected ${args.account}`,
  disconnect_account: ({ args }) => `disconnected ${args.account}`,
  enable_property: ({ properties }) => `switched on ${list.format(properties)}`,
  disable_property: ({ properties }) => `switched off ${list.format(properties)}`,
  resync: ({ properties, args }) =>
    `asked for a re-sync of ${list.format(properties)}, ${args.start} to ${args.end}`,
  sign_in: () => 'signed in',
}
/** Everything the log can hold that isn't a question. */
export const actions = Object.keys(sentences)

/** Such as "Safi assigned sc-domain:example.com to noor@example.com". */
export function whatHappened(entry: AuditLog, by: string, properties: string[]) {
  const args = ((entry.args as Args) ?? {}) as Record<string, unknown>
  const say = sentences[entry.tool]
  return say && `${by} ${say({ whom: String(args.user ?? 'a user'), properties, args })}`
}
