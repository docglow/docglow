import { test, expect, serveSiteData, siteData, type Locator } from './fixtures/site'

// Intent: Markdown list bullets in descriptions render as lists (Linear DOC-322).
// The list text follows the column doc block in https://github.com/docglow/docglow/issues/148.
const BULLETS = 'Classifies orders:\n\n- Food order, with:\n  - at least one food item\n- Drink order'
const NUMBERED = '99. Served\n100. Closed'
// A blank line between items wraps each checkbox in a <p>, so both shapes are needed.
const LOOSE_CHECKLIST = '- [x] Tested\n\n- [ ] Reviewed'
const TIGHT_CHECKLIST = '- [x] Documented\n- [ ] Signed off'

const markers = (items: Locator) =>
  items.evaluateAll(els => els.map(el => getComputedStyle(el).listStyleType))

test.describe('Lists in descriptions', () => {
  test.beforeEach(async ({ page }) => {
    const data = structuredClone(siteData)
    const orders = data.models['model.jaffle_shop.orders']
    const column = (name: string) => orders.columns.find((c: { name: string }) => c.name === name)
    orders.description = `${BULLETS}\n\nStages:\n\n${NUMBERED}\n\nChecks:\n\n${LOOSE_CHECKLIST}\n\nRelease:\n\n${TIGHT_CHECKLIST}`
    column('order_id').description = BULLETS
    column('customer_id').description = NUMBERED
    await serveSiteData(page, data)
    await page.goto('/#/model/model.jaffle_shop.orders')
    // The markers are read once, so the descriptions have to be on the page first.
    await expect(page.locator('main table .column-description ol')).toBeVisible()
  })

  test('shows bullets, nested bullets and numbers, and only the checkbox on checklists', async ({ page }) => {
    const description = page.locator('main .markdown-body').first()
    expect(await markers(description.locator('> ul:first-of-type > li'))).toEqual(['disc', 'disc'])
    expect(await markers(description.locator('ul ul > li'))).toEqual(['circle'])
    expect(await markers(description.locator('ol > li'))).toEqual(['decimal', 'decimal'])
    expect(await markers(description.locator('li:has(input)'))).toEqual(['none', 'none', 'none', 'none'])
  })

  test('shows markers in column cells and leaves room for a three-digit number', async ({ page }) => {
    const cells = page.locator('main table .column-description')
    expect(await markers(cells.first().locator('ul:not(ul ul) > li'))).toEqual(['disc', 'disc'])

    const list = cells.locator('ol')
    expect(await markers(list.locator('> li'))).toEqual(['decimal', 'decimal'])
    // The cell scrolls sideways, so a marker wider than the list's padding is cut off.
    const { padding, widest } = await list.evaluate(el => {
      const context = document.createElement('canvas').getContext('2d')!
      context.font = getComputedStyle(el.firstElementChild!).font
      return { padding: parseFloat(getComputedStyle(el).paddingLeft), widest: context.measureText('100. ').width }
    })
    expect(padding).toBeGreaterThanOrEqual(widest)
  })
})
