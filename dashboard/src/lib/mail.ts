import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Payload } from 'payload'

import { inSyncZone, zone } from '../jobs/nightly'
import { publicUrl } from './publicUrl'

const env = process.env
const sender = () => env.SMTP_FROM || env.SMTP_USER

/** Without these settings Almanac sends nothing, and passwords are reset by an admin. */
export const mailOn = () => Boolean(env.SMTP_HOST && sender())

/** For Payload's mail adapter. */
export function smtp() {
  const port = Number(env.SMTP_PORT) || 465
  const secure = port === 465
  return {
    defaultFromAddress: sender()!,
    defaultFromName: 'Almanac',
    skipVerify: true, // the build has no network. "Send test email" checks the settings.
    transportOptions: {
      host: env.SMTP_HOST,
      port,
      secure,
      ...(env.SMTP_USER && {
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
        requireTLS: !secure, // never send the password over an open line
      }),
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    },
  }
}

type Data = Record<string, string>
export type Email = {
  /** A pair of files in `src/emails`, .html and .txt. docs/email-brief.md lists what each can use. */
  name:
    | 'reset-password'
    | 'password-changed'
    | 'connection-lost'
    | 'sync-failed'
    | 'requests-failed'
    | 'test-email'
  data: Data
  /** One for each time the part between `row:start` and `row:end` is repeated. */
  rows?: Data[]
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
const fill = (text: string, data: Data, safe = escape) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => safe(data[key] ?? ''))

const rowPart = /<!-- row:start -->([\s\S]*?)<!-- row:end -->\n?/
const morePart = /<!-- more:start -->([\s\S]*?)<!-- more:end -->\n?/

export async function render({ name, data, rows = [] }: Email) {
  const all = {
    ...data,
    homeUrl: publicUrl('/'),
    logoReversedUrl: publicUrl('/email-logo-reversed.png'), // for a dark background, 35 x 32
  }
  const read = (type: string) =>
    readFile(path.join(process.cwd(), 'src/emails', `${name}.${type}`), 'utf8')
  /** Row by row, so text from Google or a question is never read as a placeholder itself. */
  const build = (file: string, safe?: typeof escape) => {
    const [before, row = '', after = ''] = file
      .replace(morePart, data.moreCount ? '$1' : '')
      .split(rowPart)
    return [
      fill(before, all, safe),
      ...rows.map((one) => fill(row, { ...all, ...one }, safe)),
      fill(after, all, safe),
    ].join('')
  }
  const [html, text] = await Promise.all([read('html'), read('txt')])
  const title = /<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? 'Almanac'
  const plain = (value: string) => value
  return {
    subject: fill(title, all, plain).replace(/\s+/g, ' ').trim(),
    html: build(html),
    text: build(text, plain),
  }
}

/** Throws when the mail server doesn't take it. */
export async function send(payload: Payload, to: string | string[], email: Email) {
  await payload.sendEmail({ to, ...(await render(email)) })
}

/** What went wrong with the mail server, in words an admin can act on. */
export function mailProblem(error: unknown) {
  const { code, response } = (error ?? {}) as { code?: string; response?: string }
  if (code === 'EAUTH') return 'The mail server refused SMTP_USER or SMTP_PASSWORD.'
  if (response) return `The mail server said: ${response}`
  return `Almanac couldn't reach the mail server at ${env.SMTP_HOST}. Check SMTP_HOST and SMTP_PORT.`
}

/** `send` for mail that nobody waits for. A failure goes to the log, never to the caller. */
export async function trySend(payload: Payload, to: string | string[], email: Email) {
  try {
    await send(payload, to, email)
    return true
  } catch (error) {
    payload.logger.warn(`Could not send "${email.name}": ${mailProblem(error)}`)
    return false
  }
}

/** "December 23, 2026 at 10:42 AM (Kuwait time)", on the clock of the nightly sync. */
export function when(at: string | Date | null | undefined) {
  if (!at) return 'never'
  const date = new Date(at)
  const text = date.toLocaleString('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: zone(),
  })
  return `${text.replace(/\s/g, ' ')} (${inSyncZone(date).place} time)` // Node puts a rare space before AM
}

export const sendTest = (payload: Payload, to: string) =>
  send(payload, to, {
    name: 'test-email',
    data: { smtpHost: env.SMTP_HOST!, fromAddress: sender()!, sentAt: when(new Date()) },
  })

export async function tellPasswordChanged(
  payload: Payload,
  user: { email: string; name?: unknown },
) {
  if (!mailOn()) return
  await trySend(payload, user.email, {
    name: 'password-changed',
    data: {
      name: String(user.name ?? ''),
      email: user.email,
      changedAt: when(new Date()),
      resetPageUrl: publicUrl('/forgot-password'),
    },
  })
}
