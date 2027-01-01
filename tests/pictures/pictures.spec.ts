// Does a main screen still look the same? Each one is compared with its picture in tests/pictures/look, in the dark and the
// light theme, two of them also in Arabic (from right to left) and on a phone. A change of more than 0.2% of the points fails.
import { expect, test, type Page } from '@playwright/test'
import { addressOf, placesOf } from '@/features/navigation/lib/address'

type Look = { theme?: 'void' | 'daylight'; language?: string; phone?: boolean }

async function prepare(page: Page, { theme = 'void', language, phone }: Look) {
  await page.route(/fonts\.(googleapis|gstatic)\.com|\.woff2/, route => route.abort())
  if (phone) await page.setViewportSize({ width: 390, height: 844 })
  if (language) await page.context().addCookies([{ name: 'byk_lang', value: language, domain: 'localhost', path: '/' }])
  await page.addInitScript(t => {
    localStorage.setItem('byk-theme', t === 'daylight' ? 'light' : 'dark')
    localStorage.setItem('byk-appearance', JSON.stringify({ theme: t, ts: Date.now() }))
  }, theme)
}

async function signIn(page: Page, who: string) {
  await page.goto('/login')
  await page.locator('input[autocomplete="username"]').fill(who)
  await page.locator('input[type="password"]').fill('screen-test')
  await page.locator('button[type="submit"]').first().click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'))
  // the start page opens by itself and, when it comes late, breaks off the page that is asked for next: compare() then
  // asks once more, as screens.spec.ts does
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
}

/** Days, times and "n minutes ago" are different in every run; they get the same digits everywhere,
 *  also when the page draws itself again with a later answer. */
const sameDigits = () => {
  const when =
    /\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|\d{1,2} \p{L}{3,9}\.? \d{2,4}|\p{L}{3,9} \d{1,2}, \d{4}|\d{1,2}:\d{2}(:\d{2})?( ?[AP]M)?|\d+ ?(s|sec|min|minutes?|h|hours?|d|days?) ago/gu
  const replace = () => {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) {
      const text = walk.currentNode
      const same = text.nodeValue?.replace(when, '0000-00-00')
      if (same !== text.nodeValue) text.nodeValue = same ?? ''
    }
  }
  replace()
  new MutationObserver(replace).observe(document.body, { subtree: true, childList: true, characterData: true })
}

/** The small pictures of the menu come as backgrounds, which no event of the page waits for. */
const iconsLoaded = async () => {
  const urls = new Set<string>()
  for (const icon of document.querySelectorAll('[data-icon], .byk-icon')) {
    const { backgroundImage, maskImage } = getComputedStyle(icon)
    for (const [, url] of `${backgroundImage} ${maskImage}`.matchAll(/url\("?([^")]+)"?\)/g)) urls.add(url)
  }
  const loaded = (url: string) => Object.assign(new Image(), { src: url }).decode()
  await Promise.allSettled([...urls].map(loaded))
  return urls.size
}

async function compare(page: Page, path: string, name: string) {
  const open = () => page.goto(addressOf(placesOf([]), path))
  await open().catch(e => {
    if (!/ERR_ABORTED|interrupted by another navigation/.test(String(e))) throw e
    return open()
  })
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(iconsLoaded)
  await page.evaluate(sameDigits)
  const before = test.info().errors.length
  await expect.soft(page).toHaveScreenshot(`${name}.png`, { mask: [page.locator('canvas, video, [data-live]')] })
  // the log then says what stood on the page: the pictures themselves are only in the files of the run
  if (test.info().errors.length > before)
    console.log(`${name}, ${page.url()}\n${await page.locator('body').innerText()}`)
}

const SCREENS: Record<string, string[]> = {
  visitor: ['/login', '/signup'],
  manager: ['/shipments', '/orders/purchase', '/customs', '/admin/goods&services', '/organisation', '/settings'],
  platform: ['/platform/organizations', '/templates', '/admin'],
}
const nameOf = (path: string) => path.slice(1).replace(/[^a-z]+/g, '-')

for (const theme of ['void', 'daylight'] as const)
  for (const [who, paths] of Object.entries(SCREENS))
    test(`${who}, ${theme === 'void' ? 'dark' : 'light'}`, async ({ page }) => {
      await prepare(page, { theme })
      if (who !== 'visitor') await signIn(page, who)
      for (const path of paths) await compare(page, path, `${nameOf(path)}-${theme === 'void' ? 'dark' : 'light'}`)
    })

test('Arabic, from right to left', async ({ page }) => {
  await prepare(page, { language: 'ar' })
  await signIn(page, 'manager')
  for (const path of ['/shipments', '/organisation']) await compare(page, path, `${nameOf(path)}-arabic`)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
})

test('on a phone', async ({ page }) => {
  await prepare(page, { phone: true })
  await compare(page, '/login', 'login-phone')
  await signIn(page, 'manager')
  await compare(page, '/shipments', 'shipments-phone')
})
