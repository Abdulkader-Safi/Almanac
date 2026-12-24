import type { Payload } from 'payload'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { DetailRow } from '@/components/ui/card-rows'
import { Link } from '@/components/ui/link'
import { Time } from '@/components/ui/time'
import { propertiesOf, whatHappened } from '@/lib/auditLog'
import type { AuditLog, User } from '@/payload-types'

import { EntryDrawer } from './filter'
import { OutcomeBadge, sources } from './outcome'

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col items-start gap-2 px-4 py-3">
    <h3 className="font-semibold">{title}</h3>
    {children}
  </section>
)
const Code = ({ children }: { children: ReactNode }) => (
  <pre className="w-full rounded-md border bg-muted p-3 font-mono text-small break-words whitespace-pre-wrap">
    {children}
  </pre>
)
const OpenUser = ({ user }: { user: User }) => (
  <Button variant="outline" asChild>
    <Link href={`/admin/users/${user.id}`}>Open {user.name}</Link>
  </Button>
)
const firstName = (user: User) => user.name.split(' ')[0]
const list = new Intl.ListFormat('en')

/** The names of what this user may ask about. */
async function mayAsk(payload: Payload, user: User) {
  if (user.role === 'admin') return 'Every property that is on.'
  const find = <T extends 'gsc-properties' | 'ga4-properties' | 'umami-properties'>(
    collection: T,
    ids: unknown,
  ) =>
    payload.find({
      collection,
      where: { id: { in: (ids ?? []) as number[] }, enabled: { equals: true } },
      pagination: false,
      depth: 0,
    })
  const [gsc, ga4, umami] = await Promise.all([
    find('gsc-properties', user.gscProperties),
    find('ga4-properties', user.ga4Properties),
    find('umami-properties', user.umamiProperties),
  ])
  const names = [
    ...gsc.docs.map(({ siteUrl }) => siteUrl),
    ...ga4.docs.map(({ displayName }) => `${displayName} (GA4)`),
    ...umami.docs.map(({ name }) => `${name} (Umami)`),
  ]
  return names.length ? list.format(names) : 'Nothing yet.'
}

export async function Entry({
  payload,
  entry,
  users,
  nameOf,
  closeHref,
}: {
  payload: Payload
  entry: AuditLog
  users: User[]
  nameOf: (property: string) => string
  closeHref: string
}) {
  const args = (entry.args ?? {}) as Record<string, unknown>
  const by = users.find(({ id }) => id === entry.user)
  const whom = users.find(({ id }) => id === args.userId)
  const properties = propertiesOf(entry).map(nameOf)
  const question = entry.kind === 'mcp_call'
  const denied = entry.outcome === 'denied'
  const app = question ? entry.clientName : 'they'
  const asked = Object.entries(args).filter(([, value]) => value !== null && value !== '')

  return (
    <EntryDrawer
      key={entry.id}
      id={entry.id}
      title={entry.tool}
      time={<Time value={entry.at} seconds />}
      badge={<OutcomeBadge outcome={entry.outcome} />}
      closeHref={closeHref}
    >
      <dl className="-mt-px">
        <DetailRow label={question ? 'User' : 'Done by'}>{entry.userEmail}</DetailRow>
        <DetailRow label={question ? 'App' : 'Where'}>{entry.clientName}</DetailRow>
        {properties.length > 0 && (
          <DetailRow
            label={denied ? 'Asked for' : properties.length > 1 ? 'Properties' : 'Property'}
          >
            {list.format(properties)}
          </DetailRow>
        )}
        {!question && typeof args.user === 'string' && (
          <DetailRow label="User">{args.user}</DetailRow>
        )}
        {!question && typeof args.account === 'string' && (
          <DetailRow label="Account">{args.account}</DetailRow>
        )}
        {question && (
          <>
            {entry.source !== 'none' && (
              <DetailRow label="Answered from">
                {entry.source === 'mixed' ? 'History and Google' : sources[entry.source]}
              </DetailRow>
            )}
            <DetailRow label="Google calls">{entry.googleCalls}</DetailRow>
            {!denied && (
              <DetailRow label="Size">
                {(entry.resultChars ?? 0).toLocaleString('en')} characters
              </DetailRow>
            )}
            <DetailRow label="Took">{(entry.durationMs ?? 0).toLocaleString('en')} ms</DetailRow>
          </>
        )}
      </dl>
      {entry.error && (
        <Block title={`What ${app} got back`}>
          <Code>{entry.error}</Code>
        </Block>
      )}
      {question && !denied && asked.length > 0 && (
        <Block title="Asked for">
          <Code>
            {asked
              .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
              .join('\n')}
          </Code>
        </Block>
      )}
      {denied && by && (
        <Block title={`${firstName(by)} can ask about`}>
          <p className="break-words text-muted-foreground">{await mayAsk(payload, by)}</p>
          <OpenUser user={by} />
        </Block>
      )}
      {!question && (
        <Block title="What happened">
          <p className="break-words">
            {whatHappened(entry, by ? firstName(by) : entry.userEmail, properties)}
          </p>
          {whom && <OpenUser user={whom} />}
        </Block>
      )}
    </EntryDrawer>
  )
}
