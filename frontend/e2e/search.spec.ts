import { test, expect } from './fixtures/site'

test.describe('Search', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
  })

  test('opens search modal by clicking search button', async ({ page }) => {
    await page.getByText('Search...').click()
    const searchInput = page.getByPlaceholder('Search models, columns, sources...')
    await expect(searchInput).toBeVisible()
  })

  test('search returns results for valid query', async ({ page }) => {
    await page.getByText('Search...').click()
    const searchInput = page.getByPlaceholder('Search models, columns, sources...')
    await searchInput.fill('order')
    await expect(page.locator('ul li').getByText('stg_orders', { exact: true })).toBeVisible()
  })

  test('closes search modal with Escape', async ({ page }) => {
    await page.getByText('Search...').click()
    const searchInput = page.getByPlaceholder('Search models, columns, sources...')
    await expect(searchInput).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(searchInput).not.toBeVisible()
  })

  test('selecting search result navigates to model page', async ({ page }) => {
    await page.getByText('Search...').click()
    const searchInput = page.getByPlaceholder('Search models, columns, sources...')
    await searchInput.fill('customers')
    await page.locator('ul li button').filter({ hasText: 'stg_customers' }).click()
    await expect(page).toHaveURL(/#\/model\/model\.jaffle_shop\.stg_customers$/)
  })
})
