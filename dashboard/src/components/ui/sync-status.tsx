import { Badge, type Tone } from './badge'
import { Progress } from './progress'

const states = {
  synced: ['success', 'Synced'],
  queued: ['info', 'Queued'],
  paused: ['warning', 'Paused, quota'],
  failed: ['destructive', 'Failed'],
  off: ['neutral', 'Off'],
} satisfies Record<string, [Tone, string]>

/** The sync state of one property. */
export function SyncStatus(
  props: { status: keyof typeof states } | { status: 'backfilling'; percent: number },
) {
  if (props.status === 'backfilling') {
    return (
      <span className="flex items-center gap-2 text-small font-medium">
        <Progress value={props.percent} label="Backfill" />
        {props.percent}%
      </span>
    )
  }
  const [tone, label] = states[props.status]
  return <Badge tone={tone}>{label}</Badge>
}
