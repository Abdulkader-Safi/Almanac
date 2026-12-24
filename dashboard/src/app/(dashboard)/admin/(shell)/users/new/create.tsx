'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { Page } from '@/components/shell/page'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { PickRow } from '@/components/ui/card-rows'
import { CodeField } from '@/components/ui/code-field'
import { CopyButton } from '@/components/ui/copy-button'
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Link } from '@/components/ui/link'
import { api, type Problem } from '@/lib/api'

import { firstName, titles, type Kind, type Options } from '../data'
import { AccountFields, icons, none, toggled } from '../fields'
import { EveryProperty } from '../shared'

export function CreateUser({
  options,
  suggested,
  mcpAddress,
}: {
  options: Options
  suggested: string
  mcpAddress: string
}) {
  const router = useRouter()
  const [account, setAccount] = useState({ name: '', email: '', role: 'user' as 'admin' | 'user' })
  const [password, setPassword] = useState(suggested)
  const [picked, setPicked] = useState(none)
  const [problem, setProblem] = useState<Problem>({})
  const [created, setCreated] = useState(false)
  const [pending, start] = useTransition()
  const admin = account.role === 'admin'

  const create = () =>
    start(async () => {
      const lists = admin ? {} : picked
      const answer = await api('POST', 'users', JSON.stringify({ ...account, password, ...lists }))
      setProblem(answer)
      if (!answer.error) setCreated(true)
    })

  return (
    <Page
      title="Create a user"
      parent={{ href: '/admin/users', label: 'Users' }}
      aside={
        <>
          <Button asChild variant="outline">
            <Link href="/admin/users">Cancel</Link>
          </Button>
          <Button form="account" disabled={pending || created}>
            Create user
          </Button>
        </>
      }
    >
      {problem.error && !['name', 'email', 'password'].some((f) => problem.fields?.[f]) && (
        <Alert tone="destructive" role="alert" title={problem.error} />
      )}
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-full shrink-0 md:w-90">
          <Card>
            <CardHeader title="Account" />
            <AccountFields
              value={account}
              onChange={setAccount}
              errors={problem.fields}
              onSubmit={create}
              roleHint="Admins open this dashboard and see every property."
            >
              <Input
                label="Password"
                required
                autoComplete="off"
                spellCheck={false}
                hint="You send it yourself. Almanac sends no email."
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                error={problem.fields?.password}
              />
            </AccountFields>
          </Card>
        </div>
        {admin ? (
          <div className="min-w-[min(100%,--spacing(90))] flex-1">
            <Card>
              <EveryProperty options={options} />
            </Card>
          </div>
        ) : (
          (Object.keys(titles) as Kind[]).map((kind) => {
            const on = options[kind].filter((p) => p.on)
            return (
              <div key={kind} className="min-w-[min(100%,--spacing(90))] flex-1">
                <Card>
                  <CardHeader
                    title={titles[kind]}
                    detail={`${picked[kind].length} of ${on.length} picked`}
                  />
                  {on.map((p) => (
                    <PickRow
                      key={p.id}
                      property={p.name}
                      type={p.detail}
                      history={p.history}
                      checked={picked[kind].includes(p.id)}
                      onCheckedChange={() =>
                        setPicked({ ...picked, [kind]: toggled(picked[kind], p.id) })
                      }
                    />
                  ))}
                  {!on.length && (
                    <EmptyState icon={icons[kind]} title={`No ${titles[kind]} are on`}>
                      Turn one on under{' '}
                      {kind === 'umamiProperties' ? 'Umami' : 'Google connections'}, then assign it
                      here.
                    </EmptyState>
                  )}
                </Card>
              </div>
            )
          })
        )}
      </div>
      <Dialog
        open={created}
        onOpenChange={() => {
          router.push('/admin/users')
          router.refresh()
        }}
      >
        <DialogContent
          title={`${firstName(account.name)} can sign in now`}
          description={`Send these to ${firstName(account.name)}. The password shows only this once.`}
          footer={
            <>
              <CopyButton
                label="Copy all with steps"
                value={[
                  'Ask your AI app about your Search Console and Analytics data:',
                  '',
                  `1. In the settings of Claude or ChatGPT, add a custom connector with this address: ${mcpAddress}`,
                  '2. When the sign-in page opens, use this email and password.',
                  '',
                  `Email: ${account.email}`,
                  `Password: ${password}`,
                  '',
                  `The same email and password open your numbers at ${mcpAddress.replace(/mcp$/, 'admin')}`,
                ].join('\n')}
              />
              <DialogClose asChild>
                <Button>Done</Button>
              </DialogClose>
            </>
          }
        >
          <CodeField label="MCP address" value={mcpAddress} />
          <CodeField label="Email" value={account.email} />
          <CodeField label="Password" value={password} />
        </DialogContent>
      </Dialog>
    </Page>
  )
}
