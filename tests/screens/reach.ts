// The test of Playwright, which can also write down what ran in the browser: `npm run test:reach` asks for it with MEASURE_REACH.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mergeProcessCovs, type ScriptCov } from '@bcoe/v8-coverage'
import { test as plain, type BrowserContext, type Page } from '@playwright/test'

export * from '@playwright/test'

const FOLDER = 'reports/reach/browser'

/** Listens to one page and gives back how to end it. The browser forgets what ran on a page once another one is opened, so it is
 *  written down before every goto and reload. */
async function listen(page: Page) {
  const ran: ScriptCov[][] = []
  const start = () => page.coverage.startJSCoverage({ resetOnNavigation: false })
  const stop = async () => {
    const scripts = await page.coverage.stopJSCoverage()
    ran.push(
      scripts
        .filter(script => script.url.includes('/_next/static/'))
        .map(({ url, scriptId, functions }) => ({ url: new URL(url).pathname, scriptId, functions })),
    )
  }
  const goto = page.goto.bind(page)
  const reload = page.reload.bind(page)
  page.goto = async (...to) => {
    await stop().then(start)
    return goto(...to)
  }
  page.reload = async (...how) => {
    await stop().then(start)
    return reload(...how)
  }
  await start()
  return async () => {
    if (!page.isClosed()) await stop()
    return ran
  }
}

// The globe of My MAP comes from the public library site cdn.jsdelivr.net. A computer that may not open that site can give the same
// files from a folder (MAP_LIBRARIES, see README.md); the page still checks that they are the right ones.
const LIBRARIES = process.env.MAP_LIBRARIES
const local = plain.extend<{ libraries: void }>({
  libraries: [
    async ({ context }, use) => {
      if (LIBRARIES)
        await context.route('https://cdn.jsdelivr.net/npm/**', route => {
          const file = join(
            LIBRARIES,
            decodeURIComponent(new URL(route.request().url()).pathname).slice('/npm/'.length),
          )
          const headers = { 'access-control-allow-origin': '*' }
          return existsSync(file) ? route.fulfill({ path: file, headers }) : route.fulfill({ status: 404, headers })
        })
      await use()
    },
    { auto: true },
  ],
})

const measured = local.extend<{ reach: void }>({
  reach: [
    async ({ browser, context }, use, info) => {
      const ends: Array<() => Promise<ScriptCov[][]>> = []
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
      const all = mergeProcessCovs(ran.flat().map(result => ({ result })))
      writeFileSync(`${FOLDER}/${info.testId}.json`, JSON.stringify(all.result))
    },
    { auto: true },
  ],
})

export const test = process.env.MEASURE_REACH === '1' ? measured : local
