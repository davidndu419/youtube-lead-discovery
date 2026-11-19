import { expect, test } from '@playwright/test'

test('shell exposes the complete planned navigation', async ({ page, isMobile }) => {
  await page.goto('/')

  await expect(
    page.getByRole('heading', { name: /a reliable base for youtube lead discovery/i }),
  ).toBeVisible()

  if (isMobile) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click()
  }

  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Quota Guard' })).toBeVisible()
})

test('shell reaches an honest placeholder route', async ({ page, isMobile }) => {
  await page.goto('/')

  if (isMobile) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click()
    await expect(
      page.getByRole('dialog', { name: 'Application navigation' }),
    ).toBeVisible()
    await page.getByRole('dialog').getByRole('link', { name: 'Campaigns' }).click()
  } else {
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Campaigns' })
      .click()
  }

  await expect(page.getByRole('heading', { name: 'Campaigns' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Not implemented yet' })).toBeVisible()
})
