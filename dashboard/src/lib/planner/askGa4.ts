import {
  analyticsadmin,
  type analyticsadmin_v1alpha,
} from 'googleapis/build/src/apis/analyticsadmin'
import { analyticsdata, type analyticsdata_v1beta } from 'googleapis/build/src/apis/analyticsdata'
import type { OAuth2Client } from 'google-auth-library'
import type { Payload } from 'payload'

import { callGoogle } from '../google/limiter'
import type { Asking } from './ensure'
import { withLogin } from './withLogin'

export type Ga4Asking = Asking & {
  property: number
  /** Google's name for it, "properties/123456789". */
  propertyId: string
}
type Ask<T> = (
  api: { data: analyticsdata_v1beta.Analyticsdata; admin: analyticsadmin_v1alpha.Analyticsadmin },
  options: { signal?: AbortSignal; retry: false },
) => Promise<{ data: T }>

/** One question to Google Analytics with a login that is already chosen, inside the quota. */
export async function askGa4With<T>(
  payload: Payload,
  auth: OAuth2Client,
  { property, sync, signal, onCall }: Ga4Asking,
  ask: Ask<T>,
) {
  const data = analyticsdata({ version: 'v1beta', auth })
  const admin = analyticsadmin({ version: 'v1alpha', auth }) // v1beta has no annotations
  const call = () => {
    onCall?.()
    return ask({ data, admin }, { signal, retry: false })
  }
  const quota = { source: 'ga4', propertyRef: property, sync } as const
  return (await callGoogle(payload, quota, call, signal)).data
}

export const askGa4 = <T>(payload: Payload, need: Ga4Asking, ask: Ask<T>) =>
  withLogin(payload, { collection: 'ga4-properties', id: need.property }, (auth) =>
    askGa4With(payload, auth, need, ask),
  )
