import { test, expect } from './fixtures/site'

test.describe('Responsive Layout', () => {
  test('desktop layout shows sidebar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/')

    const sidebar = page.getByRole('complementary')
    await expect(sidebar).toBeVisible()
  })

  test('overview heading renders on narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto('/')

    await expect(page.getByRole('heading', { name: 'jaffle_shop' })).toBeVisible()
  })

  test('model page is usable on tablet viewport', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/#/model/model.jaffle_shop.orders')

    await expect(page.locator('h1')).toContainText('orders')
    const main = page.locator('main')
    await expect(main.getByRole('button', { name: /Columns/ })).toBeVisible()
  })
})
