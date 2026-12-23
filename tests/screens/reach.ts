// The test of Playwright, which can also write down what ran in the browser: `npm run test:reach` asks for it with MEASURE_REACH.
import { mkdirSync, writeFileSync } from 'node:fs'
import { mergeProcessCovs, type ScriptCov } from '@bcoe/v8-coverage'
import { test as plain, type BrowserContext, type Page } from '@playwright/test'

export * from '@playwright/test'

const FOLDER = 'reports/reach/browser'

/** Listens to one page and gives back how to end it. */
async function listen(page: Page) {
  await page.coverage.startJSCoverage({ resetOnNavigation: false })
  return async (): Promise<ScriptCov[]> => {
    if (page.isClosed()) return []
    const ran = await page.coverage.stopJSCoverage()
    return ran
      .filter(script => script.url.includes('/_next/static/'))
      .map(({ url, scriptId, functions }) => ({ url: new URL(url).pathname, scriptId, functions }))
  }
}

const measured = plain.extend<{ reach: void }>({
  reach: [
    async ({ browser, context }, use, info) => {
      const ends: Array<() => Promise<ScriptCov[]>> = []
      const watch = (ctx: BrowserContext) => {
        const newPage = ctx.newPage.bind(ctx)
        ctx.newPage = async () => {
          const page = await newPage()
          ends.push(await listen(page))
          return page
        }
        return ctx
      }
      watch(context)
      const newContext = browser.newContext.bind(browser)
      browser.newContext = async options => watch(await newContext(options))
      await use()
      browser.newContext = newContext
      const ran = await Promise.all(ends.map(end => end()))
      mkdirSync(FOLDER, { recursive: true })
      const all = mergeProcessCovs(ran.map(result => ({ result })))
      writeFileSync(`${FOLDER}/${info.testId}.json`, JSON.stringify(all.result))
    },
    { auto: true },
  ],
})

export const test = process.env.MEASURE_REACH === '1' ? measured : plain
