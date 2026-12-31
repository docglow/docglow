import { test, expect, serveSiteData, siteData, type Page } from './fixtures/site'

// DOC-83: tag chips filter models across the site, and the choice is kept in
// the URL so a filtered view can be shared. Bug report: a tag link followed in
// an open tab, or picked at the bare address, silently showed every model.

const sidebar = (page: Page) => page.locator('aside')

// exact: a folder can share a tag's name, and its button adds a count ("staging 6").
const tagChip = (page: Page, tag: string) =>
  sidebar(page).getByRole('button', { name: tag, exact: true })

const footer = (page: Page, models: string) =>
  sidebar(page).getByText(`${models} models · 6 sources · 3 exposures`, { exact: true })

/** Reloads the address the page wrote, then opens it in a new tab. */
async function expectLinkRestores(page: Page, models: string) {
  const link = page.url()
  await page.reload()
  await expect(footer(page, models)).toBeVisible()

  const newTab = await page.context().newPage()
  await serveSiteData(newTab, siteData)
  await newTab.goto(link)
  await expect(footer(newTab, models)).toBeVisible()
  return newTab
}

test.describe('Tag Filtering', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
  })

  test('sidebar displays tag chips when tags exist', async ({ page }) => {
    await expect(sidebar(page).getByText('Tags')).toBeVisible()
    for (const tag of ['finance', 'staging', 'marketing', 'daily']) {
      await expect(tagChip(page, tag)).toBeVisible()
    }
  })

  test('clicking a tag chip filters the sidebar model list', async ({ page }) => {
    const model = (name: string) => sidebar(page).getByRole('button', { name, exact: true })
    await sidebar(page).getByRole('button', { name: 'Expand All' }).click()
    await expect(model('orders')).toBeVisible()
    await expect(model('products')).toBeVisible()

    await tagChip(page, 'finance').click()

    await expect(tagChip(page, 'finance')).toHaveClass(/bg-primary/)
    await expect(footer(page, '3 of 13')).toBeVisible()
    await expect(model('orders')).toBeVisible()
    await expect(model('products')).toHaveCount(0)
  })

  test('clicking Clear removes the tag filter', async ({ page }) => {
    await tagChip(page, 'finance').click()
    await expect(footer(page, '3 of 13')).toBeVisible()

    await sidebar(page).getByRole('button', { name: 'Clear' }).click()

    await expect(footer(page, '13')).toBeVisible()
  })

  test('tag filter persists in URL params', async ({ page }) => {
    await tagChip(page, 'staging').click()
    await expect(page).toHaveURL(/tags=staging/)

    await expectLinkRestores(page, '4 of 13')
  })

  // Unfiltered, the Overview shows no model table at all — the list it used to
  // render was raw manifest order mislabelled as "Recent Models" (DOC-297).
  test('overview page shows filtered models heading when tags active', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'jaffle_shop' })).toBeVisible()
    await expect(page.getByText('Filtered Models')).toHaveCount(0)

    await tagChip(page, 'finance').click()

    await expect(page.getByText('Filtered Models')).toBeVisible()
  })

  test('multiple tags can be selected', async ({ page }) => {
    await tagChip(page, 'finance').click()
    await tagChip(page, 'staging').click()

    await expect(tagChip(page, 'finance')).toHaveClass(/bg-primary/)
    await expect(tagChip(page, 'staging')).toHaveClass(/bg-primary/)
    await expect(footer(page, '7 of 13')).toBeVisible()
    await expect(page).toHaveURL(/tags=finance%2Cstaging/)
  })
})

test('tag filter restores from URL params on load', async ({ page }) => {
  await page.goto('/#/?tags=finance')

  await expect(tagChip(page, 'finance')).toHaveClass(/bg-primary/)
  await expect(footer(page, '3 of 13')).toBeVisible()
})

// What a site built before the fix wrote when a tag was picked at /: alone, with
// the page opened next, and with a later pick there. Mail tools add their own part.
for (const [old, moved, models] of [
  ['/?tags=finance', '/#/?tags=finance', '3 of 13'],
  ['/?tags=finance&utm_source=mail', '/?utm_source=mail#/?tags=finance', '3 of 13'],
  ['/?tags=finance&tagMode=exclude#/lineage', '/#/lineage?tags=finance&tagMode=exclude', '10 of 13'],
  ['/?tags=finance#/lineage?tags=staging', '/#/lineage?tags=staging', '4 of 13'],
]) {
  test(`an older link still filters: ${old}`, async ({ page }) => {
    await page.goto(old)
    await expect(footer(page, models)).toBeVisible()
    await expect(page).toHaveURL(moved)

    await sidebar(page).getByRole('button', { name: 'Clear' }).click()
    await expectLinkRestores(page, '13')
  })
}

test('a tag picked at a column link keeps the page and the column', async ({ page }) => {
  await page.goto('/#/model/model.jaffle_shop.orders#col-order_total')
  await tagChip(page, 'finance').click()

  const newTab = await expectLinkRestores(page, '3 of 13')

  await expect(newTab.getByRole('heading', { name: 'orders', exact: true })).toBeVisible()
  await expect(newTab.locator('#col-order_total')).toBeInViewport()
})

test('a tag link followed in an open tab replaces the filter', async ({ page }) => {
  await page.goto('/')
  await expect(footer(page, '13')).toBeVisible()

  await page.goto('/#/?tags=finance')
  await expect(footer(page, '3 of 13')).toBeVisible()
  await expect(page.getByText('Filtered Models')).toBeVisible()

  await page.goto('/#/lineage?tags=finance&tagMode=exclude')
  await expect(footer(page, '10 of 13')).toBeVisible()

  await page.goto('/#/?tags=staging')
  await expect(footer(page, '4 of 13')).toBeVisible()
  await expect(tagChip(page, 'finance')).not.toHaveClass(/bg-primary/)
})

test('Back and Forward apply the tag link they return to', async ({ page }) => {
  await page.goto('/')
  await page.goto('/#/?tags=finance')
  await page.goto('/#/?tags=staging')
  await expect(footer(page, '4 of 13')).toBeVisible()

  await page.goBack()
  await expect(footer(page, '3 of 13')).toBeVisible()
  await page.goBack()
  await expect(footer(page, '13')).toBeVisible()
  await page.goForward()
  await expect(footer(page, '3 of 13')).toBeVisible()
  await page.goForward()
  await expect(footer(page, '4 of 13')).toBeVisible()
})

// The app's own page changes carry no tags, so the filter has to outlive them.
test('the tag filter stays on while moving around the site', async ({ page }) => {
  await page.goto('/')
  await tagChip(page, 'finance').click()

  await page.locator('main').getByRole('cell', { name: 'customers' }).click()
  await expect(page).toHaveURL(/\/model\/model\.jaffle_shop\.customers\?tags=finance$/)
  await expect(footer(page, '3 of 13')).toBeVisible()

  await sidebar(page).getByRole('button', { name: 'Lineage', exact: true }).click()
  await expect(page).toHaveURL(/\/lineage\?tags=finance$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/model\//)
  await expect(footer(page, '3 of 13')).toBeVisible()
})

// Pinning rewrites the address from the router's copy, which still has the tags.
test('a cleared tag stays out of the link when a model is pinned', async ({ page }) => {
  await page.goto('/#/lineage?tags=finance')
  await sidebar(page).getByRole('button', { name: 'Clear' }).click()

  await page.locator('main').getByRole('button', { name: /^orders/ }).click()
  await expect(page).toHaveURL(/\/lineage\?pins=model\.jaffle_shop\.orders&depth=2&dir=both$/)

  await expectLinkRestores(page, '13')
})
