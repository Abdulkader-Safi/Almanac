'use client'

import Link from 'next/link'
import { useActionState } from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'

import { choosePassword } from './actions'

export function BrokenLink() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-title">This link doesn&apos;t work any more</h1>
        <p className="text-muted-foreground">
          A link works once, for 1 hour, and a newer one replaces it.
        </p>
      </div>
      <Button size="lg" asChild>
        <Link href="/forgot-password">Get a new link</Link>
      </Button>
    </div>
  )
}

export function ResetForm({ token }: { token: string }) {
  const [{ done, broken, error }, action, pending] = useActionState(choosePassword, {})
  if (broken) return <BrokenLink />
  if (done) {
    return (
      <div role="status" className="flex flex-col gap-1.5">
        <h1 className="text-title">Your password is changed</h1>
        <p className="text-muted-foreground">
          Go back to your AI app and sign in with the new one.
        </p>
      </div>
    )
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <h1 className="text-title">Choose a new password</h1>
      <input type="hidden" name="token" value={token} />
      <Input
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        error={error}
      />
      <label className="flex cursor-pointer items-center gap-2">
        <Checkbox name="apps" />
        Sign out my AI apps too
      </label>
      <Button size="lg" disabled={pending}>
        Save password
      </Button>
    </form>
  )
}
