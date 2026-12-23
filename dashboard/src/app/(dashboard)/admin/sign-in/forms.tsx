'use client'

import Link from 'next/link'
import { useActionState } from 'react'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'

import { createFirstAdmin, signIn } from '../actions'

const problems = {
  wrong: <Alert role="alert" tone="destructive" title="Email or password is wrong" />,
  locked: (
    <Alert role="alert" tone="destructive" title="Too many attempts, try again in 15 minutes" />
  ),
  disabled: (
    <Alert role="alert" tone="destructive" title="This account is disabled, ask your admin" />
  ),
  'not-admin': (
    <Alert role="alert" tone="warning" title="This account can't open the dashboard">
      Use it to sign in from your AI app instead.
    </Alert>
  ),
}

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, {})
  return (
    <form action={action} className="flex flex-col gap-4">
      <h1 className="text-title">Sign in</h1>
      {state.problem && problems[state.problem]}
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        defaultValue={state.email}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={state.problem === 'wrong'}
      />
      <div className="flex items-center justify-between gap-4">
        <label className="flex cursor-pointer items-center gap-2">
          <Checkbox name="keep" defaultChecked={state.keep ?? true} />
          Keep me signed in
        </label>
        <Link href="/forgot-password" className="text-primary hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button size="lg" disabled={pending}>
        Sign in
      </Button>
    </form>
  )
}

export function CreateAdminForm() {
  const [{ errors, name, email }, action, pending] = useActionState(createFirstAdmin, {})
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-title">Create the first admin</h1>
        <p className="text-muted-foreground">This page shows once, while Almanac has no admin.</p>
      </div>
      <Input
        label="Name"
        name="name"
        autoComplete="name"
        required
        defaultValue={name}
        error={errors?.name}
      />
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        defaultValue={email}
        error={errors?.email}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        error={errors?.password}
      />
      <Button size="lg" disabled={pending}>
        Create admin
      </Button>
    </form>
  )
}
