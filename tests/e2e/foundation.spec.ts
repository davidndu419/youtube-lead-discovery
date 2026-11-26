import { expect, test } from '@playwright/test'

test('a protected route redirects a logged-out visitor to sign-in', async ({ page }) => {
  await page.goto('/campaigns')

  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
})

test('sign-up and recovery routes expose real validated forms', async ({ page }) => {
  await page.goto('/sign-up')
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()

  await page.getByLabel('Your name').fill('A')
  await page.getByLabel('Email address').fill('not-an-email')
  await page.getByLabel('Password', { exact: true }).fill('short')
  await page.getByLabel('Confirm password').fill('different')
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByText('Enter a valid email address.')).toBeVisible()
  await expect(page.getByText('Passwords do not match.')).toBeVisible()

  await page.goto('/forgot-password')
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
})

test('an invalid reset session provides a safe recovery action', async ({ page }) => {
  await page.goto('/reset-password')
  await expect(
    page.getByRole('heading', { name: 'Recovery link unavailable' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Request a new link' })).toBeVisible()
})
