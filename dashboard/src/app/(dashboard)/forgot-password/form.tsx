'use client'

import { useActionState } from 'react'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { askForLink } from './actions'

export function ForgotForm() {
  const [{ sent, locked, email }, action, pending] = useActionState(askForLink, {})
  if (sent) {
    return (
      <div role="status" className="flex flex-col gap-1.5">
        <h1 className="text-title">Check your email</h1>
        <p className="wrap-anywhere text-muted-foreground">
          If {email} has an account, a link to choose a new password is on its way. It works for 1
          hour. Look in the spam folder if you don&apos;t see it.
        </p>
      </div>
    )
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-title">Forgot password</h1>
        <p className="text-muted-foreground">We email you a link to choose a new one.</p>
      </div>
      {locked && (
        <Alert role="alert" tone="warning" title="Too many attempts, try again in 15 minutes" />
      )}
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        defaultValue={email}
      />
      <Button size="lg" disabled={pending}>
        Email me a link
      </Button>
    </form>
  )
}
