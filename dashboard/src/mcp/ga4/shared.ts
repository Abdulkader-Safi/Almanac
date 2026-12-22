import { z } from 'zod'

import { GSC_TIME_ZONE } from '@/lib/dates'
import type { Ga4Asking } from '@/lib/planner/askGa4'
import type { Ga4Property } from '@/payload-types'

import { TIME_LIMIT, type Context } from '../gsc/shared'
import { ToolError } from '../tool'

export const propertyId = z
  .string()
  .regex(/^(properties\/)?\d{1,20}$/, 'property_id is a number, as list_my_properties gives it.')
  .describe('The property, exactly as list_my_properties gives it.')

const name = z.string().regex(/^[\w:[\]]{1,120}$/, "isn't a name from ga4_metadata")
export const dimensions = z.array(name).max(9)
export const metrics = z.array(name).min(1).max(10)
export const fieldName = name

/**
 * The property someone asks about, if they may. One that doesn't exist gets the same words as one that
 * isn't theirs.
 */
export async function ga4Property({ payload, scope, log }: Context, property_id: string) {
  const { docs } = await payload.find({
    collection: 'ga4-properties',
    where: {
      propertyId: { equals: `properties/${property_id.replace('properties/', '')}` },
      id: { in: scope.ga4Ids },
    },
    depth: 0,
    limit: 1,
  })
  const property: Ga4Property | undefined = docs[0]
  if (!property) throw new ToolError("This property isn't available to you", 'denied')
  log.properties = [property.propertyId]
  return property
}

/** Google's own fallback for a property without a time zone. */
export const zoneOf = (property: Ga4Property) => property.timeZone || GSC_TIME_ZONE

/** What a request to Google needs. */
export const needFor = ({ log }: Context, property: Ga4Property) =>
  ({
    property: property.id,
    propertyId: property.propertyId,
    signal: AbortSignal.timeout(TIME_LIMIT),
    onCall: () => {
      log.googleCalls++
    },
  }) satisfies Ga4Asking
