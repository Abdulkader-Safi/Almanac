'use client'

import { useActionState } from 'react'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { signIn } from './actions'

const problems = {
  wrong: <Alert role="alert" tone="destructive" title="Email or password is wrong" />,
  disabled: (
    <Alert role="alert" tone="destructive" title="This account is disabled, ask your admin" />
  ),
  locked: <Alert role="alert" tone="warning" title="Too many attempts, try again in 15 minutes" />,
  // Only when the app was removed while this page was open.
  broken: (
    <Alert role="alert" tone="destructive" title="This sign-in link is broken">
      Start again from your AI app.
    </Alert>
  ),
}

/** `request` is the query string the AI app sent. */
export function SignInForm({ request }: { request: string }) {
  const [{ problem, email }, action, pending] = useActionState(signIn, {})
  const locked = problem === 'locked'
  return (
    <form action={action} className="flex flex-col gap-4">
      {problem && problems[problem]}
      <input type="hidden" name="request" value={request} />
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        disabled={locked}
        defaultValue={email}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        disabled={locked}
        error={problem === 'wrong'}
      />
      {/* In a new tab: this page holds what the AI app asked for. */}
      <a href="/forgot-password" target="_blank" className="self-end text-primary hover:underline">
        Forgot password?
      </a>
      <Button size="lg" disabled={pending || locked}>
        Sign in
      </Button>
    </form>
  )
}
