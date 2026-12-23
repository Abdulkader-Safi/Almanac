import type { Metadata } from 'next'
import { connection } from 'next/server'

import { AuthPage } from '@/components/shell/auth-page'
import { mailOn } from '@/lib/mail'

import { ForgotForm } from './form'

export const metadata: Metadata = { title: 'Forgot password' }

export default async function ForgotPasswordPage() {
  await connection() // the image is built without the mail settings
  return (
    <AuthPage>
      {mailOn() ? (
        <ForgotForm />
      ) : (
        <div className="flex flex-col gap-1.5">
          <h1 className="text-title">Forgot password</h1>
          <p className="text-muted-foreground">
            Ask your admin to set a new password for you. This Almanac doesn&apos;t send email.
          </p>
        </div>
      )}
    </AuthPage>
  )
}
