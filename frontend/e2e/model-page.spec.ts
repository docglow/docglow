import { test, expect } from './fixtures/site'

test.describe('Model Detail Page', () => {
  // Scope tab interactions to main content to avoid sidebar conflicts
  const mainSelector = 'main'

  test.beforeEach(async ({ page }) => {
    // Straight to the model under test — these specs are about the model page,
    // not about how the landing page happens to link to it.
    await page.goto('/#/model/model.jaffle_shop.orders')
  })

  test('displays model name and materialization badge', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('orders')
    await expect(page.locator('main').getByText('Table', { exact: true })).toBeVisible()
  })

  test('displays schema and path info', async ({ page }) => {
    await expect(page.getByText('jaffle_shop.main', { exact: true })).toBeVisible()
    await expect(page.getByText('models/marts/orders.sql', { exact: true })).toBeVisible()
  })

  test('shows columns tab by default with column table', async ({ page }) => {
    const main = page.locator(mainSelector)
    const columnsTab = main.getByRole('button', { name: /Columns/ })
    await expect(columnsTab).toBeVisible()
    await expect(main.locator('table').getByText('order_id', { exact: true })).toBeVisible()
  })

  test('can switch to SQL tab', async ({ page }) => {
    const main = page.locator(mainSelector)
    await main.getByRole('button', { name: 'SQL', exact: true }).click()
    await expect(main.getByRole('button', { name: 'Compiled', exact: true })).toBeVisible()
    await expect(main.getByRole('button', { name: 'Raw', exact: true })).toBeVisible()
  })

  // The site data has this model's raw SQL but no compiled SQL.
  test('SQL tab shows content or no-sql message', async ({ page }) => {
    const main = page.locator(mainSelector)
    await main.getByRole('button', { name: 'SQL', exact: true }).click()
    await expect(main.getByText('No SQL available.')).toBeVisible()

    await main.getByRole('button', { name: 'Raw', exact: true }).click()
    await expect(main.locator('pre code')).toContainText("{{ ref('stg_orders') }}")
  })

  test('can switch to lineage tab', async ({ page }) => {
    const main = page.locator(mainSelector)
    await main.getByRole('button', { name: 'Lineage', exact: true }).click()
    // The model, one it is built from and one built from it.
    for (const model of ['orders', 'stg_orders', 'customers']) {
      await expect(main.getByTestId(`rf__node-model.jaffle_shop.${model}`)).toBeVisible()
    }
  })

  test('can switch to tests tab', async ({ page }) => {
    const main = page.locator(mainSelector)
    await main.getByRole('button', { name: /Tests/ }).click()
    await expect(main.locator('table').getByText('unique_orders_order_id')).toBeVisible()
  })
})

test.describe('Model Not Found', () => {
  test('shows not found message for invalid model id', async ({ page }) => {
    await page.goto('/#/model/nonexistent-model-id')
    await expect(page.getByText('Model not found')).toBeVisible()
  })
})
