import { expect, test, type Page } from '@playwright/test'

// Collect browser errors (crashes while drawing the page) so a test fails on them.
function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  return errors
}

test('sign-in page shows the sign-in form', async ({ page }) => {
  const errors = watchErrors(page)
  const res = await page.goto('/login')
  expect(res?.status()).toBe(200)
  await expect(page.locator('input[autocomplete="username"]')).toBeVisible()
  await expect(page.locator('input[type="password"]')).toBeVisible()
  await expect(page.locator('button[type="submit"]').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('the eye shows and hides the typed password', async ({ page }) => {
  await page.goto('/login')
  const field = page.locator('#login-password')
  const eye = page.getByRole('button', { name: 'Show password' })
  await field.fill('made-up-1')
  await expect(field).toHaveAttribute('type', 'password')
  await eye.click()
  await expect(field).toHaveAttribute('type', 'text')
  await expect(eye).toHaveAttribute('aria-pressed', 'true')
  await expect(field).toHaveValue('made-up-1')
  await eye.click()
  await expect(field).toHaveAttribute('type', 'password')
  await expect(page).toHaveURL(/\/login$/)
})

test('home page loads', async ({ page }) => {
  const errors = watchErrors(page)
  const res = await page.goto('/')
  expect(res?.status()).toBe(200)
  await expect(page.locator('body')).not.toBeEmpty()
  expect(errors).toEqual([])
})

// Screens that need a signed-in user must send a visitor to the sign-in page.
for (const path of ['/orders/PO', '/orders/SO', '/my-map', '/customs/custody', '/templates']) {
  test(`${path} sends a signed-out visitor to sign-in`, async ({ page }) => {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.locator('input[type="password"]')).toBeVisible()
  })
}

for (const path of ['/signup', '/forgot', '/reset']) {
  test(`${path} opens for a signed-out visitor`, async ({ page }) => {
    const errors = watchErrors(page)
    const res = await page.goto(path)
    expect(res?.status()).toBe(200)
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.locator('main, form, h1').first()).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('the sign-in page leads to registration and forgot password', async ({ page }) => {
  await page.goto('/login')
  await expect(page.locator('a[href="/signup"]')).toBeVisible()
  await expect(page.locator('a[href="/forgot"]')).toBeVisible()
})
