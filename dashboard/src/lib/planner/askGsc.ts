import { searchconsole, type searchconsole_v1 } from 'googleapis/build/src/apis/searchconsole'
import type { Payload } from 'payload'

import { callGoogle } from '../google/limiter'
import type { Need } from './gsc'
import { withLogin } from './withLogin'

/** One question to Search Console about a property, with its login, inside its quota. */
export const askGsc = <T>(
  payload: Payload,
  { property, signal, onCall }: Pick<Need, 'property' | 'signal' | 'onCall'>,
  source: 'gsc' | 'gsc_inspect',
  ask: (
    api: searchconsole_v1.Searchconsole,
    options: { signal?: AbortSignal; retry: false },
  ) => Promise<{ data: T }>,
) =>
  withLogin(payload, { collection: 'gsc-properties', id: property }, async (auth) => {
    const api = searchconsole({ version: 'v1', auth })
    const call = () => {
      onCall?.()
      return ask(api, { signal, retry: false })
    }
    return (await callGoogle(payload, { source, propertyRef: property }, call, signal)).data
  })
