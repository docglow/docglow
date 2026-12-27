import { test, expect } from './fixtures/site'

test.describe('Health Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/health')
  })

  test('displays health grade and score', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Project Health')
    await expect(page.locator('main').getByText('D', { exact: true })).toBeVisible()
    await expect(page.getByText('64/100', { exact: true })).toBeVisible()
  })

  test('shows score bars for all categories', async ({ page }) => {
    await expect(page.locator('span.text-sm.w-36')).toHaveText([
      'Documentation', 'Testing', 'Freshness', 'Complexity', 'Naming', 'Orphan Detection',
    ])
  })

  test('overview tab shows stat cards', async ({ page }) => {
    await expect(page.getByText('Models Documented')).toBeVisible()
    await expect(page.getByText('Models Tested')).toBeVisible()
  })

  test('can switch to documentation tab', async ({ page }) => {
    await page.getByRole('button', { name: 'Documentation' }).click()
    await expect(page.getByText('Coverage by Folder')).toBeVisible()
  })

  test('can switch to testing tab', async ({ page }) => {
    await page.getByRole('button', { name: 'Testing' }).click()
    await expect(page.getByText('Models with tests')).toBeVisible()
  })

  test('can switch to complexity tab', async ({ page }) => {
    await page.getByRole('button', { name: 'Complexity' }).click()
    await expect(page.getByText('No models exceed any of these thresholds')).toBeVisible()
  })

  test('can switch to naming tab', async ({ page }) => {
    await page.getByRole('button', { name: 'Naming' }).click()
    const orders = page.getByRole('row').filter({ has: page.getByText('orders', { exact: true }) })
    await expect(orders).toContainText('^fct_ or ^dim_')
  })

  test('can switch to orphans tab', async ({ page }) => {
    await page.getByRole('button', { name: /Orphans/ }).click()
    await expect(page.getByRole('row', { name: /^metricflow_time_spine/ })).toBeVisible()
  })
})
