import { createHash } from 'node:crypto'
import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type PayloadRequest,
  type Where,
} from 'payload'

import { lock } from '../lock'
import { hash, secret } from './authorize'

const HOUR = 3_600_000
const ACCESS = HOUR
const REFRESH = 30 * 24 * HOUR
/** ChatGPT sends the same refresh token twice at almost the same moment. Both get an answer. */
const GRACE = 30_000

const from = (ms: number) => new Date(Date.now() + ms).toISOString()
const past = (date: string) => Date.parse(date) <= Date.now()
const idOf = (value: number | { id: number }) => (typeof value === 'object' ? value.id : value)

/** Token work for one user happens one at a time, so a sign-out can't miss a token being made. */
async function forUser<T>(
  payload: Payload,
  user: number,
  work: (req: PayloadRequest) => Promise<T>,
) {
  const req = await createLocalReq({}, payload)
  await initTransaction(req)
  try {
    await lock(req, `tokens-${user}`)
    const result = await work(req)
    await commitTransaction(req)
    return result
  } catch (error) {
    await killTransaction(req)
    throw error
  }
}

const revoke = (req: PayloadRequest, where: Where) =>
  req.payload.update({
    collection: 'oauth-tokens',
    where: { and: [where, { revokedAt: { exists: false } }] },
    data: { revokedAt: from(0) },
    req,
  })

/** Ends every AI app sign-in of this user, in the transaction of `req`. */
export async function signOutApps(req: PayloadRequest, user: number) {
  await lock(req, `tokens-${user}`)
  await revoke(req, { user: { equals: user } })
  // A code that was not exchanged yet would let the app back in.
  await req.payload.delete({
    collection: 'oauth-codes',
    where: { user: { equals: user }, usedAt: { exists: false } },
    req,
  })
}

/** The AI apps this user is signed in with, by name. */
export async function appsOf(payload: Payload, user: number) {
  const { docs } = await payload.find({
    collection: 'oauth-tokens',
    where: {
      user: { equals: user },
      type: { equals: 'refresh' },
      revokedAt: { exists: false },
      lastUsedAt: { exists: false },
      expiresAt: { greater_than: from(0) },
    },
    pagination: false,
    depth: 1,
    sort: 'createdAt',
  })
  const names = docs.map(({ client }) => (typeof client === 'object' ? client.clientName : ''))
  return [...new Set(names)]
}

async function issue(req: PayloadRequest, client: number, user: number, familyId: string) {
  const [access, refresh] = [secret(), secret()]
  for (const [type, token, life] of [
    ['access', access, ACCESS],
    ['refresh', refresh, REFRESH],
  ] as const) {
    const data = { tokenHash: hash(token), type, client, user, familyId, expiresAt: from(life) }
    await req.payload.create({ collection: 'oauth-tokens', data, req })
  }
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS / 1000,
    refresh_token: refresh,
  }
}

const enabled = async (req: PayloadRequest, id: number) => {
  const user = await req.payload.findByID({
    collection: 'users',
    id,
    depth: 0,
    disableErrors: true,
    req,
  })
  return Boolean(user && !user.disabled)
}

const refused = { error: 'invalid_grant' }

async function exchangeCode(payload: Payload, form: URLSearchParams) {
  const where = { codeHash: { equals: hash(form.get('code')!) } }
  const find = async (req?: PayloadRequest) =>
    (await payload.find({ collection: 'oauth-codes', where, depth: 1, limit: 1, req })).docs[0]
  const code = await find()
  if (!code || typeof code.client !== 'object') return refused
  const verifier = form.get('code_verifier')!
  if (
    code.client.clientId !== form.get('client_id') ||
    code.redirectUri !== form.get('redirect_uri') ||
    createHash('sha256').update(verifier).digest('base64url') !== code.codeChallenge
  ) {
    return refused
  }
  const client = code.client.id
  const user = idOf(code.user)
  const familyId = code.codeHash
  return forUser(payload, user, async (req) => {
    const now = await find(req)
    if (!now) return refused
    if (now.usedAt) {
      // Someone has a copy of the code. Whatever it gave out stops working.
      await revoke(req, { familyId: { equals: familyId } })
      return refused
    }
    if (past(now.expiresAt) || !(await enabled(req, user))) return refused
    await payload.update({
      collection: 'oauth-codes',
      id: now.id,
      data: { usedAt: from(0) },
      req,
    })
    return issue(req, client, user, familyId)
  })
}

async function refresh(payload: Payload, form: URLSearchParams) {
  const where = {
    tokenHash: { equals: hash(form.get('refresh_token')!) },
    type: { equals: 'refresh' },
  }
  const find = async (req?: PayloadRequest) =>
    (await payload.find({ collection: 'oauth-tokens', where, depth: 1, limit: 1, req })).docs[0]
  const token = await find()
  if (!token || typeof token.client !== 'object') return refused
  if (token.client.clientId !== form.get('client_id')) return refused
  const client = token.client.id
  const user = idOf(token.user)
  return forUser(payload, user, async (req) => {
    const now = await find(req)
    if (!now || now.revokedAt || past(now.expiresAt)) return refused
    if (now.lastUsedAt && Date.now() - Date.parse(now.lastUsedAt) > GRACE) {
      await revoke(req, { familyId: { equals: now.familyId } })
      return refused
    }
    if (!(await enabled(req, user))) return refused
    if (!now.lastUsedAt) {
      const data = { lastUsedAt: from(0) }
      await payload.update({ collection: 'oauth-tokens', id: now.id, data, req })
    }
    return issue(req, client, user, now.familyId)
  })
}

const needs = {
  authorization_code: ['client_id', 'code', 'code_verifier', 'redirect_uri'],
  refresh_token: ['client_id', 'refresh_token'],
}

/** The answer to `POST /oauth/token`: new tokens, or an RFC 6749 `error`. */
export async function answerToken(payload: Payload, form: URLSearchParams) {
  const type = form.get('grant_type')
  if (!type) return { error: 'invalid_request' }
  if (type !== 'authorization_code' && type !== 'refresh_token') {
    return { error: 'unsupported_grant_type' }
  }
  if (!needs[type].every((name) => form.get(name) && form.getAll(name).length === 1)) {
    return { error: 'invalid_request' }
  }
  return type === 'authorization_code' ? exchangeCode(payload, form) : refresh(payload, form)
}

/** Signs one app out, given either of its tokens. Silent when the token means nothing. */
export async function revokeToken(payload: Payload, form: URLSearchParams) {
  const { docs } = await payload.find({
    collection: 'oauth-tokens',
    where: { tokenHash: { equals: hash(form.get('token') ?? '') } },
    depth: 1,
    limit: 1,
  })
  const token = docs[0]
  if (!token || typeof token.client !== 'object') return
  if (token.client.clientId !== form.get('client_id')) return
  await forUser(payload, idOf(token.user), (req) =>
    revoke(req, { familyId: { equals: token.familyId } }),
  )
}
