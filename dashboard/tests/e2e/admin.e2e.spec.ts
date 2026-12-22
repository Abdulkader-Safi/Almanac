import { expect, test, type Page } from '@playwright/test'

const password = 'correct horse'
const owner = { name: 'Owner', email: 'owner@example.com' }
const second = { name: 'Second Admin', email: 'second@example.com' }
const member = { name: 'Member', email: 'member@example.com' }

const adminPages = ['', '/connections', '/gsc', '/ga4', '/users', '/audit-log'].map(
  (path) => `/admin${path}`,
)

async function signIn(page: Page, email: string, secret = password) {
  await page.goto('/admin/sign-in')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(secret)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const overview = (page: Page) => page.getByRole('heading', { name: 'Overview' })

async function expectRefusedEverywhere(page: Page) {
  for (const path of adminPages) {
    await page.goto(path)
    await expect(page, path).toHaveURL('/admin/sign-in')
  }
}

// One story on one database: each test starts where the last one ended.
test.describe.configure({ mode: 'serial' })

test('an empty database offers the first admin, once', async ({ page, browser }) => {
  const late = await (await browser.newContext()).newPage()
  for (const p of [page, late]) {
    await p.goto('/admin')
    await expect(p.getByRole('heading', { name: 'Create the first admin' })).toBeVisible()
  }
  for (const p of [page, late]) {
    await p.getByLabel('Name').fill(owner.name)
    await p.getByLabel('Email').fill(p === page ? owner.email : 'late@example.com')
    await p.getByLabel('Password').fill(password)
    await p.getByRole('button', { name: 'Create admin' }).click()
    // The second one still had the form open. It gets the sign-in page and no account.
    await expect(
      p.getByRole('heading', { name: p === page ? 'Overview' : 'Sign in' }),
    ).toBeVisible()
  }
  await expect(page.getByRole('link', { name: 'Users 1' })).toBeVisible()

  for (const user of [
    { ...second, role: 'admin' },
    { ...member, role: 'user' },
  ]) {
    const res = await page.request.post('/api/users', { data: { ...user, password } })
    expect(res.status()).toBe(201)
  }
})

test('signed out, every admin page shows sign-in', async ({ page }) => {
  await expectRefusedEverywhere(page)
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})

test('a wrong password and an unknown email get the same message', async ({ page }) => {
  for (const [email, secret] of [
    [owner.email, 'nope'],
    ['stranger@example.com', password],
  ]) {
    await signIn(page, email, secret)
    await expect(page.getByText('Email or password is wrong')).toBeVisible()
    await expect(page.getByLabel('Email')).toHaveValue(email)
  }
})

test('a user account is refused on every admin page', async ({ page }) => {
  await signIn(page, member.email)
  await expect(page.getByText("This account can't open the dashboard")).toBeVisible()
  await expectRefusedEverywhere(page)
})

test('an admin made a user or disabled mid-session is out at once', async ({ page, browser }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  const other = await (await browser.newContext()).newPage()
  await signIn(other, second.email)
  await expect(overview(other)).toBeVisible()

  const change = (data: object) =>
    page.request.patch(`/api/users?where[email][equals]=${second.email}`, { data })

  expect((await change({ role: 'user' })).status()).toBe(200)
  await expectRefusedEverywhere(other)

  expect((await change({ role: 'admin', disabled: true })).status()).toBe(200)
  await expectRefusedEverywhere(other)
  await signIn(other, second.email)
  await expect(other.getByText('This account is disabled, ask your admin')).toBeVisible()

  // Moving between pages inside the app is checked too, not only a full load.
  expect((await change({ disabled: false })).status()).toBe(200)
  await other.goto('/admin')
  await expect(overview(other)).toBeVisible()
  expect((await change({ disabled: true })).status()).toBe(200)
  await other.getByRole('link', { name: 'Audit log' }).click()
  await expect(other).toHaveURL('/admin/sign-in')
})

test('the account menu signs out and ends the session', async ({ page, context }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  const cookies = await context.cookies()
  await page.getByRole('button', { name: owner.name }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL('/admin/sign-in')

  await context.addCookies(cookies) // a copied cookie is no use after sign-out
  await expectRefusedEverywhere(page)
})

test('ten wrong passwords lock the account', async ({ page }) => {
  for (let i = 0; i < 10; i++) {
    await page.request.post('/api/users/login', { data: { email: owner.email, password: 'nope' } })
  }
  await signIn(page, owner.email)
  await expect(page.getByText('Too many attempts, try again in 15 minutes')).toBeVisible()
})
