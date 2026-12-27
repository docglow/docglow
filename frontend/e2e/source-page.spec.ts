import { test, expect } from './fixtures/site'

test.describe('Source Detail Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    // Expand Sources folder in sidebar
    const sidebar = page.getByRole('complementary')
    await sidebar.getByRole('button', { name: /sources/ }).click()
    // Expand the "ecom" sub-folder
    await sidebar.getByRole('button', { name: /ecom/ }).click()
    // Click a specific source
    await sidebar.getByRole('button', { name: 'raw_customers' }).click()
    await page.waitForURL(/#\/source\//)
  })

  test('displays source name', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('ecom.raw_customers')
  })

  test('shows columns heading and table', async ({ page }) => {
    const main = page.locator('main')
    await expect(main.getByRole('heading', { name: /Columns/ })).toBeVisible()
    await expect(main.locator('table').first()).toBeVisible()
  })

  test('shows source metadata', async ({ page }) => {
    const main = page.locator('main')
    await expect(main.getByText('jaffle_shop.raw', { exact: true })).toBeVisible()
    await expect(main.getByText('One record per person who has purchased one or more items')).toBeVisible()
  })
})

test.describe('Source Not Found', () => {
  test('shows not found message for invalid source id', async ({ page }) => {
    await page.goto('/#/source/nonexistent-source-id')
    await expect(page.getByText(/not found/i)).toBeVisible()
  })
})
