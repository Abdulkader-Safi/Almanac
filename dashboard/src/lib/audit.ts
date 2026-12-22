import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import type { AuditLog, User } from '@/payload-types'

/** The person an entry is about. */
export type Actor = Pick<User, 'id' | 'email'>

type Entry = Pick<AuditLog, 'kind' | 'tool'> &
  Partial<Omit<AuditLog, 'id' | 'user' | 'userEmail' | 'properties' | 'args'>> & {
    properties?: string[]
    args?: Record<string, unknown>
  }

/** Postgres refuses NUL and broken surrogates in JSON, and an AI app can send either. */
const clean = (value: unknown) =>
  JSON.parse(
    JSON.stringify(value, (_, v) =>
      typeof v === 'string' ? v.replace(/\0|\p{Surrogate}/gu, '') : v,
    ),
  )

/**
 * Adds an entry in the transaction of `req`, so a change and its entry are saved together or not at
 * all. Never put a password, token or key in `args`.
 */
export async function audit(
  req: Partial<PayloadRequest> & { payload: Payload },
  by: Actor,
  { args, ...entry }: Entry,
  gone = false,
) {
  await req.payload.create({
    collection: 'audit-log',
    data: {
      clientName: 'Dashboard',
      source: 'none',
      googleCalls: 0,
      outcome: 'ok',
      at: new Date().toISOString(),
      ...entry,
      ...(args && { args: clean(args) }),
      user: gone ? null : by.id,
      userEmail: by.email,
    },
    depth: 0,
    req,
  })
}

/** When each user last asked something, by user id. */
export async function lastQuestions(payload: Payload, user?: number) {
  const { rows } = await payload.db.drizzle.execute(sql`
    select user_id, max(at) as at from audit_log
    where kind = 'mcp_call' and user_id is not null
      ${user === undefined ? sql`` : sql`and user_id = ${user}`}
    group by user_id`)
  return new Map(rows.map((r) => [Number(r.user_id), new Date(r.at as string).toISOString()]))
}
