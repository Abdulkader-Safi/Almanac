import { Badge } from '@/components/ui/badge'
import { CardHeader } from '@/components/ui/card'
import { DetailRow } from '@/components/ui/card-rows'

import { titles, type Kind, type Options } from './data'

export const AccountBadge = ({ disabled }: { disabled: boolean }) =>
  disabled ? <Badge>Disabled</Badge> : <Badge tone="success">Active</Badge>

/** What an admin account can ask about. It has no list of its own. */
export function EveryProperty({ options }: { options: Options }) {
  return (
    <>
      <CardHeader
        title="Can ask about"
        detail="Admins see every property that is on, now and later"
      />
      <dl>
        {(Object.keys(titles) as Kind[]).map((kind) => (
          <DetailRow key={kind} label={titles[kind]}>
            {options[kind].filter((p) => p.on).length} of {options[kind].length} on
          </DetailRow>
        ))}
      </dl>
    </>
  )
}
