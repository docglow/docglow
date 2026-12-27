import { test, expect, type Page } from './fixtures/site'

const ORDERS = 'model.jaffle_shop.orders'
const RAW_ORDERS = 'source.jaffle_shop.ecom.raw_orders'

const node = (page: Page, uid: string) => page.getByTestId(`rf__node-${uid}`)
// By type, because the layer bands behind the graph are nodes to React Flow too.
const drawnNodes = (page: Page) => page.getByTestId(/^rf__node-(model|source|exposure)\./)

test.describe('Lineage Page', () => {
  // The page has opened on a model picker since e5d709f. GitHub #72 made a pick pin
  // the model, so that several can share one graph.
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
    await expect(drawnNodes(page)).toHaveCount(10)

    await main.getByRole('button', { name: 'Types', exact: true }).click()
    await main.getByRole('button', { name: 'source', exact: true }).click()

    await expect(drawnNodes(page)).toHaveCount(1)
    await expect(node(page, RAW_ORDERS)).toBeVisible()
  })

  // docs/migrating-from-dbt-docs.md, "Interactive lineage graph": the graph can be zoomed.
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
