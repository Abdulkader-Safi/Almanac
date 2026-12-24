'use client'

import { useActionState } from 'react'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'

import { changePassword } from '../../actions'

const problems = {
  wrong: 'This is not your current password.',
  locked: 'Too many attempts, try again in 15 minutes.',
  disabled: 'This account is disabled, ask your admin.',
}

/** React empties the form after each try, also after a wrong one. */
export function PasswordForm({ email }: { email: string }) {
  const [{ problem, error, done }, action, pending] = useActionState(changePassword, {})
  return (
    <form action={action} className="flex max-w-100 flex-col items-start gap-4 px-4 pt-1 pb-4">
      {done && (
        <Alert role="status" tone="success" title="Your password is changed" className="w-full">
          Other browsers are signed out.
        </Alert>
      )}
      {/* Password managers need it to know which account this is. */}
      <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
      <Input
        label="Current password"
        name="current"
        type="password"
        autoComplete="current-password"
        required
        error={problem && problems[problem]}
      />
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
      <Button disabled={pending}>Change password</Button>
    </form>
  )
}
