import config from '@payload-config'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import { LogoLockup, LogoMark } from '@/components/brand/logo'
import { MoonTable } from '@/components/brand/moon'
import { Alert } from '@/components/ui/alert'
import { ipOf } from '@/lib/attempts'
import { checkRequest } from '@/lib/oauth/authorize'
import { onThisComputer } from '@/lib/oauth/clients'

import { SignInForm } from './form'

export const metadata: Metadata = { title: 'Sign in' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function AuthorizePage({ searchParams }: Props) {
  const query = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([name, value]) =>
      [value ?? []].flat().map((one) => [name, one]),
    ),
  )
  const request = await checkRequest(await getPayload({ config }), query, ipOf(await headers()))

  return (
    <div className="flex min-h-dvh flex-col items-center">
      <main className="flex w-full flex-1 flex-col items-center justify-center gap-5 p-4 sm:p-6">
        {!request && (
          <div className="max-sm:hidden">
            <LogoLockup />
          </div>
        )}
        <div className="flex w-full max-w-100 flex-col gap-4 rounded-xl border bg-card p-5 shadow-card sm:p-6">
          {request ? (
            <>
              <div className="flex flex-col items-center gap-3.5">
                <div aria-hidden className="flex items-center gap-2.5">
                  <span className="flex size-12 items-center justify-center rounded-lg border border-input text-title">
                    {[...request.client.clientName][0].toUpperCase()}
                  </span>
                  <span className="flex gap-1">
                    {[0, 1, 2].map((dot) => (
                      <span key={dot} className="size-1 rounded-full bg-input" />
                    ))}
                  </span>
                  <LogoMark size={48} />
                </div>
                <h1 className="w-full text-center text-title wrap-anywhere">
                  {request.client.clientName} wants to read your analytics through Almanac
                </h1>
              </div>
              {onThisComputer(request.client.redirectUris) && (
                <Alert tone="warning" title="This sends you to an app on this computer">
                  Go on only if you just started it yourself.
                </Alert>
              )}
              <SignInForm request={query.toString()} />
              <p className="text-center text-small wrap-anywhere text-muted-foreground">
                You go back to {new URL(request.redirectUri).hostname} after this.
              </p>
            </>
          ) : (
            <div className="flex flex-col gap-1.5">
              <h1 className="text-title">This sign-in link is broken</h1>
              <p className="text-muted-foreground">Start again from your AI app.</p>
            </div>
          )}
        </div>
      </main>
      <MoonTable date={new Date()} className="mb-5 w-260 max-lg:hidden" />
    </div>
  )
}
