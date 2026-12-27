import { readFileSync } from 'node:fs'
import { test, expect, type Locator, type Page } from '@playwright/test'

// Serve the checked-in fixture so the spec doesn't depend on a generated
// docglow-data.json being present in dist/. Its relationships are the ones
// `docglow generate --enable-erd` writes for examples/jaffle-shop:
//   order_items.order_id     → orders.order_id
//   orders.customer_id       → stg_customers.customer_id
//   stg_order_items.order_id → stg_orders.order_id
const fixture = readFileSync(new URL('./fixtures/docglow-data.json', import.meta.url), 'utf-8')

const ORDERS = 'model.jaffle_shop.orders'
const ORDER_ITEMS = 'model.jaffle_shop.order_items'
const STG_CUSTOMERS = 'model.jaffle_shop.stg_customers'

const tables = (page: Page) => page.locator('[data-erd-node-id]')
const table = (page: Page, uid: string) => page.locator(`[data-erd-node-id="${uid}"]`)
const lines = (page: Page) => page.locator('[data-erd-edge-id]')

interface KeyColumn {
  readonly uid: string
  readonly column: string
}

/**
 * How far, in px at 100% zoom, each end of the `from` → `to` line is from its key
 * column's row: `dx` to the nearer side of the row, `dy` outside its height.
 */
async function lineEndOffsets(page: Page, from: KeyColumn, to: KeyColumn) {
  // One evaluate, so fit-to-view can't move the canvas between readings.
  return page.evaluate(
    ([from, to]) => {
      const line = document.querySelector<SVGPathElement>(
        `[aria-label="Edge from ${from.uid} to ${to.uid}"] path:not([stroke="transparent"])`,
      )!
      const zoom = line.getScreenCTM()!.a
      const offset = (length: number, key: KeyColumn) => {
        const end = line.getPointAtLength(length).matrixTransform(line.getScreenCTM()!)
        const row = [...document.querySelectorAll(`[data-erd-node-id="${key.uid}"] span`)]
          .find((span) => span.textContent === key.column)!
          .parentElement!.getBoundingClientRect()
        return {
          dx: Math.min(Math.abs(end.x - row.left), Math.abs(end.x - row.right)) / zoom,
          dy: Math.max(row.top - end.y, end.y - row.bottom, 0) / zoom,
        }
      }
      return { from: offset(0, from), to: offset(line.getTotalLength(), to) }
    },
    [from, to] as const,
  )
}

test.describe('ERD Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/docglow-data.json', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fixture,
    }))
  })

  // DOC-222: the ERD opens on a landing screen; picking a model focuses the canvas on it.
  test('opens the focused canvas from the sidebar through a suggested model', async ({ page }) => {
    await page.goto('/#/')
    await page.getByRole('button', { name: 'ERD', exact: true }).click()

    const main = page.locator('main')
    await expect(main.getByRole('heading', { name: 'ERD Explorer' })).toBeVisible()
    await main.getByRole('button', { name: /^orders .*2 relationships$/ }).click()

    await expect(page).toHaveURL(/#\/erd\?focus=model\.jaffle_shop\.orders&depth=2$/)
    await expect(table(page, ORDERS)).toBeVisible()
  })

  // DOC-99: lines attach to the key column rows, not just to the table.
  test('draws each related table with a line joining the key columns', async ({ page }) => {
    await page.goto(`/#/erd?focus=${ORDERS}`)

    await expect(tables(page)).toHaveCount(3)
    for (const uid of [ORDER_ITEMS, ORDERS, STG_CUSTOMERS]) {
      await expect(table(page, uid)).toBeVisible()
    }
    await expect(lines(page)).toHaveCount(2)

    const joins: [KeyColumn, KeyColumn][] = [
      [{ uid: ORDER_ITEMS, column: 'order_id' }, { uid: ORDERS, column: 'order_id' }],
      [{ uid: ORDERS, column: 'customer_id' }, { uid: STG_CUSTOMERS, column: 'customer_id' }],
    ]
    for (const [from, to] of joins) {
      const ends = await lineEndOffsets(page, from, to)
      for (const end of [ends.from, ends.to]) {
        expect(end.dx).toBeLessThan(3)
        expect(end.dy).toBe(0)
      }
    }
  })

  // DOC-222: depth sets how many relationships away from the focus the canvas reaches.
  test('depth slider widens the canvas and its counts', async ({ page }) => {
    await page.goto(`/#/erd?focus=${ORDER_ITEMS}&depth=1`)
    const main = page.locator('main')

    // The focus bar and the canvas bar each show the count.
    await expect(main.getByText('2 tables · 1 relationships')).toHaveCount(2)
    await expect(table(page, ORDERS)).toBeVisible()
    await expect(table(page, STG_CUSTOMERS)).toHaveCount(0)

    await main.getByRole('slider', { name: 'Focus depth' }).press('ArrowRight')

    await expect(main.getByText('3 tables · 2 relationships')).toHaveCount(2)
    await expect(table(page, STG_CUSTOMERS)).toBeVisible()
    await expect(lines(page)).toHaveCount(2)
  })

  // DOC-215: Compact shows the header only, Keys the key columns, Full every column.
  test('node state control changes which columns the tables show', async ({ page }) => {
    await page.goto(`/#/erd?focus=${ORDERS}`)
    const control = page.getByRole('group', { name: 'Node state' })
    // Resolves only while exactly one button is pressed.
    const pressed = control.getByRole('button', { pressed: true })
    const orders = table(page, ORDERS)
    const keyColumn = orders.getByText('customer_id', { exact: true })
    const otherColumn = orders.getByText('order_total', { exact: true })

    await expect(pressed).toHaveText('Keys')
    await expect(keyColumn).toBeVisible()
    await expect(otherColumn).toHaveCount(0)

    await control.getByRole('button', { name: 'Full' }).click()
    await expect(pressed).toHaveText('Full')
    await expect(keyColumn).toBeVisible()
    await expect(otherColumn).toBeVisible()

    await control.getByRole('button', { name: 'Compact' }).click()
    await expect(pressed).toHaveText('Compact')
    await expect(orders).toBeVisible()
    await expect(keyColumn).toHaveCount(0)
    await expect(otherColumn).toHaveCount(0)
  })

  // Asked for on #194: `ui.erd.line_ends: shared` turns separate line ends off.
  // In Compact both of orders' lines attach to the middle of its side, so
  // moving stg_customers past its left side brings the two together there.
  for (const [setting, apart] of [['separate', 8], ['shared', 0]] as const) {
    test(`lines that attach to one point end ${apart} px apart with line_ends ${setting}`, async ({ page }) => {
      const data = JSON.parse(fixture)
      data.ui = { ...data.ui, erd: { line_ends: setting } }
      await page.route('**/docglow-data.json', route => route.fulfill({ json: data }))
      await page.goto(`/#/erd?focus=${ORDERS}`)
      await page.getByRole('group', { name: 'Node state' }).getByRole('button', { name: 'Compact' }).click()

      const customers = await table(page, STG_CUSTOMERS).boundingBox()
      const items = await table(page, ORDER_ITEMS).boundingBox()
      const grip = { x: customers!.x + customers!.width / 2, y: customers!.y + customers!.height / 2 }
      await page.mouse.move(grip.x, grip.y)
      await page.mouse.down()
      await page.mouse.move(items!.x + items!.width / 2, grip.y + 80, { steps: 10 })
      await page.mouse.up()

      const endAtOrders = (aria: string, atStart: boolean) =>
        page.locator(`[aria-label="${aria}"] path:not([stroke="transparent"])`).first()
          .evaluate((line: SVGPathElement, atStart) => {
            const { x, y } = line.getPointAtLength(atStart ? 0 : line.getTotalLength())
            return { x, y }
          }, atStart)
      const fromItems = () => endAtOrders(`Edge from ${ORDER_ITEMS} to ${ORDERS}`, false)
      const toCustomers = () => endAtOrders(`Edge from ${ORDERS} to ${STG_CUSTOMERS}`, true)
      await expect.poll(async () => (await fromItems()).x - (await toCustomers()).x).toBeCloseTo(0, 1)
      expect(Math.abs((await fromItems()).y - (await toCustomers()).y)).toBeCloseTo(apart, 1)
    })
  }

  // DOC-99: tables can be dragged to rearrange the diagram, and their lines go with them.
  test('a table and its line follow the pointer while it is held', async ({ page }) => {
    await page.goto(`/#/erd?focus=${ORDERS}`)
    const orders = table(page, ORDERS)
    await expect(orders).toBeVisible()
    const start = (await orders.boundingBox())!
    const grab = { x: start.x + start.width / 2, y: start.y + 10 }

    await page.mouse.move(grab.x, grab.y)
    await page.mouse.down()
    // React Flow starts the drag on the first move past 1 px and measures from there.
    await page.mouse.move(grab.x + 2, grab.y)
    await page.mouse.move(grab.x + 82, grab.y + 60, { steps: 4 })

    const heldOffset = async () => {
      const box = (await orders.boundingBox())!
      return { x: Math.round(box.x - start.x), y: Math.round(box.y - start.y) }
    }
    await expect.poll(heldOffset).toEqual({ x: 80, y: 60 })
    const ends = await lineEndOffsets(
      page,
      { uid: ORDERS, column: 'customer_id' },
      { uid: STG_CUSTOMERS, column: 'customer_id' },
    )
    for (const end of [ends.from, ends.to]) {
      expect(end.dx).toBeLessThan(3)
      expect(end.dy).toBe(0)
    }

    await page.mouse.up()
    expect(await heldOffset()).toEqual({ x: 80, y: 60 })
  })

  // DOC-218: the minimap is a small copy of the diagram.
  test('minimap shows every table where the canvas has it', async ({ page }) => {
    await page.goto(`/#/erd?focus=${ORDERS}`)
    const shapes = page.locator('.react-flow__minimap-node')
    await expect(shapes).toHaveCount(3)

    const leftToRight = async (locator: Locator) => {
      const boxes = await locator.evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().x),
      )
      return boxes.map((_, i) => i).sort((a, b) => boxes[a] - boxes[b])
    }
    expect(await leftToRight(shapes)).toEqual(await leftToRight(tables(page)))
  })

  // DOC-221: each model page has an ERD tab. `orders` is on both of these with one
  // key row, order_id on the first and customer_id on the second.
  test("line joins the new key columns on going to another model's ERD tab", async ({ page }) => {
    await page.goto(`/#/model/${ORDER_ITEMS}`)
    await page.locator('main').getByRole('button', { name: 'ERD', exact: true }).click()
    await expect(table(page, ORDER_ITEMS)).toBeVisible()
    await expect(lines(page)).toHaveCount(1)

    await page.goto(`/#/model/${STG_CUSTOMERS}`)
    await expect(table(page, STG_CUSTOMERS)).toBeVisible()
    await expect(lines(page)).toHaveCount(1)
    const ends = await lineEndOffsets(
      page,
      { uid: ORDERS, column: 'customer_id' },
      { uid: STG_CUSTOMERS, column: 'customer_id' },
    )
    for (const end of [ends.from, ends.to]) {
      expect(end.dx).toBeLessThan(3)
      expect(end.dy).toBe(0)
    }
  })
})
