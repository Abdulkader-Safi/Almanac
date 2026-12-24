import { Badge, type Tone } from '@/components/ui/badge'
import type { AuditLog } from '@/payload-types'

export const sources = {
  history: 'History',
  google: 'Google',
  mixed: 'Both',
  umami: 'Umami',
  none: 'None',
}

const outcomes: Record<AuditLog['outcome'], [Tone, string]> = {
  ok: ['success', 'OK'],
  denied: ['warning', 'Denied'],
  error: ['destructive', 'Error'],
}

export function OutcomeBadge({ outcome }: Pick<AuditLog, 'outcome'>) {
  const [tone, word] = outcomes[outcome]
  return <Badge tone={tone}>{word}</Badge>
}
