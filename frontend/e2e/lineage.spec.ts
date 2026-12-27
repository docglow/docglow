import { test, expect, type Page } from './fixtures/site'

const ORDERS = 'model.jaffle_shop.orders'
const RAW_ORDERS = 'source.jaffle_shop.ecom.raw_orders'

const node = (page: Page, uid: string) => page.getByTestId(`rf__node-${uid}`)

test.describe('Lineage Page', () => {
  // GitHub #72: the page opens on a model picker; the graph appears once a model is pinned.
  test('opens on a model picker with the project totals', async ({ page }) => {
    await page.goto('/#/lineage')
    const main = page.locator('main')

    await expect(main.getByRole('heading', { name: 'Lineage Explorer' })).toBeVisible()
    await expect(main.getByText('22 total nodes · 23 edges')).toBeVisible()

    await main.getByRole('button', { name: /^orders models\/marts/ }).click()

    await expect(page).toHaveURL(/#\/lineage\?pins=model\.jaffle_shop\.orders&/)
    await expect(node(page, ORDERS)).toBeVisible()
  })

  // README, "Interactive lineage explorer": the graph can be filtered.
  test('type filter narrows the graph to the chosen resource type', async ({ page }) => {
    await page.goto(`/#/lineage?pins=${ORDERS}`)
    const main = page.locator('main')
    await expect(main.getByText('10 nodes · 12 edges')).toBeVisible()

    await main.getByRole('button', { name: 'Types', exact: true }).click()
    await main.getByRole('button', { name: 'source', exact: true }).click()

    await expect(main.getByText('1 nodes · 0 edges')).toBeVisible()
    await expect(node(page, RAW_ORDERS)).toBeVisible()
    await expect(node(page, ORDERS)).toHaveCount(0)
  })

  // README, "Interactive lineage explorer": the graph can be explored, zoom included.
  test('zoom controls move the outer nodes out of view and back', async ({ page }) => {
    await page.goto(`/#/lineage?pins=${ORDERS}`)
    const control = (name: string) => page.locator('main').getByRole('button', { name })
    const press = async (name: string, times: number) => {
      for (let i = 0; i < times; i++) await control(name).click()
    }
    // The leftmost node, so zooming in on the middle of the graph pushes it out.
    const outer = node(page, RAW_ORDERS)
    // A node wholly in view can measure just under 1, from sub-pixel rounding.
    const whole = { ratio: 0.99 }

    await expect(outer).toBeInViewport(whole)
    await press('Zoom In', 5)
    await expect(outer).not.toBeInViewport()
    await press('Zoom Out', 5)
    await expect(outer).toBeInViewport(whole)

    await press('Zoom In', 5)
    await expect(outer).not.toBeInViewport()
    await control('Fit View').click()
    await expect(outer).toBeInViewport(whole)
  })
})
