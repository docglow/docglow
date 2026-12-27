import { readFileSync } from 'node:fs'
import { test as base, type Page } from '@playwright/test'

export { expect, type Locator, type Page } from '@playwright/test'

/** The checked-in site data, based on examples/jaffle-shop. */
export const siteData = JSON.parse(
  readFileSync(new URL('./docglow-data.json', import.meta.url), 'utf-8'),
)

/** Answers the app's data request with `data`. The latest call for a page wins. */
export async function serveSiteData(page: Page, data: unknown) {
  await page.route('**/docglow-data.json', route => route.fulfill({ json: data }))
}

/**
 * Playwright's `test` with the checked-in site data served to every page. A
 * fresh build has none: `docglow generate` writes it beside the built assets.
 */
export const test = base.extend<{ servedSiteData: void }>({
  servedSiteData: [async ({ page }, provide) => {
    await serveSiteData(page, siteData)
    await provide()
  }, { auto: true }],
})
