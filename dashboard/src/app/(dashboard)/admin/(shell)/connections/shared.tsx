import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Time } from '@/components/ui/time'

import { AddServiceAccount } from './actions'
import type { ConnectionView } from './data'

export function StatusBadge({ connection }: { connection: ConnectionView }) {
  if (connection.status === 'disconnected') return <Badge>Disconnected</Badge>
  if (connection.status === 'needs_attention')
    return <Badge tone="destructive">Needs attention</Badge>
  if (connection.only) return <Badge tone="warning">{connection.only} only</Badge>
  return <Badge tone="success">Connected</Badge>
}

/** A plain link on purpose: next/link would prefetch it, and it starts a Google sign-in. */
export const connectHref = (email?: string) =>
  `/api/google/connect${email ? `?email=${encodeURIComponent(email)}` : ''}`

/** Signs in to Google again, or takes a new key for a service account. */
export function Reconnect({
  connection: { kind, email },
  label = 'Reconnect',
  ...props
}: {
  connection: Pick<ConnectionView, 'kind' | 'email'>
  label?: string
  variant?: 'default' | 'outline'
  size?: 'default' | 'sm'
}) {
  if (kind === 'service_account') return <AddServiceAccount label="Upload new key" {...props} />
  return (
    <Button asChild {...props}>
      <a href={connectHref(email)}>{label}</a>
    </Button>
  )
}

/** "Google ended this login on 2026-12-20", or the saved error when it is something else. */
export function WhatEnded({
  connection: { lastError, lastWorkedAt },
}: {
  connection: ConnectionView
}) {
  const text = (lastError ?? 'This login stopped working.').replace(/\.$/, '')
  if (!lastWorkedAt || !lastError?.startsWith('Google ended')) return text
  return (
    <>
      {text} on <Time value={lastWorkedAt} dateOnly />
    </>
  )
}
