// The test of Playwright, which can also write down what ran in the browser: `npm run test:reach` asks for it with MEASURE_REACH.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mergeProcessCovs, type ScriptCov } from '@bcoe/v8-coverage'
import { test as plain, type BrowserContext, type Page } from '@playwright/test'

export * from '@playwright/test'

const FOLDER = 'reports/reach/browser'

/** What is used here of the Navigation API of the browser; TypeScript does not know it yet. */
type Leaving = Event & {
  destination: { url: string; sameDocument: boolean }
  navigationType: 'push' | 'replace' | 'reload' | 'traverse'
  formData: FormData | null
  downloadRequest: string | null
}
type Measured = Window & {
  writeWhatRan: () => Promise<void>
  navigation: { addEventListener: (type: 'navigate', run: (to: Leaving) => void) => void }
}

/** Runs in the page. When the app itself opens another document (a link, window.location), what ran is written down first. */
function leaveAfterWriting() {
  if (window !== window.top) return
  const page = window as Window as Measured
  let last: Leaving | undefined
  let written = false
  page.navigation.addEventListener('navigate', to => {
    if (written || !to.cancelable || to.destination.sameDocument || to.formData || to.downloadRequest !== null) return
    to.preventDefault()
    const first = !last
    last = to
    if (first)
      void page.writeWhatRan().finally(() => {
        written = true
        const { navigationType, destination } = last ?? to
        if (navigationType === 'reload') page.location.reload()
        else if (navigationType === 'replace') page.location.replace(destination.url)
        else page.location.assign(destination.url)
      })
  })
}

/** Listens to one page and gives back how to end it. The browser forgets what ran on a page once another document is opened, so it is
 *  written down before: by goto and reload when the test asks for it, by the page when the app does. */
async function listen(page: Page) {
  const ran: ScriptCov[][] = []
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true })
  const write = async () => {
    const { result } = await cdp.send('Profiler.takePreciseCoverage')
    ran.push(
      result
        .filter(script => script.url.includes('/_next/static/'))
        .map(({ url, scriptId, functions }) => ({ url: new URL(url).pathname, scriptId, functions })),
    )
  }
  await page.exposeFunction('writeWhatRan', write)
  await page.addInitScript(leaveAfterWriting)
  const goto = page.goto.bind(page)
  const reload = page.reload.bind(page)
  page.goto = async (...to) => {
    await write()
    return goto(...to)
  }
  page.reload = async (...how) => {
    await write()
    return reload(...how)
  }
  return async () => {
    if (!page.isClosed()) await write()
    return ran
  }
}

// The globe of My MAP comes from the public library site cdn.jsdelivr.net. A computer that may not open that site can give the same
// files from a folder (MAP_LIBRARIES, see README.md); the page still checks that they are the right ones.
const LIBRARIES = process.env.MAP_LIBRARIES
// The satellite pictures come from NASA. The tests get one blue point for each of them: how fast a test runs must not hang on another
// site, and thousands of pictures are not asked from it for nothing.
const PICTURE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQc8sDAAFYANPkKjt0AAAAAElFTkSuQmCC',
  'base64',
)
const local = plain.extend<{ libraries: void; pictures: void }>({
  pictures: [
    async ({ context }, use) => {
      await context.route('https://gibs.earthdata.nasa.gov/**', route =>
        route.fulfill({ body: PICTURE, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }),
      )
      await use()
    },
    { auto: true },
  ],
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
