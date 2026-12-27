import { test, expect, type Page } from './fixtures/site'

// DOC-83: tag chips filter models across the site, and the choice is kept in
// the URL so a filtered view can be shared.

const sidebar = (page: Page) => page.locator('aside')

// exact: a folder can share a tag's name, and its button adds a count ("staging 6").
const tagChip = (page: Page, tag: string) =>
  sidebar(page).getByRole('button', { name: tag, exact: true })

const footer = (page: Page, models: string) =>
  sidebar(page).getByText(`${models} models · 6 sources · 3 exposures`, { exact: true })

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

// The link has to be the first page the test opens: from another page of the
// site it only changes the hash, and the filter is read once, when the app loads.
test('tag filter restores from URL params on load', async ({ page }) => {
  await page.goto('/#/?tags=finance')

  await expect(tagChip(page, 'finance')).toHaveClass(/bg-primary/)
  await expect(footer(page, '3 of 13')).toBeVisible()
})
