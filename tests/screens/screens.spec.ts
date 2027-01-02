// The main screens, signed in, with invented data, in the dark and the light theme. Each screen must open without an error and
// pass the automatic accessibility rules (WCAG 2.2 A and AA). The keyboard has its own tests at the end.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { addressOf, placesOf } from '@/features/navigation/lib/address'
import { expect, test, type Locator, type Page, type Request, type Route } from './reach'

/** The address of a page: its place in the side menu (docs/adr/0123) */
const addr = (page: string) => addressOf(placesOf([]), page)

/**
 * Runs SQL in the database of the screen tests and gives back the answer. All of it is one transaction. Two tests that switch several
 * modules on at the same moment can wait for each other; PostgreSQL then takes one back completely, and that one is run again.
 * The app saves one module at a time, so there it cannot happen.
 */
const screenSql = (q: string, tries = 3): string => {
  try {
    const args = ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', 'bykonsol_test_screens', '-c', q]
    return execFileSync('psql', args, { encoding: 'utf8' }).trim()
  } catch (e) {
    if (tries > 1 && /deadlock detected/.test(String(e))) return screenSql(q, tries - 1)
    throw e
  }
}

/** The day n days from today, as the app counts it: today in the zone of the organization's country (Egypt, set in backend.mjs) */
/** Another tab of the shipment that is open (docs/adr/0094) */
const toTab = async (page: Page, tab: string) => {
  await page.goto(`${page.url().split(/[?#]/)[0]}?tab=${tab}`)
  await page.waitForLoadState('networkidle') // a click before the page listens is lost
}
const dayIn = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })
const daysAgo = (n: number) => dayIn(-n)

const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const SCREENS: Record<string, string[]> = {
  visitor: ['/', '/login', '/signup', '/forgot', '/reset'],
  manager: [
    ...[
      '/inbox',
      '/shipments',
      '/shipments/new',
      '/shipments/load',
      '/orders/purchase',
      '/orders/sales',
      '/orders/purchase?tab=lines',
      '/approvals',
      '/contracts',
      '/tariffs',
      '/warehouse',
      '/claim-requests',
      '/provider-invoices',
      '/customs',
      '/customs/custody',
      '/customs/claims',
      '/customs/obligations',
      '/customs/settlements',
      '/customs/yearly',
      '/customs/zones',
      '/customs/economic-zones',
      '/customs/warehouses',
      '/customs/transit',
      '/customs/exports',
      '/customs/temporary-exports',
      '/customs/re-exports',
      '/customs/re-imports',
      '/customs/ica',
      '/customs/ida',
      '/customs/origin',
      '/customs/qiz',
      '/customs/landed-cost',
      '/customs/cost-adjustments',
      '/customs/books',
      '/customs/jobs',
      '/customs/offices',
      '/customs/control-tower',
      '/customs/trace',
      '/customs/files',
      '/customs/authorities',
      '/customs/finance',
      '/customs/reconciliation',
      '/customs/compliance',
      '/customs/reports',
      '/open-steps',
      '/my-map',
    ],
    ...[
      '/admin/goods&services',
      '/organisation',
      '/reports/overview',
      '/reports/lines',
      '/reports/list',
      '/documentation',
      '/whatsapp',
      '/wecom',
      '/settings',
      '/document-settings',
    ],
    ...['/profile', '/security'],
  ],
  platform: [
    ...[
      '/platform/organizations',
      '/platform/menu',
      '/platform/icons',
      '/platform/graphics',
      '/tenants',
      '/templates',
      '/admin',
      '/admin/master-data',
      '/admin/data-quality',
      '/admin/speed',
    ],
    ...[
      '/admin/change-log',
      '/admin/sessions',
      '/admin/access',
      '/admin/translations',
      '/admin/integrations',
      '/container-tracking',
      '/admin/process-map',
      '/admin/compliance-tests',
      '/settings',
    ],
  ],
  purchaser: ['/inbox', '/orders/purchase', '/approvals', '/shipments'],
}

/** Opens cards of ALL SETTINGS; one that is open stays so. */
async function openCards(page: Page, ...names: string[]) {
  for (const name of names) {
    const heading = page.getByRole('main').getByRole('button', { name, exact: true })
    await expect(heading).toBeVisible()
    // a press before the page listens does nothing, so look again and press again
    await expect(async () => {
      if ((await heading.getAttribute('aria-expanded')) !== 'true') await heading.click()
      await expect(heading).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 })
    }).toPass()
  }
}

/** Counts the requests of the page from now on; the answer waits until none was open for half a second (at most 8 s).
 *  waitForLoadState('networkidle') does not wait after a move inside the app: the sign-in page was idle already. A
 *  page.goto during that move is aborted, because Next.js opens the start page again when its request is cut off. */
function requestsQuiet(page: Page) {
  const open = new Set<Request>()
  let last = Date.now()
  const start = (r: Request) => {
    open.add(r)
    last = Date.now()
  }
  const end = (r: Request) => {
    open.delete(r)
    last = Date.now()
  }
  page.on('request', start).on('requestfinished', end).on('requestfailed', end)
  return async () => {
    const until = Date.now() + 8000
    while (Date.now() < until && (open.size > 0 || Date.now() - last < 500)) await page.waitForTimeout(50)
    page.off('request', start).off('requestfinished', end).off('requestfailed', end)
  }
}

/** Presses a button of a page that has just been opened: on a slow computer the page is seen before it answers to clicks. */
const press = (button: Locator, result: Locator) =>
  expect(async () => {
    if (!(await result.isVisible())) await button.click({ timeout: 2000 })
    await expect(result).toBeVisible({ timeout: 4000 })
  }).toPass()

/** Gives the site in a form its place, a UN/LOCODE (docs/adr/0070) */
/** The list LOCATIONS & SITES, when no other test has made it yet */
const locationList = () =>
  screenSql(`insert into public.mdx_tables (code, title, grp, kind, scope, cols, key_cols, access)
    select 'LOC', 'LOCATIONS & SITES', 'MASTER DATA', 'Master', 'company', '[{"n": "LOC_CODE", "t": "text"}, {"n": "LOC_NAME", "t": "text"}]', '{LOC_CODE}', '{"lm": "O", "int": "R", "ext": "O"}'
     where not exists (select 1 from public.mdx_tables where code = 'LOC')`)

async function choosePlace(form: Locator, words = 'EGZZP') {
  await form.getByPlaceholder('UN/LOCODE, city or location').fill(words)
  await form.getByRole('option', { name: words }).click()
}

async function signIn(page: Page, who: string) {
  // after the sign-in the app opens the start page of the person by itself; when that comes late, it can break off
  // the page the test asks for: then that page is asked for once more
  const open = page.goto.bind(page)
  page.goto = (url, options) =>
    open(url, options).catch(e => {
      if (!/ERR_ABORTED|interrupted by another navigation/.test(String(e))) throw e
      return open(url, options)
    })
  await page.goto(addr('/login'))
  await page.locator('input[autocomplete="username"]').fill(who)
  await page.locator('input[type="password"]').fill('screen-test')
  const quiet = requestsQuiet(page)
  await page.locator('button[type="submit"]').first().click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'))
  await quiet()
}

/** Opens a block of the side menu, which stays closed until somebody opens it: the modules, or the signed-in person. */
async function openBlock(page: Page, block: 'modules' | 'person') {
  const heads = page.locator('#byk-side .byk-side-block')
  const head = block === 'modules' ? heads.first() : heads.last()
  await expect(async () => {
    if ((await head.getAttribute('aria-expanded', { timeout: 2000 })) !== 'true') await head.click({ timeout: 2000 })
    await expect(head).toHaveAttribute('aria-expanded', 'true', { timeout: 500 })
  }).toPass()
}

/** A person of its own for a test that changes the role or the sessions of somebody: the tests run side by side. */
const addPerson = (who: string, role: string, colleague: string) =>
  screenSql(`set session_replication_role = replica;
    insert into auth.users (id, email, aud, role)
      values (md5('${who}')::uuid, '${who}@example.com', 'authenticated', 'authenticated') on conflict (id) do nothing;
    insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
      select md5('${who}')::uuid, tenant_id, role, '${who}', '${who}@example.com', '${who}', '${role}'
        from public.users where username = '${colleague}' on conflict (id) do nothing`)

/** An organization of the own country that counts as foreign, as one in a free zone does (docs/adr/0052): it has FIN and FOU. */
const inFreeZone = (org: string) =>
  screenSql(`update core.organization_partners p set is_foreign = true from core.organizations o
    where p.partner_uid = o.org_uid and o.organization_id = t.id('${org}')`)

for (const theme of ['void', 'daylight']) {
  for (const [who, paths] of Object.entries(SCREENS)) {
    test(`${who}, ${theme === 'void' ? 'dark' : 'light'} theme`, async ({ page }) => {
      test.setTimeout(paths.length * 15_000 + 30_000)
      await page.addInitScript(t => {
        localStorage.setItem('byk-theme', t === 'daylight' ? 'light' : 'dark')
        localStorage.setItem('byk-appearance', JSON.stringify({ theme: t, ts: Date.now() }))
      }, theme)
      const errors: string[] = []
      page.on('pageerror', e => errors.push(e.message))
      if (who !== 'visitor') await signIn(page, who)
      for (const path of paths) {
        await test.step(path, async () => {
          errors.length = 0
          await page.goto(addr(path))
          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
          if (path === '/my-map') {
            // the globe library comes from outside and is big: wait for it, our security policy may not stop it
            await page.waitForFunction(() => 'Cesium' in window, null, { timeout: 25_000 }).catch(() => {})
            await page.waitForTimeout(1500)
            await expect.soft(page.getByText('could not start on this device'), 'the globe starts').toHaveCount(0)
          }
          expect.soft(new URL(page.url()).pathname, 'stays on the screen').toBe(addr(path).split('?')[0])
          await expect.soft(page.getByText('This page could not be found'), path).toHaveCount(0)
          expect.soft(errors, `${path}: errors`).toEqual([])
          // every card starts closed (docs/adr/0066)
          const opened = page.locator('main button[aria-expanded="true"], main details[open]')
          expect
            .soft(await opened.evaluateAll(all => all.map(e => e.outerHTML.slice(0, 120))), `${path}: open`)
            .toEqual([])
          await expect.soft(page.locator('main').getByRole('button', { name: 'COLLAPSE', exact: true })).toHaveCount(0)
          // open them, so that what is inside is checked too
          const closed = page.locator('main button[aria-expanded="false"]')
          // (the cards of ALL SETTINGS have closed parts of their own)
          const most = path === '/settings' ? 30 : Math.min(await closed.count(), 12)
          for (let i = 0; i < most && (await closed.count()); i++) {
            await closed
              .first()
              .click({ timeout: 2000 })
              .catch(() => {})
          }
          await page.waitForTimeout(300)
          // an organization that is not a Portal Customer is called External Organization, so neither old word nor a role code may show
          // (a partnership is a legal structure of a company, not a word for an organization)
          const words = (await page.locator('body').innerText()).match(/.{0,40}(stakeholder|partner(?!ship)).{0,40}/gi)
          // (the speed page lists the real names of database functions)
          if (path !== '/admin/speed') expect.soft(words, `${path}: old wording`).toBeNull()
          // colours fade in when a screen opens; measure the final ones
          await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' }).catch(() => {})
          const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
          const found = violations.flatMap(v =>
            v.nodes.map(n => `${v.id}: ${n.html.slice(0, 160)} (${n.any[0]?.message || v.help})`),
          )
          expect.soft(found, `${path}: accessibility`).toEqual([])
        })
      }
    })
  }
}

/** A declaration goes to customs only with its places: filed inland, loaded or discharged at the port */
const PLACES = { customs_office: 'EGCAI', loading_place: 'EGALY', discharge_place: 'EGALY' }

test('the search list can be used by a screen reader', async ({ page }) => {
  await signIn(page, 'platform')
  await page.goto(addr('/tenants'))
  await page.getByRole('combobox', { name: 'Search the portal' }).click()
  await expect(page.locator('#byk-search-list').getByRole('option').first()).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => `${v.id}: ${v.nodes[0].html.slice(0, 160)}`)).toEqual([])
})

test('the Organizations screen lists the customers', async ({ page }) => {
  await signIn(page, 'platform')
  await page.goto(addr('/platform/organizations'))
  await expect(page.getByText(/^[1-9]\d* PORTAL CUSTOMERS · \d+ EXTERNAL ORGANIZATIONS$/)).toBeVisible()
  await expect(page.getByText(/stakeholder/i)).toHaveCount(0)
})

test('the address of a page is its place in the side menu, and old addresses are not kept', async ({ page }) => {
  await signIn(page, 'manager')
  const main = page.getByRole('main')
  const gone = page.getByText('This page could not be found')
  await page.goto('/mylogistics/purchase-orders?tab=lines')
  await expect(main).toBeVisible()
  await expect(page).toHaveURL(/\/mylogistics\/purchase-orders\?tab=lines$/)
  await page.reload()
  await expect(main).toBeVisible()
  await expect(gone).toHaveCount(0)

  // a line of the menu leads to the same address, and the page before it is found again with the back button
  await page
    .locator('#byk-side nav a[href="/mylogistics/shipments"]')
    .first()
    .evaluate(a => (a as HTMLElement).click())
  await expect(page).toHaveURL(/\/mylogistics\/shipments$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/mylogistics\/purchase-orders\?tab=lines$/)

  // the badge beside LOGISTICS MODULES opens the same place
  await openBlock(page, 'modules')
  await expect(page.locator('#byk-side').getByRole('link', { name: 'LOG', exact: true })).toHaveAttribute(
    'href',
    '/mylogistics/shipments',
  )

  // an old address, and the place of another group, are not kept
  for (const old of ['/orders/purchase', '/shipments', '/mycustoms/shipments', '/email-setup']) {
    const answer = await page.goto(old)
    await expect(gone.first(), old).toBeVisible()
    expect(answer!.status(), old).toBe(404)
  }
})

test('sign in with the keyboard only', async ({ page }) => {
  await page.goto(addr('/login'))
  await page.locator('input[autocomplete="username"]').focus()
  await page.keyboard.type('manager')
  await page.keyboard.press('Tab')
  await page.keyboard.type('screen-test')
  await page.keyboard.press('Enter')
  await page.waitForURL(u => !u.pathname.startsWith('/login'))
})

test('the sign-in page: wrong password, Google, the organization, a message, and another account', async ({ page }) => {
  await page.goto(addr('/login'))
  const alert = page.locator('main, body').getByRole('alert').filter({ hasText: /\w/ })
  // the fields are found by their names, as a screen reader does
  await page.getByLabel('USERNAME OR EMAIL').fill('manager')
  await page.getByLabel('PASSWORD', { exact: true }).fill('wrong')
  await page.getByRole('button', { name: 'SIGN IN', exact: true }).click()
  await expect(alert).toHaveText('Invalid login credentials')

  const asked: string[] = []
  await page.route('**/auth/v1/sso', async r => {
    asked.push((r.request().postDataJSON() as { domain: string }).domain)
    await r.fulfill({
      status: 404,
      json: { code: 404, error_code: 'sso_provider_not_found', msg: 'No SSO provider assigned' },
    })
  })
  await page.getByRole('button', { name: 'Sign in with organization SSO' }).click()
  await expect(page.getByLabel('WORK EMAIL')).toBeFocused()
  await page.getByLabel('WORK EMAIL').fill('me@localhost')
  await page.getByRole('button', { name: 'CONTINUE' }).click()
  await expect(alert).toHaveText('Enter your work email, for example you@company.com')
  await page.getByLabel('WORK EMAIL').fill('Me@Nile.example')
  await page.getByRole('button', { name: 'CONTINUE' }).click()
  await expect(alert).toContainText('Organization sign-in is not set up for nile.example.')
  expect(asked).toEqual(['nile.example'])
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(alert).toHaveCount(0)

  // Google opens its own page, with the choice of an account
  await page.route('**/auth/v1/authorize?*', r => r.fulfill({ contentType: 'text/html', body: '<h1>Google</h1>' }))
  await page.getByRole('button', { name: 'Sign in with Google' }).click()
  await expect(page.getByRole('heading', { name: 'Google' })).toBeVisible()
  const to = new URL(page.url()).searchParams
  expect([to.get('provider'), to.get('prompt'), new URL(to.get('redirect_to')!).pathname]).toEqual([
    'google',
    'select_account',
    '/auth/callback',
  ])

  // back without success: the reason is shown once
  await page.goto(addr('/auth/callback?error=server_error&error_description=Provider+is+not+enabled'))
  await expect(alert).toHaveText('That sign-in option is not switched on yet.')
  expect(page.url()).toMatch(/\/login$/)
  await page.reload()
  await expect(page.getByLabel('USERNAME OR EMAIL')).toBeVisible()
  await expect(alert).toHaveCount(0)

  await signIn(page, 'manager')
  await page.goto(addr('/login'))
  await expect(page.getByText("You're signed in as manager")).toBeVisible()
  await page.getByRole('button', { name: 'Use another account' }).click()
  await expect(page.getByText("You're signed in as")).toHaveCount(0)
  await page.goto(addr('/shipments'))
  await page.waitForURL(u => u.pathname === '/login')
})

test('the side menu works with the keyboard, and shows where you are', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/shipments'))
  const seen: string[] = []
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    const at = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement
      const s = getComputedStyle(e)
      return {
        href: e.getAttribute('href'),
        outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0,
        tag: e.tagName,
      }
    })
    if (at.tag === 'BODY') break
    expect(at.outline, `the focus is visible on ${at.tag} ${at.href || ''}`).toBe(true)
    if (at.href) seen.push(at.href)
    if (at.href === '/my-map') break
  }
  expect(seen).toContain('/my-map')
  await page.keyboard.press('Enter')
  await page.waitForURL('**' + addr('/my-map'))
})

test('SHIPMENTS filters by mode of transport beside the flow, and a reload keeps both', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/shipments'))
  const mot = page.getByRole('group', { name: 'MOT' })
  await page.getByRole('group', { name: 'FLOW' }).getByRole('button', { name: 'FIN' }).click()
  await expect(mot.getByRole('button', { name: 'DOMT' })).toHaveCount(0)
  const answer = page.waitForResponse(r => !!r.request().postData()?.includes('"p_mot":"OFCL"'))
  await mot.getByRole('button', { name: 'OFCL' }).click()
  const { rows } = (await (await answer).json()) as { rows: { module: string; mot: string }[] }
  expect(rows.every(r => r.module === 'FIN' && r.mot === 'OFCL')).toBe(true)
  await expect(page).toHaveURL(/module=FIN&mot=OFCL$/)
  await page.reload()
  await expect(mot.getByRole('button', { name: 'OFCL' })).toHaveAttribute('aria-pressed', 'true')
})

test('every page and group of the side menu is shown in capitals, however its name was typed', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/shipments'))
  const lines = page.getByRole('navigation').first().locator('a, button')
  await expect(lines.nth(3)).toBeVisible()
  expect(await page.getByRole('navigation').first().locator('button').count()).toBeGreaterThan(2)
  const styles = await lines.evaluateAll(all => all.map(e => getComputedStyle(e).textTransform))
  expect([...new Set(styles)]).toEqual(['uppercase'])
})

test('the side menu shows how much is saved on this device, in a browser tab too', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/shipments'))
  await page.locator('#byk-side').hover() // a folded menu opens under the mouse
  await expect(
    page
      .locator('#byk-side')
      .getByText(/^[\d.]+ [GM]B \/ [\d.]+ [GM]B · \d+%$/)
      .first(),
  ).toBeVisible()
})

test('a manager switches a module off for one user, and it is gone for that user only', async ({ page, browser }) => {
  addPerson('um_buyer', 'stakeholder_user', 'purchaser')
  screenSql(`insert into public.user_departments (user_id, department_id) select md5('um_buyer')::uuid, department_id
    from public.user_departments where user_id = t.id('purchaser') on conflict do nothing`)
  await signIn(page, 'manager')
  await page.goto(addr('/settings'))
  await openCards(page, 'MY ACCOUNT SETTINGS', 'USER MODULE SETTINGS')
  await page.getByRole('button', { name: /^um_buyer/ }).click()
  await page.getByRole('switch', { name: 'Foreign Inbound, um_buyer' }).click()
  await expect(page.getByRole('button', { name: /^um_buyer.*OFF: FIN/ })).toBeVisible()

  const theirs = await browser.newPage()
  await signIn(theirs, 'um_buyer')
  await theirs.goto(addr('/shipments/new'))
  await expect(theirs.getByRole('button', { name: 'LIN', exact: true })).toBeVisible()
  await expect(theirs.getByRole('button', { name: 'FIN', exact: true })).toHaveCount(0)
  // Purchasing creates inbound shipments only
  await expect(theirs.getByRole('button', { name: 'LOU', exact: true })).toHaveCount(0)
  await page.goto(addr('/shipments/new'))
  await expect(page.getByRole('button', { name: 'FIN', exact: true })).toBeVisible()
})

test('compliance tests: a run is asked for by one person, reviewed by another, and taken along as files', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000)
  addPerson('tests_asker', 'super_admin', 'platform')
  addPerson('tests_reviewer', 'portal_admin', 'platform')
  await signIn(page, 'tests_asker')
  await page.goto(addr('/admin/compliance-tests'))
  const tab = (p: Page, name: string) => p.getByRole('main').getByRole('button', { name, exact: true }).first().click()

  // the right to review is given here, and only then does the other person see the page
  const other = await browser.newPage()
  await signIn(other, 'tests_reviewer')
  await other.goto(addr('/admin/compliance-tests'))
  await expect(other.getByText('You have no right for this step of Compliance Tests').first()).toBeVisible()
  await tab(page, 'RIGHTS')
  const review = page
    .getByRole('row', { name: /tests_reviewer/ })
    .getByRole('checkbox', { name: 'Review runs of others' })
  await review.click()
  await expect(review).toBeChecked() // it shows what was saved, not what was clicked

  // one listed test runs, and its evidence says what was expected and what was read back
  await tab(page, 'TESTS')
  await page.getByRole('textbox', { name: 'TEST OR NAME' }).fill('F02') // what passed goes to the end of the long list
  await page.getByRole('row', { name: /^F02 / }).getByRole('button', { name: 'RUN', exact: true }).click()
  await expect(page.getByRole('row', { name: /^F02 .*VERIFIED PASS/ })).toBeVisible({ timeout: 90_000 })
  await page.getByRole('row', { name: /^F02 / }).getByRole('button', { name: 'EVIDENCE' }).click()
  await expect(page.getByText('RELEASE GATE CLOSED')).toBeVisible() // one test is not the whole list
  await page.locator('main details summary').filter({ hasText: 'F02' }).click() // the evidence of a test starts closed
  await expect(page.getByText('charge = 2016', { exact: false }).first()).toBeVisible()
  // the Portal Super Admin may review the own run too (docs/adr/0078); here the other person does
  await expect(page.getByLabel('What you checked')).toBeVisible()
  for (const [button, end] of [
    ['EXCEL', 'xlsx'],
    ['CSV', 'csv'],
    ['JSON', 'json'],
  ] as const) {
    const file = page.waitForEvent('download')
    await page.getByRole('button', { name: button, exact: true }).click()
    expect((await file).suggestedFilename()).toMatch(new RegExp(`^compliance-run-\\d+\\.${end}$`))
  }

  await other.reload()
  await tab(other, 'RUNS')
  await other
    .getByRole('row', { name: /tests_asker/ })
    .getByRole('button', { name: 'EVIDENCE' })
    .click()
  await other.getByLabel('What you checked').fill('F02 read line by line')
  await other.getByRole('button', { name: 'ACCEPT', exact: true }).click()
  await expect(other.getByText('ACCEPTED').first()).toBeVisible()
  await tab(other, 'HISTORY')
  await expect(other.getByRole('row', { name: /tests_reviewer.*Run reviewed.*ACCEPTED/ })).toBeVisible()
  await expect(other.getByRole('row', { name: /tests_asker.*Evidence exported/ })).toHaveCount(3)
})

test('an invoice asks for its seller, and the same number is refused', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/customs'))
  await page.getByRole('button', { name: /^COMMERCIAL INVOICES/ }).click()
  const form = page.getByRole('dialog')
  const fill = async (seller: string | null) => {
    await page.getByRole('button', { name: '+ NEW INVOICE' }).click()
    await form.getByLabel('INVOICE NO').fill('inv-1')
    await form.locator('tbody tr').first().locator('input').nth(4).fill('5')
    if (seller) {
      await form.getByPlaceholder('Type 2 letters of the name').fill(seller)
      await form.getByText(/^Delta Mills · /).click()
    }
    await form.getByRole('button', { name: 'SAVE' }).click()
  }
  await fill(null)
  await expect(page.getByText('Choose the seller')).toBeVisible()
  await form.getByRole('button', { name: 'CANCEL' }).click()
  await fill('Delta')
  await expect(page.getByText('You already have an invoice with this number for this organization')).toBeVisible()
  await form.getByLabel('INVOICE NO').fill('INV-SELLER')
  await form.getByRole('button', { name: 'SAVE' }).click()
  await expect(page.getByText('✓ Saved')).toBeVisible()
  await form.getByRole('button', { name: 'CANCEL' }).click()
  await page.getByRole('button', { name: 'EXPAND' }).click()
  await expect(page.locator('tr', { hasText: 'INV-SELLER' }).getByText('Delta Mills')).toBeVisible()
})

// What a person fills in for each kind of box: its button, the first field, and one more field of that kind.
const BOXES = [
  ['TASK', 'STEP NAME', 'TOOL USED IN THIS STEP'],
  ['YES / NO', 'QUESTION (ANSWERED YES OR NO)', 'INSTRUCTIONS'],
  ['APPROVAL', 'WHAT IS BEING APPROVED', 'MESSAGE TO THE APPROVER'],
  ['IF / ELSE', 'LABEL', 'GO DOWN THE YES PATH WHEN'],
  ['WAIT', 'LABEL', 'UNIT'],
  ['EMAIL', 'LABEL', 'SUBJECT'],
  ['OUTSIDE TOOL', 'LABEL', 'HEADERS (JSON)'],
  ['NOTIFY', 'LABEL', 'DEPARTMENTS'],
  ['AI WORKER', 'LABEL', 'GOAL (PLAIN WORDS)'],
  ['AI SORTER', 'LABEL', 'CATEGORIES'],
  ['AI READER', 'LABEL', 'FIELDS TO PULL OUT'],
  ['AI WRITER', 'LABEL', 'INSTRUCTION'],
  ['SAFETY CHECK', 'LABEL', 'BLOCK IT WHEN IT HAS'],
  ['SUB-WORKFLOW', 'LABEL', 'WORKFLOW TO RUN'],
] as const

test.describe('the workflow of one template', () => {
  test.describe.configure({ mode: 'default' }) // one after another: all three change the same workflow

  test('a form is built, looked at, saved and opened again', async ({ page }) => {
    await signIn(page, 'platform')
    await page.goto(addr('/templates'))
    await page.getByText('Import by sea').first().click()
    await page.getByRole('tab', { name: 'PHASES & STEPS' }).click()
    await page.getByRole('button', { name: 'EXPAND ALL' }).click()
    await page.getByRole('button', { name: '+ FORM' }).last().click()
    const form = page.getByRole('dialog', { name: /^Form builder/ })
    const add = (type: string) => form.getByRole('button', { name: new RegExp(`^${type}`) }).click()
    await add('Number')
    await form.getByRole('textbox').first().fill('Boxes')
    await add('Calculated')
    await expect(form.getByText('"Calculated": write a formula')).toBeVisible()
    await form.getByPlaceholder(/\[/).fill('[boxes]*2')
    await expect(form.getByText('write a formula')).toHaveCount(0)
    await add('Short Text')
    await form.getByRole('button', { name: 'Move up' }).last().click()
    const keys = form.getByText(/^(boxes|short_text|calculated)( |$)/)
    await expect(keys).toHaveText(['boxes', 'short_text', /^calculated/])

    await form.getByRole('button', { name: 'PREVIEW' }).click()
    await form.locator('input[type="number"]').fill('4')
    await expect(form.getByText('8', { exact: true })).toBeVisible()
    await form.getByRole('button', { name: 'SAVE FORM' }).click()
    await expect(page.getByText(/Form saved · 3 fields/)).toBeVisible()

    await page.getByRole('button', { name: 'EDIT FORM' }).nth(1).click() // the other step had a form already
    await expect(keys).toHaveText(['boxes', 'short_text', /^calculated · = \[boxes\]\*2/])
  })

  test('phases and steps are added, changed, moved and deleted', async ({ page }) => {
    page.on('dialog', d => d.accept())
    await signIn(page, 'platform')
    await page.goto(addr('/templates'))
    await page.getByText('Import by sea').first().click()
    await page.getByRole('tab', { name: 'PHASES & STEPS' }).click()
    await page.getByRole('button', { name: '+ ADD PHASE' }).click()
    await page.getByPlaceholder(/phase name/i).fill('Closing')
    await page.getByRole('button', { name: 'ADD PHASE', exact: true }).click()
    await expect(page.getByText('Phase added')).toBeVisible()
    await expect(page.getByText('0 STEPS')).toBeVisible()

    // The new phase is open; the first one stays folded, so every step below is one of the new phase.
    const step = page.getByTitle('Drag to reorder — you can also drop it into another phase').locator('..')
    for (const name of ['Pay the invoice', 'File the papers']) {
      await page.getByRole('button', { name: '+ ADD STEP' }).click()
      await expect(page.getByRole('button', { name: 'ADD STEP', exact: true })).toBeDisabled()
      await page.getByPlaceholder('Step name').fill(name)
      await page.getByPlaceholder('e.g. 24').fill('12')
      await page.getByLabel('OPTIONAL').check()
      await page.getByRole('button', { name: 'ADD STEP', exact: true }).click()
      await expect(step.filter({ hasText: name })).toContainText('OPTIONALSLA 12H')
    }
    await step.last().getByRole('button', { name: '↑' }).click()
    await expect(page.getByText('Step order saved')).toBeVisible()
    await expect(step.first()).toContainText('File the papers')
    await expect(step.first().getByRole('button', { name: '↑' })).toBeDisabled()

    await step.first().getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByPlaceholder('e.g. 24').fill('48')
    await page.getByLabel('OPTIONAL').uncheck()
    await page.getByLabel('MILESTONE').check()
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(step.first()).toContainText('File the papers◆ MILESTONESLA 48H')

    await step.last().locator('[draggable]').dragTo(step.first())
    await expect(step.first()).toContainText('Pay the invoice')
    await step.first().getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByRole('button', { name: 'DELETE', exact: true }).click()
    await expect(step).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'SAVE', exact: true })).toHaveCount(0) // its editor closes a moment after the step is gone

    await page.getByRole('button', { name: 'EDIT', exact: true }).last().click()
    await page.getByPlaceholder('Phase name').fill('End of the file')
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(page.getByText('End of the file')).toBeVisible()
    await page.reload() // what is shown now comes from the database
    await page.getByRole('tab', { name: 'PHASES & STEPS' }).click()
    await expect(page.getByText('End of the file')).toBeVisible()
    await page.getByRole('button', { name: 'Expand phase' }).last().click()
    await expect(step).toHaveCount(1)
    await expect(step).toContainText('File the papers◆ MILESTONESLA 48H')
    await page.getByRole('button', { name: 'EDIT', exact: true }).last().click()
    await page.getByRole('button', { name: 'DELETE PHASE' }).click()
    await expect(page.getByText('Phase deleted')).toBeVisible()
    await expect(page.getByText('End of the file')).toHaveCount(0)
  })

  test('a phase that may not be deleted keeps its steps, and an unanswered question does not empty the list', async ({
    page,
  }) => {
    page.on('dialog', d => d.accept())
    const steps = () =>
      screenSql(`select count(*) from public.steps s join public.phases p on p.id = s.phase_id where p.name = 'Kept'`)
    screenSql(`with p as (insert into public.phases (template_id, tenant_id, name, position)
        select id, tenant_id, 'Kept', 90 from public.templates where name = 'Import by sea' limit 1 returning id, tenant_id)
      insert into public.steps (phase_id, tenant_id, name, position, sla_hours)
        select id, tenant_id, 'Kept step ' || n, n, 0 from p, generate_series(1, 2) n`)
    await signIn(page, 'platform')
    await page.goto(addr('/templates'))
    await page.getByText('Import by sea').first().click()
    await page.getByRole('tab', { name: 'PHASES & STEPS' }).click()
    await page.getByRole('button', { name: 'Expand phase' }).last().click()
    const line = page.getByTitle('Drag to reorder — you can also drop it into another phase').locator('..')
    await expect(line).toHaveCount(2)
    await expect.soft(line.first()).toHaveText(/Kept step 1↑/) // no "0" for a step without hours

    // a name is needed, and a step moved while its form is open keeps its new place
    await line.first().getByRole('button', { name: 'Edit', exact: true }).click()
    const name = page.locator('input[value="Kept step 1"]')
    await name.fill(' ')
    const save = page.getByRole('button', { name: 'SAVE', exact: true })
    await expect.soft(save).toBeDisabled()
    await page.getByRole('button', { name: 'CANCEL', exact: true }).click()

    const down = (r: import('@playwright/test').Route) => r.fulfill({ status: 500, json: { message: 'down' } })
    await page.route('**/rest/v1/phases*', r => (r.request().method() === 'DELETE' ? down(r) : r.continue()))
    await page.getByRole('button', { name: 'EDIT', exact: true }).last().click()
    await page.getByRole('button', { name: 'DELETE PHASE' }).click()
    await expect.soft(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible()
    await page.waitForTimeout(500)
    expect.soft(steps()).toBe('2')
    await page.unroute('**/rest/v1/phases*')
    await page.getByRole('button', { name: 'CANCEL', exact: true }).click()

    // the order is refused: what the database holds is shown again
    await page.route('**/rest/v1/rpc/fn_reorder_phases', down)
    const phases = page.getByTitle('Drag to reorder phases').locator('..')
    await phases.last().locator('../..').getByRole('button', { name: '↑' }).first().click()
    await expect(phases.last()).toContainText('Kept')

    // the list is asked again after a change in the workflow; no answer leaves it as it is
    const all = await phases.count()
    await page.route('**/rest/v1/phases?*', r => (r.request().method() === 'GET' ? down(r) : r.continue()))
    await page.getByRole('tab', { name: 'WORKFLOW' }).click()
    await page.getByRole('button', { name: 'NOTIFY', exact: true }).click()
    await page.getByRole('dialog').getByRole('textbox').fill('Tell them')
    const asked = page.waitForResponse(r => r.url().includes('/rest/v1/phases?') && r.status() === 500)
    await page.getByRole('dialog').getByRole('button', { name: 'ADD', exact: true }).click()
    await asked
    await page.getByRole('dialog').getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('tab', { name: 'PHASES & STEPS' }).click()
    await expect.soft(phases).toHaveCount(all)
    screenSql(`delete from public.phases where name = 'Kept'`)
  })

  test('every kind of workflow box is added, filled in and saved', async ({ page }) => {
    test.setTimeout(180_000)
    await signIn(page, 'platform')
    await page.goto(addr('/templates'))
    await page.getByText('Import by sea').first().click()
    const drawer = page.getByRole('dialog')
    const put = (hint: string | RegExp, text: string, n = 0) => drawer.getByPlaceholder(hint).nth(n).fill(text)
    const press = (name: string) => drawer.getByRole('button', { name, exact: true }).first().click()
    /** What an AI box is told to do */
    const fillAi = async (kind: string) => {
      if (kind === 'AI WORKER') {
        await put(/Check the status of shipment/, 'Answer the customer')
        await put(/remembers each customer/, 'customer')
        await press('+ ADD TOOL')
        await drawer
          .locator('select')
          .filter({ hasText: 'webhook' })
          .or(drawer.locator('select'))
          .first()
          .selectOption('webhook')
        await put(/^Name, e\.g\./, 'Stock')
        await put('https://…', 'https://stock.example/ask')
        await put(/so the AI knows when/, 'Tells what is in stock')
        await drawer.getByLabel('Ask a person first').uncheck()
        await press('+ ADD TOOL')
        await drawer.getByRole('button', { name: 'Remove tool' }).last().click()
        await drawer.locator('input[type="number"]').first().fill('3')
        await put('e.g. invoice', 'reply')
      }
      if (kind === 'AI SORTER') {
        await put(/trigger\.subject/, '{{trigger.body}}')
        const lines = drawer.getByRole('button', { name: 'Remove', exact: true })
        const before = await lines.count()
        await press('+ ADD')
        await press('+ ADD')
        await expect(lines).toHaveCount(before + 2)
        await lines.last().click()
        await lines.last().locator('..').locator('input').first().fill('Complaint')
      }
      if (kind === 'AI READER') {
        await put(/a link to a PDF/, '{{trigger.body}}')
        await press('+ ADD')
        const line = drawer.getByRole('button', { name: 'Remove', exact: true }).last().locator('..')
        await line.locator('input').first().fill('invoice_no')
        await line.locator('select').selectOption({ index: 1 })
      }
      if (kind === 'AI WRITER') await put(/Summarise the customer/, 'Say it in two lines')
      if (kind === 'SAFETY CHECK') await drawer.getByRole('checkbox').first().click()
    }
    for (const [kind, first, more] of BOXES) {
      await page.getByRole('button', { name: kind, exact: true }).click()
      await drawer.getByRole('textbox').fill(`My ${kind}`)
      await drawer.getByRole('button', { name: 'ADD', exact: true }).click()
      await expect(drawer.getByText(first, { exact: false }).first(), kind).toBeVisible()
      await expect(drawer.getByText(more).filter({ visible: true }).first(), kind).toBeVisible()
      await expect(drawer.getByRole('textbox').first(), kind).toHaveValue(`My ${kind}`)
      if (kind === 'OUTSIDE TOOL') {
        const headers = drawer.getByPlaceholder(/Authorization/)
        await headers.fill('X-Key: 1')
        await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
        await expect(page.getByText(/Headers must be valid JSON/)).toBeVisible()
        await headers.fill('{"X-Key": "1"}')
      }
      await fillAi(kind)
      await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
      await expect(drawer, kind).toHaveCount(0)
    }
    const kept = (kind: string) =>
      JSON.parse(
        screenSql(
          `select config from public.workflow_nodes where version = 0 and label = 'My ${kind}' order by created_at desc limit 1`,
        ),
      )
    expect(kept('AI WORKER')).toMatchObject({
      ...{ goal: 'Answer the customer', memory_key: 'customer', out_key: 'reply' },
      tools: [{ type: 'webhook', name: 'Stock', url: 'https://stock.example/ask', approval: false }],
    })
    expect(kept('AI SORTER').categories.at(-1)).toMatchObject({ name: 'Complaint' })
    expect(kept('AI READER').fields.at(-1)).toMatchObject({ key: 'invoice_no' })
  })

  test('steps and phases are dragged to another place', async ({ page }) => {
    screenSql(`with p as (insert into public.phases (template_id, tenant_id, name, position)
        select t.id, t.tenant_id, v.name, v.position from (select * from public.templates where name = 'Import by sea' limit 1) t,
          (values ('Drag one', 91), ('Drag two', 92)) v (name, position) returning id, tenant_id, name)
      insert into public.steps (phase_id, tenant_id, name, position)
        select id, tenant_id, 'Drag step ' || n, n from p, generate_series(1, 2) n where name = 'Drag one'`)
    const steps = (phase: string) =>
      screenSql(`select coalesce(string_agg(s.name, ',' order by s.position), '') from public.steps s
        join public.phases p on p.id = s.phase_id where p.name = '${phase}'`)
    await signIn(page, 'platform')
    await page.goto(addr('/templates'))
    await page.getByText('Import by sea').first().click()
    await page.getByRole('tab', { name: 'PHASES & STEPS' }).click()
    const phase = (name: string) => page.getByTitle('Drag to reorder phases').locator('..').filter({ hasText: name })
    const handle = (name: string) =>
      page
        .getByTitle('Drag to reorder — you can also drop it into another phase')
        .and(page.locator(':visible'))
        .locator(`xpath=self::*[contains(.., "${name}")]`)
    const open = page.getByRole('button', { name: 'Expand phase' })
    await open.nth(-2).click()
    await expect(page.getByText('Drag step 1')).toBeVisible()
    // into a closed phase, which puts it at its end
    await handle('Drag step 1').dragTo(phase('Drag two'))
    await expect.poll(() => steps('Drag two')).toBe('Drag step 1')
    await expect.poll(() => steps('Drag one')).toBe('Drag step 2')
    // a phase before another one
    await page.getByTitle('Drag to reorder phases').last().dragTo(phase('Drag one'))
    const order = () =>
      screenSql(`select string_agg(name, ',' order by position) from public.phases where name like 'Drag %'`)
    await expect.poll(order).toBe('Drag two,Drag one')
    screenSql(`delete from public.phases where name like 'Drag %'`)
  })

  test('boxes are moved, chosen, joined and put in folders with the mouse; a refused change goes back', async ({
    page,
  }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 1400, height: 1300 }) // the whole canvas is in the window
    page.on('dialog', d => (d.type() === 'prompt' ? d.accept('At the bank') : d.accept()))
    await signIn(page, 'platform')
    const open = async () => {
      await page.goto(addr('/templates'))
      await page.getByText('Import by sea').first().click()
      await expect(page.locator('[data-node]').nth(1)).toBeVisible()
      await page.getByRole('button', { name: 'FIT', exact: true }).click()
      await page.waitForTimeout(500) // the view has moved and the boxes stand still
    }
    await open()
    const boxes = page.locator('[data-node]')
    const all = await boxes.count()
    for (const name of ['First move', 'Second move']) {
      await page.getByRole('button', { name: 'WAIT', exact: true }).click()
      const drawer = page.getByRole('dialog')
      await drawer.getByRole('textbox').fill(name)
      await drawer.getByRole('button', { name: 'ADD', exact: true }).click()
      await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
      await expect(drawer).toHaveCount(0)
    }
    const box = (name: string) => boxes.filter({ hasText: name })
    const at = async (name: string) => (await box(name).boundingBox())!
    const drag = async (from: { x: number; y: number }, dx: number, dy: number, drop = true) => {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 3 })
      await page.mouse.move(from.x + dx, from.y + dy, { steps: 3 })
      if (drop) await page.mouse.up()
    }
    const middle = async (name: string) => {
      const b = await at(name)
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    // two boxes beside the others, one above the other
    screenSql(`update public.workflow_nodes set pos_x = 1400, pos_y = 100 where label = 'First move' and version = 0;
      update public.workflow_nodes set pos_x = 1400, pos_y = 400 where label = 'Second move' and version = 0`)
    await open()

    // moved and saved
    const saved = page.waitForResponse(r => r.url().includes('/workflow_nodes?') && r.request().method() === 'PATCH', {
      timeout: 8000,
    })
    await drag(await middle('First move'), 0, 40)
    await saved
    const place = () => screenSql(`select pos_y from public.workflow_nodes where label = 'First move' and version = 0`)
    await expect.poll(async () => Number(await place())).toBeGreaterThan(100)

    // a refused place is told, and the box goes back
    const before = await at('First move')
    const down = (r: import('@playwright/test').Route) =>
      r.request().method() === 'PATCH' ? r.fulfill({ status: 500, json: { message: 'Not now' } }) : r.continue()
    await page.route('**/rest/v1/workflow_nodes?*', down)
    await drag(await middle('First move'), -60, 0)
    await expect.soft(page.getByText('Not now').last()).toBeVisible()
    await expect.soft.poll(async () => Math.round((await at('First move')).x)).toBe(Math.round(before.x))
    await page.unroute('**/rest/v1/workflow_nodes?*')
    await page.waitForTimeout(500)
    await open()

    // the browser takes the finger away: nothing hangs on the mouse
    const from = await middle('Second move')
    await drag(from, 80, 0, false)
    await box('Second move').dispatchEvent('pointercancel', { bubbles: true })
    await page.mouse.move(from.x + 200, from.y + 40)
    await expect.soft.poll(async () => Math.round((await middle('Second move')).x)).toBe(Math.round(from.x))
    await page.mouse.up()
    await page.waitForTimeout(500)
    await open()

    // an arrow from one to the other
    const lines = page.locator('path[marker-end]')
    const arrows = await lines.count()
    await drag(
      await box('First move')
        .getByTitle('Drag to draw an arrow')
        .boundingBox()
        .then(b => ({ x: b!.x + 3, y: b!.y + 3 })),
      0,
      60,
      false,
    )
    const end = await middle('Second move')
    await page.mouse.move(end.x, end.y, { steps: 3 })
    await page.mouse.up()
    await expect(page.getByText('Arrow added')).toBeVisible()
    await expect(lines).toHaveCount(arrows + 1)

    // both chosen with a rectangle, and put in a folder
    await box('First move').click({ modifiers: ['Shift'] })
    await expect(page.getByText('1 SELECTED')).toBeVisible()
    await page.getByRole('button', { name: 'SELECT WHAT FOLLOWS' }).click()
    await expect(page.getByText('2 SELECTED')).toBeVisible()
    await page.getByRole('button', { name: 'CLEAR', exact: true }).click()
    const [a, b] = [await at('First move'), await at('Second move')]
    await page.keyboard.down('Shift')
    await drag({ x: a.x - 6, y: a.y - 6 }, b.x + b.width + 12 - a.x, b.y + b.height + 12 - a.y)
    await page.keyboard.up('Shift')
    await expect(page.getByText('2 SELECTED')).toBeVisible()
    await page.getByRole('button', { name: 'PUT IN FOLDER' }).click()
    await expect(box('At the bank')).toContainText('2 BOXES')
    await expect(boxes).toHaveCount(all + 1)

    // opening it is refused: it stays closed, as it is saved
    await page.route('**/rest/v1/workflow_annotations?*', down)
    await box('At the bank').click()
    await expect.soft(page.getByText('Not now').last()).toBeVisible()
    await expect.soft(box('At the bank')).toHaveCount(1)
    await page.unroute('**/rest/v1/workflow_annotations?*')
    // opened slowly and closed at once: what was done last is what stays saved
    let first = true
    await page.route('**/rest/v1/workflow_annotations?*', async r => {
      const slow = first
      first = false
      if (slow) await page.waitForTimeout(700)
      await r.continue()
    })
    // the row says closed until the slow save is in, so both saves are waited for before the page is left
    let written = 0
    const bothSaved = page.waitForResponse(
      r => r.url().includes('/workflow_annotations?') && r.request().method() === 'PATCH' && ++written === 2,
      { timeout: 15_000 },
    )
    if (await box('At the bank').count()) await box('At the bank').click()
    await expect(box('First move')).toHaveCount(1)
    await page.getByRole('button', { name: 'CLOSE', exact: true }).click()
    await expect(box('At the bank')).toHaveCount(1)
    await bothSaved
    await expect
      .poll(() => screenSql(`select collapsed from public.workflow_annotations where text = 'At the bank'`))
      .toMatch(/^t/)

    // someone else is editing: a folder can still be opened to look inside
    await page.route('**/rpc/fn_flow_lock', r =>
      r.fulfill({ json: { mine: false, can_edit: true, by: 'Mona', since: new Date().toISOString() } }),
    )
    await open()
    await expect(page.getByText(/Mona/).first()).toBeVisible()
    await box('At the bank').click()
    await expect.soft(box('First move')).toHaveCount(1)
    await page.unroute('**/rpc/fn_flow_lock')
    screenSql(`delete from public.workflow_annotations where text = 'At the bank';
      delete from public.workflow_nodes where version = 0 and label in ('First move', 'Second move')`)
  })

  test('the workflow is changed with the keyboard, undone, noted, compared, tidied and replayed', async ({ page }) => {
    page.on('dialog', d => d.accept())
    await signIn(page, 'platform')
    await page.goto(addr('/templates'))
    await page.getByText('Import by sea').first().click()
    const boxes = page.locator('[data-node]')
    const drawer = page.getByRole('dialog')
    const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
    await expect(boxes.nth(1)).toBeVisible()
    const all = await boxes.count()

    // everything but the start is chosen and removed; undone, done again and undone
    await page.keyboard.press('Control+a')
    await expect(page.getByText(`${all - 1} SELECTED`)).toBeVisible()
    // nothing can be removed before the page holds the right to edit
    await expect(page.getByRole('button', { name: 'DELETE', exact: true })).toBeEnabled({ timeout: 15_000 })
    await page.keyboard.press('Delete')
    await expect(boxes).toHaveCount(1, { timeout: 15_000 })
    for (const [keys, word, left] of [
      ['Control+z', 'Undone', all],
      ['Control+y', 'Redone', 1],
      ['Control+z', 'Undone', all],
    ] as const) {
      await page.keyboard.press(keys)
      await says(word)
      await expect(boxes).toHaveCount(left)
    }

    // a version is saved, then a note and a box are added
    await page.getByRole('button', { name: 'HISTORY', exact: true }).click()
    await drawer.getByPlaceholder(/Name this version/).fill('Before the wait')
    await drawer.getByRole('button', { name: 'SAVE THIS VERSION' }).click()
    await says('Version saved')
    await drawer.getByRole('button', { name: 'CLOSE', exact: true }).click()
    await page.getByRole('button', { name: 'STICKY NOTE' }).click()
    await page.locator('textarea').fill('Ask the bank first')
    await page.locator('textarea').blur()
    await expect(page.getByText('Ask the bank first')).toBeVisible()
    await page.getByRole('button', { name: 'WAIT', exact: true }).click()
    await drawer.getByRole('textbox').fill('One more day')
    await drawer.getByRole('button', { name: 'ADD', exact: true }).click()
    await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(boxes).toHaveCount(all + 1)
    await page.getByRole('button', { name: 'HISTORY', exact: true }).click()
    await expect(drawer.getByText('Before the wait', { exact: true })).toBeVisible()
    await drawer.getByRole('button', { name: 'COMPARE' }).last().click() // the published version is the oldest
    await expect(page.getByText('Compared with version 1:')).toBeVisible()
    const published = Number(screenSql(`select count(*) from public.workflow_nodes where version = 1`))
    await expect(page.getByText(`${all + 1 - published} new`, { exact: true })).toBeVisible()
    await expect(page.getByText('0 removed', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByText(/Compared with/)).toHaveCount(0)

    await page.getByRole('button', { name: /^CHECK FOR MISTAKES/ }).click()
    await expect(page.getByText(/^CHECK · \d+ MISTAKE/)).toBeVisible()

    // a run is followed; an answer that comes after EXIT REPLAY does not open it again
    const run = { id: '00000000-0000-4000-8000-000000000001', is_test: true, flow_status: 'RUNNING', flow_version: 0 }
    await page.route('**/rpc/fn_flow_runs', r =>
      r.fulfill({ json: [{ ...run, reference: 'RUN-7', created_at: new Date().toISOString(), done: 0, total: 2 }] }),
    )
    let asked = 0
    await page.route('**/rest/v1/shipments?*', async r => {
      if (++asked > 1) await new Promise(done => setTimeout(done, 1500))
      await r.fulfill({ json: { flow_status: 'RUNNING', reference: 'RUN-7' } }).catch(() => {})
    })
    const start = await boxes.first().getAttribute('data-node')
    await page.route('**/rest/v1/shipment_flow?*', r =>
      r.fulfill({
        json: [{ node_id: start, status: 'DONE', outcome: null, attempts: 1, last_error: null, data: null }],
      }),
    )
    await page.getByRole('button', { name: 'REPLAY A RUN' }).click()
    await page.getByRole('button', { name: /RUN-7/ }).click()
    const exit = page.getByRole('button', { name: 'EXIT REPLAY' })
    await expect(exit).toBeVisible()
    await expect.poll(() => asked, { timeout: 8000 }).toBe(2) // the next look at the run is on its way
    await exit.click()
    await page.waitForTimeout(2000)
    await expect(exit).toHaveCount(0)

    // the canvas shows the new places after TIDY UP, not the ones before
    screenSql(`update public.workflow_nodes set pos_x = pos_x + 9000 where id = '${start}'`)
    await page.reload()
    await page.getByRole('button', { name: 'TIDY UP' }).click()
    await says('Tidied up')
    await page.waitForTimeout(1000) // the view moves a moment after the boxes
    expect((await boxes.first().boundingBox())!.width).toBeGreaterThan(60)
  })

  test('a test run is started, answered and pinned; an older version is put back', async ({ page }) => {
    page.on('dialog', d => d.accept())
    await signIn(page, 'platform')
    await page.goto(addr('/templates'))
    await page.getByText('Import by sea').first().click()
    const boxes = page.locator('[data-node]')
    const drawer = page.getByRole('dialog')
    const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
    await expect(boxes.nth(1)).toBeVisible()

    // the published version, the oldest one, becomes the draft
    await page.getByRole('button', { name: 'HISTORY', exact: true }).click()
    await drawer.getByRole('button', { name: 'VERSIONS ONLY' }).click()
    await drawer.getByRole('button', { name: 'RESTORE' }).last().click()
    await says('Restored into the draft')
    await expect(boxes).toHaveCount(
      Number(
        screenSql(`select count(*) from public.workflow_nodes n join public.templates t on t.id = n.template_id
        where t.name = 'Import by sea' and n.version = 1`),
      ),
    )
    await page.getByRole('button', { name: 'TIDY UP' }).click() // the published boxes have no places here
    await says('Tidied up')

    await page.getByRole('button', { name: /TEST RUN$/ }).click()
    await drawer.locator('textarea').fill('{ not json')
    await drawer.getByRole('button', { name: /RUN THE TEST/ }).click()
    await says('The sample data must be valid JSON')
    await drawer.locator('textarea').fill('{ "reference": "PO-TEST-9" }')
    await drawer.getByLabel(/Answer people boxes automatically/).uncheck()
    await drawer.getByRole('button', { name: /RUN THE TEST/ }).click()
    await says('Test run started')
    await expect(page.getByRole('button', { name: 'EXIT REPLAY' })).toBeVisible()

    // the first box of a person waits for an answer; its output is kept for the next test runs
    const waiting = () =>
      screenSql(
        `select f.node_id from public.shipment_flow f join public.shipments s on s.id = f.shipment_id where s.is_test and f.status = 'ACTIVE' order by f.entered_at desc limit 1`,
      )
    await expect.poll(waiting).not.toBe('')
    const box = page.locator(`[data-node="${waiting()}"]`)
    await box.click()
    await expect(drawer.getByText('THIS TEST IS WAITING FOR YOUR ANSWER')).toBeVisible()
    await drawer.getByRole('button', { name: 'MARK DONE' }).click()
    await says('Answered · the run carries on')
    await expect(drawer.getByText('THIS TEST IS WAITING FOR YOUR ANSWER')).toHaveCount(0)
    await drawer.getByRole('button', { name: /PIN THIS OUTPUT/ }).click()
    await says(/Pinned ·/)
    await drawer.getByRole('button', { name: 'UNPIN' }).click()
    await says('Unpinned')
    await drawer.getByRole('button', { name: 'CLOSE', exact: true }).click()
    await page.getByRole('button', { name: 'EXIT REPLAY' }).click()

    // the run stands in the list until the tests are cleared
    await page.getByRole('button', { name: 'REPLAY A RUN' }).click()
    await expect(page.getByRole('button', { name: /PO-TEST-9/ })).toBeVisible()
    await page.getByRole('button', { name: 'CLEAR TESTS' }).click()
    await expect(page.getByRole('button', { name: /PO-TEST-9/ })).toHaveCount(0)
    expect(screenSql(`select count(*) from public.shipments where reference like 'TEST-PO-TEST-9%'`)).toBe('0')
  })

  test('a ready-made workflow, a described one, and the texts the AI may use', async ({ page }) => {
    page.on('dialog', d => d.accept())
    await page.route('**/rpc/fn_flow_ai_status', r =>
      r.fulfill({ json: { connected: true, model: 'model-a', can_set: true } }),
    )
    await signIn(page, 'platform')
    await page.goto(addr('/templates'))
    await page.getByText('Import by sea').first().click()
    const boxes = page.locator('[data-node]')
    const drawer = page.getByRole('dialog')
    const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
    await expect(boxes.nth(1)).toBeVisible()
    const before = await boxes.count()

    // added below the boxes that are there, then in the place of all of them; the draft is kept each time
    await page.getByRole('button', { name: 'READY-MADE', exact: true }).click()
    await drawer.getByRole('button', { name: /^Employee onboarding/ }).click()
    await expect(drawer.getByText('6 BOXES · 6 ARROWS')).toBeVisible()
    await drawer.getByRole('button', { name: 'ADD BELOW MY BOXES' }).click()
    await says('Ready-made workflow added')
    await expect(boxes).toHaveCount(before + 5) // it has one start already
    await page.getByRole('button', { name: 'READY-MADE', exact: true }).click()
    await drawer.getByRole('button', { name: /^Lead follow-up/ }).click()
    await expect(drawer.getByText(/^Uses AI boxes/)).toBeVisible()
    await page.route('**/rpc/fn_flow_save_point', r => r.fulfill({ status: 400, json: { message: 'No room left' } }))
    await drawer.getByRole('button', { name: 'REPLACE MY BOXES' }).click()
    await says('No room left')
    await expect(boxes).toHaveCount(before + 5) // nothing is replaced that could not be kept
    await page.unroute('**/rpc/fn_flow_save_point')
    await drawer.getByRole('button', { name: 'REPLACE MY BOXES' }).click()
    await expect(boxes).toHaveCount(10)

    // described in words: a lost connection is told, the second answer is drawn
    let asked = 0
    const spec = {
      summary: 'Two steps',
      nodes: [
        { key: 'start', kind: 'START' },
        { key: 'a', kind: 'TASK', label: 'Weigh the goods' },
        { key: 'end', kind: 'END' },
      ],
      edges: [
        { from: 'start', to: 'a' },
        { from: 'a', to: 'end' },
      ],
    }
    await page.route('**/api/flow/generate', r => (++asked === 1 ? r.abort() : r.fulfill({ json: { ok: true, spec } })))
    await page.getByRole('button', { name: /DESCRIBE IT$/ }).click()
    await expect(drawer.getByRole('button', { name: /DRAFT IT$/ })).toBeDisabled()
    await drawer.locator('textarea').fill('Weigh the goods, then finish')
    await drawer.getByRole('button', { name: /DRAFT IT$/ }).click()
    await says('Could not draft the workflow')
    await drawer.getByRole('button', { name: /DRAFT IT$/ }).click()
    await expect(drawer.getByText('DRAFT · TWO STEPS')).toBeVisible()
    await drawer.getByRole('button', { name: 'REPLACE MY BOXES' }).click()
    await expect(boxes).toHaveCount(3)
    await expect(page.getByText('Weigh the goods')).toBeVisible()

    // the settings: unreadable is not "no documents yet"; a text is uploaded, changed and deleted
    await page.route('**/rest/v1/workflow_knowledge?*', r => r.fulfill({ status: 500, json: { message: 'Down' } }))
    await page.getByRole('button', { name: 'AI SETTINGS' }).click()
    await expect(drawer.getByRole('alert')).toBeVisible()
    await expect(drawer.getByText(/^No documents yet/)).toHaveCount(0)
    await page.unroute('**/rest/v1/workflow_knowledge?*')
    await drawer.getByRole('button', { name: 'TRY AGAIN' }).click()
    await expect(drawer.getByText(/^No documents yet/)).toBeVisible()
    const upload = drawer.locator('input[type=file]')
    await upload.setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('x') })
    await says(/Upload a .txt, .md, .csv or .json file/)
    await upload.setInputFiles({ name: 'Refunds.txt', mimeType: 'text/plain', buffer: Buffer.from('Within 30 days') })
    await drawer.getByRole('button', { name: 'SAVE DOCUMENT' }).click()
    await expect(drawer.getByText('Refunds', { exact: true })).toBeVisible()
    await drawer.getByRole('button', { name: 'EDIT', exact: true }).click()
    await drawer.getByPlaceholder('Paste the text here').fill('Within 60 days')
    await drawer.getByRole('button', { name: 'SAVE DOCUMENT' }).click()
    const texts = () => screenSql(`select title || ': ' || content from public.workflow_knowledge`)
    await expect.poll(texts).toBe('Refunds: Within 60 days')
    await drawer.getByRole('button', { name: 'DELETE', exact: true }).click()
    await expect.poll(texts).toBe('')

    // the key of the AI service is sent once and not kept on the screen
    const sent: unknown[] = []
    await page.route('**/rpc/fn_set_ai_key', r => {
      sent.push(r.request().postDataJSON())
      return r.fulfill({ status: 204 })
    })
    await drawer.getByPlaceholder('sk-ant-…').fill('invented')
    const save = drawer.getByRole('button', { name: 'SAVE', exact: true }) // of the key, then of the monthly limit
    await save.first().click()
    await expect(drawer.getByPlaceholder('sk-ant-…')).toHaveValue('')
    await drawer.getByRole('button', { name: 'REMOVE KEY' }).click()
    await expect
      .poll(() => sent)
      .toEqual([
        { p_key: 'invented', p_model: 'model-a' },
        { p_key: '', p_model: 'model-a' },
      ])

    // the monthly limit of the organization: the general one until it has its own
    await expect(drawer.getByText('$0.00 / $20.00')).toBeVisible()
    await drawer.getByLabel('Monthly limit (USD)').fill('35')
    await save.last().click()
    await expect(drawer.getByText('$0.00 / $35.00')).toBeVisible()
    await drawer.getByRole('button', { name: 'USE THE GENERAL LIMIT' }).click()
    await expect(drawer.getByText('$0.00 / $20.00')).toBeVisible()
  })
})

test('the API integrations screen: filter, details, switch, data and jobs', async ({ page }) => {
  await page.clock.install() // the time a message stays is checked below
  // The data sources are invented here: the test database has none, and no outside service is called.
  const source = {
    code: 'AIR_ONE',
    provider_name: 'Air One',
    industry: 'AVIATION',
    category: 'FLIGHT_POSITIONS',
    free_access_status: 'FREE_LIMITED',
    commercial_use_allowed: 'YES',
    connector_key: 'air_one',
    credentials_missing: 1,
    enabled: false,
    health: 'UP',
    status: 'ACTIVE',
    verification_status: 'VERIFIED',
  }
  const job = { id: 'j', job_key: 'air_one.positions', enabled: true, status: 'OK', sync_frequency: '1 hour' }
  const asked: Record<string, unknown>[] = []
  const answer = async (name: string, json: unknown) =>
    page.route(`**/rpc/${name}`, route => {
      asked.push({ name, ...route.request().postDataJSON() })
      return route.fulfill({ json })
    })
  await answer('fn_intel_all_get', true)
  await answer('fn_intel_providers', [source, { ...source, code: 'SEA_TWO', provider_name: 'Sea Two' }])
  await answer('fn_intel_provider', {
    ...source,
    description: 'Positions of aircraft',
    provider_website: 'https://air.example.com',
    credentials: [{ name: 'key', env: 'AIR_ONE_KEY', status: 'MISSING' }],
    endpoints: [
      { id: 'e', endpoint_name: 'Positions', endpoint_status: 'OK', http_method: 'GET', endpoint_url: '/v1' },
    ],
    jobs: [job],
    usage_7d: { calls: 12, errors: 1, avg_ms: 80 },
  })
  await answer('fn_intel_monitor', {
    rows: { positions: 7 },
    jobs: [{ ...job, fetched: 9, inserted: 5, updated: 4 }],
    calls_24h: [{ code: 'AIR_ONE', calls: 12, errors: 1, avg_ms: 80, consumed: 3 }],
    database_bytes: 200 * 1048576,
    schema_bytes: 2 * 1048576,
  })
  await answer('fn_intel_search', [{ id: 'v', vessel_name: 'Nile Star', speed_knots: 12.346 }])
  await page.route('**/api/intel/**', route => {
    asked.push({ name: new URL(route.request().url()).pathname, ...route.request().postDataJSON() })
    const results = [{ ok: true, fetched: 3, inserted: 2, updated: 1 }]
    return route.fulfill({ json: { ok: true, detail: 'reached', checked: 2, configured: 1, results } })
  })
  await signIn(page, 'platform')
  await page.goto(addr('/admin/integrations'))
  await page.getByRole('button', { name: 'EXPAND', exact: true }).click()

  const row = page.locator('tr', { hasText: 'Air One' })
  await expect(row).toContainText('FLIGHT POSITIONSFREE · LIMITEDYES')
  await page.getByLabel('Search providers').fill('air')
  await expect.poll(() => asked.at(-1)).toMatchObject({ name: 'fn_intel_providers', p_q: 'air' })
  await row.getByRole('switch').click()
  await expect(page.getByText('Air One switched on')).toBeVisible()
  expect(asked).toContainEqual(expect.objectContaining({ action: 'enable', code: 'AIR_ONE', enabled: true }))

  await row.click()
  const drawer = page.getByRole('dialog')
  for (const text of ['Positions of aircraft', 'https://air.example.com', 'AIR_ONE_KEY', 'ENDPOINTS (1)', '12 calls']) {
    await expect(drawer.getByText(text).first()).toBeVisible()
  }
  await drawer.getByRole('button', { name: 'TEST CONNECTION' }).click()
  await expect(page.getByText('AIR_ONE: reached')).toBeVisible()
  await drawer.getByRole('button', { name: 'CLOSE', exact: true }).click()

  await page.getByRole('button', { name: 'CONNECTIONS', exact: true }).click()
  await expect(row).toContainText('1 MISSING')
  await page.getByRole('button', { name: 'CHECK CREDENTIALS' }).click()
  await expect(page.getByText('1 of 2 credential variables')).toBeVisible()

  await page.getByRole('button', { name: 'DATA', exact: true }).click()
  await page.getByRole('button', { name: 'VESSELS' }).click()
  await page.getByLabel('Area').fill('10, 20, 30, 40')
  await page.getByRole('button', { name: 'SEARCH', exact: true }).click()
  await expect(page.locator('tr', { hasText: 'Nile Star' })).toContainText('12.35')
  expect(asked.at(-1)).toMatchObject({ p_kind: 'MARITIME', p_min_lat: 10, p_min_lon: 20, p_max_lat: 30, p_max_lon: 40 })

  await page.getByRole('button', { name: 'MONITORING' }).click()
  await expect(page.getByText('200.0 MB')).toBeVisible()
  await expect(page.locator('tr', { hasText: 'air_one.positions' })).toContainText('9 / 5 / 4')
  await page.getByRole('button', { name: 'SYNC NOW' }).click()
  await expect(page.getByText('air_one.positions: 3 fetched, 2 new, 1 updated')).toBeVisible()
  // two messages shortly after each other: the end of the first (after 3.8 seconds) does not take the second one away
  await page.clock.fastForward(2000)
  await page.getByRole('switch').first().click()
  const off = page.getByText('All APIs switched off')
  await expect(off).toBeVisible()
  await page.clock.fastForward(2500)
  await page.waitForTimeout(200) // a message that goes away needs a moment to do so
  await expect(off).toBeVisible()
  await page.clock.fastForward(2500)
  await expect(off).toBeHidden()
})

test('one person at a time edits an order', async ({ browser }) => {
  test.setTimeout(90_000)
  let looks = false // the second screen looks at who is editing when it opens and every 30 seconds: not before the click below
  const [first, second] = await Promise.all(
    ['purchaser', 'manager'].map(async who => {
      const page = await (await browser.newContext()).newPage()
      if (who === 'manager') {
        await page.route('**/rpc/fn_order_editors*', route => (looks ? route.fallback() : route.fulfill({ json: [] })))
      }
      await signIn(page, who)
      await page.goto(addr('/orders/purchase'))
      return page
    }),
  )
  const row = (p: Page) => p.locator('tr', { hasText: 'PO-1' }).first()
  const edit = (p: Page) => row(p).getByRole('button', { name: 'EDIT', exact: true })

  await edit(first).click()
  await expect(first.getByRole('dialog')).toBeVisible()
  // the second screen still shows the button until its next look at the list, but the order does not open
  await expect(edit(second)).toBeEnabled()
  looks = true
  await edit(second).click()
  await expect(second.getByText('Editing this order right now, try again later')).toBeVisible()
  await expect(second.getByRole('dialog')).toHaveCount(0)
  await expect(row(second).getByText('EDITING NOW')).toBeVisible()
  await expect(edit(second)).toBeDisabled()

  await first.getByRole('dialog').getByRole('button', { name: 'CANCEL' }).click()
  await second.reload()
  await edit(second).click()
  await expect(second.getByRole('dialog')).toBeVisible()
})

test('a refused save is told and keeps what was typed: quotations and the status of a shipment', async ({ page }) => {
  const id = screenSql(`select id from public.shipments where reference = 'SHIP-1'`)
  const main = page.getByRole('main')
  const refuse = (table: string) =>
    page.route(`**/rest/v1/${table}*`, r => r.fulfill({ status: 403, json: { message: 'Not for you' } }))
  const told = () => expect(main.getByRole('alert').filter({ hasText: 'Not for you' })).toBeVisible()
  await signIn(page, 'manager')

  await page.goto(addr(`/shipments/${id}/quotations`))
  const name = main.getByPlaceholder(/forward/i).first()
  const submit = main.getByRole('button', { name: 'SUBMIT QUOTATION' })
  await name.fill('Sea Test')
  await main.getByPlaceholder('0.00').fill('1200.5')
  await refuse('quotations')
  await submit.click()
  await told()
  await expect(name).toHaveValue('Sea Test')
  await expect(main.getByPlaceholder('0.00')).toHaveValue('1200.5')
  await page.unroute('**/rest/v1/quotations*')
  await submit.click()
  await expect(name).toHaveValue('')
  await name.fill('Air Test')
  await main.getByPlaceholder('0.00').fill('900')
  await submit.click()
  await expect(name).toHaveValue('')

  // the choice made before stays when another one is refused
  const state = () =>
    screenSql(
      `select string_agg(lsp_name || ' ' || status, ', ' order by lsp_name) from public.quotations where shipment_id = '${id}'`,
    )
  await page.goto(addr(`/shipments/${id}/rate-comparison`))
  await main.getByRole('button', { name: 'SELECT', exact: true }).first().click()
  await expect(main.getByText('✓ SELECTED')).toBeVisible()
  const before = state()
  await refuse('quotations')
  await main.getByRole('button', { name: 'SELECT', exact: true }).click()
  await told()
  expect(state()).toBe(before)
  await page.unroute('**/rest/v1/quotations*')
  await main.getByRole('button', { name: 'SELECT', exact: true }).click()
  await expect.poll(state).not.toBe(before)
  await expect.poll(() => state().match(/ SELECTED/g)).toHaveLength(1) // the one chosen before is given up right after

  // one that is still open
  await page.goto(addr(`/shipments/${screenSql(`select id from public.shipments where reference = 'SHIP-3'`)}`))
  await refuse('shipments')
  await expect(async () => {
    await main.getByRole('button', { name: 'ACTIVATE' }).click({ timeout: 1000 })
    await expect(main.getByRole('alert').filter({ hasText: 'Not for you' })).toBeVisible({ timeout: 2000 })
  }).toPass() // a press before the page listens is lost
  await page.unroute('**/rest/v1/shipments*')

  // a page that cannot be read says so, it does not show an empty form
  screenSql('revoke select on public.bl_checks from authenticated')
  await page.goto(addr(`/shipments/${id}/bl-check`))
  await expect(main.getByText('Something went wrong')).toBeVisible()
  screenSql('grant select on public.bl_checks to authenticated')
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(main.getByRole('checkbox', { name: 'CBM correct' })).toBeVisible()
})

test('the external organizations list opens with its search', async ({ page }) => {
  await signIn(page, 'platform')
  await page.goto(addr('/external-organizations?q=abc'))
  await page.waitForURL(u => u.pathname === addr('/external-organizations') && u.searchParams.get('q') === 'abc')
  await expect(
    page
      .getByText(/^external organizations$/i)
      .filter({ visible: true })
      .first(),
  ).toBeVisible()
})

test('a new partner needs a tax ID, or the answer that it has none', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/external-organizations/new'))
  const save = page.getByRole('button', { name: 'CREATE EXTERNAL ORGANIZATION' })
  await page.getByPlaceholder('Full legal name').fill('Tax Question Trading')
  await expect(save).toBeDisabled()
  await page.getByPlaceholder('Tax registration number').fill('100-261-175')
  // this form asks no role, so the place may wait; a zone needs its name (docs/adr/0084)
  await expect(save).toBeEnabled()
  await page.getByLabel('MAINLAND OR ZONE').selectOption('FREE_ZONE')
  await expect(save).toBeDisabled()
  await page.getByLabel('MAINLAND OR ZONE').selectOption('DOMESTIC')
  await expect(save).toBeEnabled()
  await page.getByLabel('This organization has no tax ID').check()
  await expect(page.getByPlaceholder('Tax registration number')).toBeDisabled()
  await expect(save).toBeEnabled()
})

/** The rights of a Logistics Manager on the external organizations for this user, one organization that NILE added itself, and two cities. */
const partnerRights = () =>
  screenSql(`set session_replication_role = replica;
      insert into public.permissions (code, module, name) select c, 'partners', c from unnest(array['partners.view', 'partners.edit']) c on conflict do nothing;
      insert into public.role_permissions (role_code, permission_code) select 'logistics_manager', c from unnest(array['partners.view', 'partners.edit']) c on conflict do nothing;
      update core.organizations set created_by_organization_id = (select tenant_id from public.users where username = 'manager') where legal_name_en = 'Fresh Vendor';
      update core.org_role_type set partner_role = true where code in ('VND', 'CUS');
      insert into public.cities (country_code, name) values ('EG', 'Giza'), ('EG', 'Suez') on conflict do nothing`)

// one after another: they change the same organization
test.describe('the window of one external organization', () => {
  test.describe.configure({ mode: 'default' })
  test.setTimeout(30_000)
  const open = async (page: Page, name = 'Fresh') => {
    await signIn(page, 'manager')
    await page.goto(addr(`/external-organizations?q=${name}`))
    await page
      .getByText({ Fresh: 'Fresh Vendor', Delta: 'Delta Mills' }[name] ?? name)
      .filter({ visible: true })
      .first()
      .click()
    const drawer = page.getByRole('dialog')
    return {
      drawer,
      field: (name: string) => drawer.getByLabel(new RegExp(`^${name}`)).last(),
      save: async () => {
        await drawer
          .getByRole('button', { name: /^save$/i })
          .last()
          .click()
        await expect(drawer.getByRole('button', { name: /^cancel$/i })).toHaveCount(0)
      },
      edit: () =>
        drawer
          .getByRole('button', { name: /^edit$/i })
          .first()
          .click(),
    }
  }

  test.beforeAll(() => partnerRights())

  test('a site keeps its city when something else is changed', async ({ page }) => {
    const city = () =>
      screenSql(
        `select coalesce(c.name, 'none') from public.sites s left join public.cities c on c.id = s.city_id where s.name = 'Mill'`,
      )
    const { drawer, field, save, edit } = await open(page)
    await drawer.getByRole('button', { name: /ADD SITE/i }).click()
    await field('Site name').fill('Mill')
    await choosePlace(drawer)
    await field('City').fill('giza')
    await save()
    await expect.poll(city).toBe('Giza')
    await edit()
    await field('Address').fill('Gate 4')
    await save()
    await expect(drawer.getByText('Gate 4')).toBeVisible()
    expect(city()).toBe('Giza')
    await edit()
    await field('City').fill('Suez')
    await save()
    await expect.poll(city).toBe('Suez')
    // a city that is not in the list is not dropped in silence
    await edit()
    await field('City').fill('Nowhere')
    await save()
    await expect(page.getByText('This city is not in the city list, so it was not saved')).toBeVisible()
    expect(city()).toBe('Suez')
    await drawer
      .getByRole('button', { name: /^delete$/i })
      .first()
      .click()
    await page.getByRole('alertdialog').getByRole('button').last().click()
    await expect.poll(() => screenSql(`select count(*) from public.sites where name = 'Mill'`)).toBe('0')
  })

  test('the usual routes of a vendor are set before there is a shipment, one for each mode of transport', async ({
    page,
  }) => {
    const { drawer, field, save } = await open(page)
    const routes = drawer.locator('section').filter({ hasText: /^Usual routes/i })
    const add = async (mode: string) => {
      await drawer.getByRole('button', { name: /ADD ROUTE/i }).click()
      await field('KIND OF SHIPMENT').selectOption('FIN')
      await field('MODE OF TRANSPORT').selectOption(mode)
      await save()
    }
    // the same country is local: for a free zone the Logistics team says foreign
    await drawer.getByRole('button', { name: /^change to foreign$/i }).click()
    await expect(drawer.getByText('FIN')).not.toHaveCount(0)
    await add('OFCL')
    await add('APAX')
    await expect(routes.getByRole('button', { name: /^delete$/i })).toHaveCount(2)
    // the same mode twice is refused, and the boxes stay
    await drawer.getByRole('button', { name: /ADD ROUTE/i }).click()
    await field('MODE OF TRANSPORT').selectOption('OFCL')
    await drawer
      .getByRole('button', { name: /^save$/i })
      .last()
      .click()
    await expect(page.getByText(/There is already a usual route/)).toBeVisible()
    await drawer
      .getByRole('button', { name: /^cancel$/i })
      .last()
      .click()
    await drawer.getByRole('button', { name: /^change to local$/i }).click()
    await expect(drawer.getByRole('button', { name: /^change to foreign$/i })).toBeVisible()
    await drawer.getByRole('button', { name: /ADD ROUTE/i }).click()
    await field('KIND OF SHIPMENT').selectOption('LIN')
    await expect(drawer.getByText('PORT OF TRANSIT (POT)')).toHaveCount(0)
    await field('MODE OF TRANSPORT').selectOption('DOMT')
    await save()
    // only the routes of a local organization are shown; the others are kept
    await expect(routes.getByRole('button', { name: /^delete$/i })).toHaveCount(1)
    for (const left of [0, 1, 0]) {
      await routes
        .getByRole('button', { name: /^delete$/i })
        .first()
        .click()
      await page.getByRole('alertdialog').getByRole('button').last().click()
      if (left === 0 && (await drawer.getByRole('button', { name: /^change to foreign$/i }).count())) {
        await expect(routes.getByRole('button', { name: /^delete$/i })).toHaveCount(0)
        await drawer.getByRole('button', { name: /^change to foreign$/i }).click()
        await expect(routes.getByRole('button', { name: /^delete$/i })).toHaveCount(2)
      } else await expect(routes.getByRole('button', { name: /^delete$/i })).toHaveCount(left)
    }
    const left = `select count(*) from ops.party_route r join core.organizations o on o.organization_id = r.party_organization_id
      where o.legal_name_en = 'Fresh Vendor'`
    expect(screenSql(left)).toBe('0')
  })

  test('the categories of its organization type are ticked, and the list is filtered by them', async ({ page }) => {
    screenSql(`insert into md.pct (tenant_id, row_key, pct_code, pct_name, org_type)
        select t.id('NILE'), code, code, name, type from (values ('MKTS', 'Make to Stock', 'MFG'),
          ('MKTO', 'Make to Order', 'MFG'), ('RTLR', 'Retailer', 'TRD')) x (code, name, type) on conflict do nothing;
      select core.org_create('Category Mill', null, 'EG');
      update core.organizations set org_type = 'MFG' where legal_name_en = 'Category Mill';
      insert into public.partner_relationships (tenant_id, partner_org_id, partner_code, approval_status, is_active)
        select t.id('NILE'), organization_id, 'CAT-1', 'approved', true
          from core.organizations where legal_name_en = 'Category Mill'`)
    const { drawer } = await open(page, 'Category Mill')
    const part = drawer.locator('section').filter({ hasText: /^Categories/i })
    await part.getByRole('button', { name: /^edit$/i }).click()
    await expect(part.getByRole('checkbox')).toHaveCount(2) // those of a manufacturer only
    await part.getByRole('checkbox', { name: /Make to Order/ }).check()
    await part.getByRole('button', { name: /^save$/i }).click()
    await expect(part.getByRole('checkbox')).toHaveCount(0)
    await expect(part).toContainText('MKTO · Make to Order')
    await page.goto(addr('/external-organizations')) // the window is closed
    await page.getByLabel('Category', { exact: true }).selectOption('MKTO')
    await expect(rowOf(page, 'Category Mill')).toContainText('MKTO · Make to Order')
    await page.getByLabel('Category', { exact: true }).selectOption('RTLR')
    await expect(rowOf(page, 'Category Mill')).toHaveCount(0)
  })

  test('a role of an external organization is ended', async ({ page }) => {
    const { drawer } = await open(page)
    await drawer.getByRole('button', { name: /^end role$/i }).click()
    await expect(drawer.getByText(/Until \d{4}-\d{2}-\d{2}/)).toBeVisible()
    await expect(drawer.getByRole('button', { name: /^end role$/i })).toHaveCount(0)
  })

  test('its numbers, own code, roles and connection', async ({ page }) => {
    const { drawer, field } = await open(page, 'Delta')
    const code = field('External organization code')
    await expect(field('Legal name')).toBeDisabled()
    await expect(drawer.getByText('Portal Customer')).toBeVisible()
    await field('Alias').fill('The mill')
    await code.fill('DELTA-1')
    await drawer.getByRole('button', { name: /^save$/i }).click()
    await expect(page.getByRole('dialog', { name: 'The mill' })).toBeVisible()
    expect(
      screenSql(`select partner_code || ' ' || alias from public.partner_relationships where alias = 'The mill'`),
    ).toBe('DELTA-1 The mill')
    await drawer.getByRole('button', { name: /^request connection$/i }).click()
    await expect(drawer.getByText('Pending', { exact: true })).toBeVisible()
  })

  test('a registration number and a role are added, a contact is deleted', async ({ page }) => {
    const { drawer, field, save } = await open(page)
    await drawer.getByRole('button', { name: '+ Add', exact: true }).click()
    await drawer.locator('select').filter({ hasText: 'SWIFT' }).selectOption('CR')
    await drawer
      .getByRole('button', { name: /^cancel$/i })
      .locator('xpath=../..')
      .locator('input')
      .last()
      .fill('12-34 5')
    await drawer
      .getByRole('button', { name: /^save$/i })
      .first()
      .click()
    await expect(drawer.getByText('12345', { exact: true })).toBeVisible()
    await drawer.getByLabel('Add role').selectOption('CUS')
    await drawer.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(drawer.getByRole('button', { name: /^end role$/i })).not.toHaveCount(0)
    await expect
      .poll(() =>
        screenSql(`select count(*) from public.relationship_roles rr join public.partner_relationships r on r.id = rr.relationship_id
            join core.organizations c on c.organization_id = r.partner_org_id where c.legal_name_en = 'Fresh Vendor' and rr.role_type = 'CUS'`),
      )
      .toBe('1')
    await drawer.getByRole('button', { name: /ADD CONTACT/i }).click()
    await field('Full name').fill('Short Stay')
    await save()
    const row = drawer.getByText('Short Stay', { exact: false }).locator('xpath=../..')
    await row.getByRole('button', { name: /^delete$/i }).click()
    await page.getByRole('alertdialog').getByRole('button').last().click()
    await expect(drawer.getByText('Short Stay')).toHaveCount(0)
  })

  test('the phone and e-mail of a new contact are stored and shown', async ({ page }) => {
    const { drawer, field, save } = await open(page)
    await drawer.getByRole('button', { name: /ADD CONTACT/i }).click()
    await field('Full name').fill('Mona Contact')
    await field('Phone').fill('+20 100 000 0000')
    await field('Email').fill('mona@example.com')
    await save()
    await expect(drawer.getByText('+20 100 000 0000 · mona@example.com')).toBeVisible()
  })
})

test('the organisation: departments, functions and the people in them', async ({ page }) => {
  test.setTimeout(120_000)
  await signIn(page, 'manager')
  await page.goto(addr('/organisation'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const drawer = page.getByRole('dialog')
  const save = async () => {
    await drawer.getByRole('button', { name: 'SAVE' }).click()
    await expect(drawer).toHaveCount(0)
  }
  /** The card of one department in the list under the diagram. */
  const card = (name: string) =>
    page.getByRole('button', { name: new RegExp(`^(Expand|Collapse) ${name}$`) }).locator('xpath=../..')

  await button('+ DEPARTMENT').click()
  await drawer.getByLabel(/^name/i).fill('Quality')
  await save()
  await says(/Department added/)
  await button('Expand Quality').click()
  await expect(card('Quality').getByText('No functions or members yet.')).toBeVisible()
  await card('Quality').getByRole('button', { name: 'RENAME' }).click()
  await drawer.getByLabel(/^name/i).fill('Quality control')
  await drawer.getByLabel(/^name/i).press('Enter')
  await says(/Department renamed/)
  const quality = card('Quality control')

  // the same name twice is refused in words
  await button('+ DEPARTMENT').click()
  await drawer.getByLabel(/^name/i).fill('Quality control')
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await says(/There is already a department called "Quality control"/)
  await drawer.getByRole('button', { name: 'CANCEL' }).click()

  for (const [name, code] of [
    ['Sampling', 'smp'],
    ['Release', ''],
  ]) {
    await quality.getByRole('button', { name: '+ FUNCTION' }).click()
    await drawer.getByLabel(/^name/i).fill(name)
    await drawer.getByLabel(/^code/i).fill(code)
    await save()
    await expect(quality.getByRole('button', { name: `Expand ${name}` })).toBeVisible()
  }
  await expect(quality.getByText('2 FUNCTIONS · 0 MEMBERS')).toBeVisible()
  await expect(quality.getByText('SMP', { exact: true })).toBeVisible()

  // order, off and on, another name
  const names = () => quality.getByRole('button', { name: /^(Expand|Collapse) (Sampling|Release)$/ })
  const second = names().nth(1).locator('xpath=..')
  const last = (await names().nth(1).getAttribute('aria-label'))!
  await second.getByTitle('Move up').click()
  await expect(names().first()).toHaveAttribute('aria-label', last)
  const sampling = quality.getByRole('button', { name: /^(Expand|Collapse) Sampling$/ }).locator('xpath=../..')
  await sampling.getByRole('button', { name: 'OFF', exact: true }).click()
  await expect(sampling.getByRole('button', { name: 'ON', exact: true })).toBeVisible()
  await sampling.getByRole('button', { name: 'ON', exact: true }).click()
  await expect(sampling.getByRole('button', { name: 'OFF', exact: true })).toBeVisible()

  // a person goes in: counted, in both diagrams, and out again
  await sampling.getByRole('button', { name: 'Expand Sampling' }).click()
  await expect(sampling.getByText('Nobody has this function yet.')).toBeVisible()
  await sampling.getByRole('combobox').last().selectOption({ label: 'warehouse' })
  await expect(quality.getByText('2 FUNCTIONS · 1 MEMBER')).toBeVisible()
  await page.getByText('HIERARCHY', { exact: true }).click() // the title opens the card
  const tree = page.locator('.byk-tree')
  await expect(tree.locator('.byk-stack .byk-node', { hasText: 'Sampling · SMP' })).toContainText('warehouse')
  await sampling.getByRole('button', { name: 'Expand warehouse' }).click()
  await expect(sampling.getByText('DEPARTMENTS', { exact: true })).toBeVisible()
  await button('REPORTING LINES').click()
  await expect(tree.locator('.byk-node', { hasText: 'warehouse' }).last()).toContainText('Quality control · Sampling')
  await page.getByText('HIERARCHY', { exact: true }).click()
  await expect(tree).toHaveCount(0)
  await sampling.getByRole('button', { name: 'TAKE OUT' }).click()
  await expect(sampling.getByText('Nobody has this function yet.')).toBeVisible()

  await sampling.getByRole('button', { name: 'DELETE' }).click()
  await expect(drawer.getByText(/Nobody uses it yet/)).toBeVisible()
  await drawer.getByRole('button', { name: 'DELETE' }).click()
  await says(/Function deleted/)
  await expect(quality.getByText(/^1 FUNCTION ·/)).toBeVisible()

  await quality.getByRole('button', { name: 'SWITCH OFF' }).click()
  await expect(quality.getByText('SWITCHED OFF')).toBeVisible()
  await quality.getByRole('button', { name: 'DELETE', exact: true }).first().click()
  await expect(drawer.getByText(/Its 1 function\(s\) stay/)).toBeVisible()
  await drawer.getByRole('button', { name: 'DELETE' }).click()
  await says(/Department deleted/)
  await expect(button('Collapse Quality control')).toHaveCount(0)

  // the function that stayed is taken away too, and the seven departments are locked
  await button('EXPAND ALL').click()
  const left = page.getByRole('button', { name: 'Collapse Release' }).locator('xpath=../..')
  await left.getByRole('button', { name: 'DELETE' }).click()
  await drawer.getByRole('button', { name: 'DELETE' }).click()
  await says(/Function deleted/)
  await expect(card('Treasury').getByText(/Cannot be renamed, switched off or deleted/)).toBeVisible()
  await button('COLLAPSE ALL').click()
  await expect(page.getByText(/Cannot be renamed, switched off or deleted/)).toHaveCount(0)
})

test('a portal admin edits every detail of an organization, also of one in the general directory', async ({ page }) => {
  screenSql(`set session_replication_role = replica;
    insert into md.sty (row_key, tenant_id, sty_code, sty_name) values ('WHS', 'a1000000-0000-0000-0000-000000000001', 'WHS', 'Warehouse') on conflict do nothing;
    select core.org_create('Quiet Weavers', null, 'EG', null, null)
      where not exists (select 1 from core.organizations where legal_name_en like 'Quiet Weavers%')`)
  await signIn(page, 'platform')
  await page.goto(addr('/platform/organizations'))
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  await page.getByRole('button', { name: 'EXPAND', exact: true }).click()
  await expect(page.getByRole('button', { name: /Delta Mills/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Quiet Weavers/ })).toHaveCount(0)
  await page.getByPlaceholder('Search name or Tax ID…').fill('quiet')
  await page.getByRole('button', { name: /GENERAL DIRECTORY.*Quiet Weavers/ }).click()
  await page.getByRole('button', { name: 'EDIT DETAILS' }).click()

  const drawer = page.getByRole('dialog')
  const press = (name: string) => drawer.getByRole('button', { name, exact: true }).click()
  // the name, the country and the group
  await drawer.getByLabel(/^LEGAL NAME/).fill('Quiet Weavers Ltd')
  await drawer.getByLabel('COUNTRY').selectOption('EG')
  await drawer.getByLabel('BELONGS TO THE GROUP').fill('delta')
  await press('Delta Mills')
  await press('SAVE DETAILS')
  await says(/Saved/)
  await expect(page.getByText('QUIET WEAVERS LTD', { exact: true })).toBeVisible()

  // a number that belongs to somebody else is refused, its own is saved and corrected
  await press('+ ADD NUMBER')
  await expect(drawer.getByRole('button', { name: 'SAVE', exact: true })).toBeDisabled()
  await drawer.getByLabel(/^NUMBER/).fill('900-100')
  await press('SAVE')
  const row = (name: string) => drawer.getByRole('group', { name, exact: true })
  await row('900-100').getByRole('button', { name: 'EDIT' }).click()
  await drawer.getByLabel(/^NUMBER/).fill('900-200')
  await press('SAVE')
  await expect(row('900-200')).toContainText('Tax ID · Egypt')

  // an address and a contact there; the address goes, the contact stays
  await press('+ ADD ADDRESS')
  await drawer.getByLabel(/^NAME/).fill('Mill 1')
  await drawer.getByLabel('SITE TYPE').selectOption('WHS')
  await choosePlace(drawer)
  await drawer.getByLabel('CITY').fill('Tanta')
  await press('SAVE')
  await expect(row('Mill 1')).toContainText('Warehouse · EGZZP · Zz place · Tanta · Egypt')
  await press('+ ADD CONTACT')
  await drawer.getByLabel(/^FULL NAME/).fill('Salma Quiet')
  await drawer.getByLabel('SITE', { exact: true }).selectOption({ label: 'Mill 1' })
  await drawer.getByLabel('Main contact').check()
  await press('SAVE')
  await expect(row('Salma Quiet')).toContainText('Mill 1')
  await row('Mill 1').getByRole('button', { name: 'DELETE' }).click()
  await press('YES, DELETE')
  await expect(row('Mill 1')).toHaveCount(0)
  await expect(row('Salma Quiet')).not.toContainText('Mill 1')
  expect(
    screenSql(`select o.legal_name_en || '|' || o.country_code || '|' || g.legal_name_en || '|' || i.id_value || '|' || p.full_name
      from core.organizations o join core.organizations g on g.org_uid::text = o.parent_org_uid join core.org_identifiers i on i.org_uid = o.org_uid::text
      join public.partner_contacts p on p.tenant_id = o.organization_id where o.legal_name_en like 'Quiet Weavers%'`),
  ).toBe('Quiet Weavers Ltd|EG|Delta Mills|900-200|Salma Quiet')

  // it has no people or departments yet; the address of the page opens it again
  const id = screenSql(`select organization_id from core.organizations where legal_name_en like 'Quiet Weavers%'`)
  await page.goto(addr(`/platform/organizations?company=${id}`))
  await expect(page.getByText('QUIET WEAVERS LTD', { exact: true })).toBeVisible()
  await expect(page.getByText(/^PEOPLE · /)).toHaveCount(0)
})

test('the people of an organization: added, changed, switched off, removed and restored', async ({ page }) => {
  const org = screenSql(`select u.tenant_id from public.users u where u.username = 'delta_manager'`)
  screenSql(`set session_replication_role = replica;
    insert into auth.users (id, email, aud, role) select md5(k)::uuid, k || '@example.com', 'authenticated', 'authenticated'
      from unnest(array['Nora 10', 'Nora 2']) k on conflict do nothing;
    insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
      select md5(k)::uuid, '${org}', 'OPERATOR', k, k || '@example.com', replace(k, ' ', '.'), 'stakeholder_user'
      from unnest(array['Nora 10', 'Nora 2']) k on conflict do nothing;
    insert into public.portal_invites (organization_id, full_name, email, portal_role) select '${org}', k, k || '@example.com', 'stakeholder_user'
      from unnest(array['Ivy Invited', 'Ian Invited']) k`)
  // logins are made with the key of the server, which this back end does not have: the messages to it are checked
  const sent: Record<string, unknown>[] = []
  await page.route('**/api/admin/logins', async r => {
    const body = r.request().postDataJSON() as Record<string, unknown>
    sent.push({ method: r.request().method(), ...body })
    if (body.username === 'taken') return r.fulfill({ status: 409, json: { error: 'That username is already in use' } })
    await r.fulfill({ json: { username: body.username } })
  })
  page.on('dialog', d => d.accept())
  await signIn(page, 'platform')
  await page.goto(addr('/platform/organizations'))
  await page.getByRole('button', { name: 'EXPAND', exact: true }).click()
  await page.getByRole('button', { name: /Delta Mills/ }).click()
  await page.getByText(/^PEOPLE · \d/).click() // the title opens the card
  await page.getByText(/^AWAITING LOGIN · 2/).click()
  const row = (name: string) => page.locator('tr', { has: page.locator('td', { hasText: new RegExp(`^${name}`) }) })
  const press = (name: string, button: string) => row(name).getByRole('button', { name: button, exact: true }).click()
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const drawer = page.getByRole('dialog')
  const pressed = (button: string) => drawer.getByRole('button', { name: button, exact: true }).click()

  // the list, by name from A, and turned around; 2 stands before 10
  const noras = page.locator('td', { hasText: /^Nora \d/ })
  await expect(noras).toHaveText(['Nora 2', 'Nora 10'])
  await page.getByRole('button', { name: 'NAME ▲' }).press('Enter')
  await expect(noras).toHaveText(['Nora 10', 'Nora 2'])
  await expect(page.getByRole('button', { name: 'NAME ▼' })).toBeFocused()

  // details, function, manager and a username that is taken: what was saved and what was not is said
  await press('Nora 2', 'EDIT')
  await drawer.getByLabel(/^FULL NAME/).fill('Nora Two')
  await drawer.getByLabel('PHONE').fill('+20 100')
  await drawer.getByRole('button', { name: 'Foreign Inbound' }).click()
  await drawer.getByLabel('MANAGER').selectOption({ label: 'delta_manager' })
  await drawer.getByLabel('USERNAME').fill('taken')
  await pressed('SAVE')
  await says(/Details saved, but: That username is already in use/)
  await drawer.getByLabel('USERNAME').fill('nora.two@delta.example')
  await pressed('SAVE')
  await says(/✓ Saved/)
  await expect(drawer).toHaveCount(0)
  expect(sent.map(s => [s.method, s.username])).toEqual([
    ['PATCH', 'taken'],
    ['PATCH', 'nora.two@delta.example'],
  ])
  await expect(row('Nora TWO').getByText('Foreign Inbound').first()).toBeVisible()
  expect(
    screenSql(`select u.full_name || ' ' || u.phone || ' ' || m.username from public.users u join public.users m on m.id = u.manager_id
      where u.id = md5('Nora 2')::uuid`),
  ).toBe('Nora TWO +20 100 delta_manager')

  // a new person starts with an empty form
  await page.getByRole('button', { name: '+ ADD PERSON' }).click()
  await expect(drawer.getByLabel(/^FULL NAME/)).toHaveValue('')
  await expect(drawer.getByText(/ALREADY HAS A LOGISTICS MANAGER/)).toBeVisible()
  await drawer.getByLabel(/^ROLE/).selectOption({ label: 'EXTERNAL USER' })
  await drawer.getByLabel(/^FULL NAME/).fill('Omar New')
  await drawer.getByRole('button', { name: 'Free Zone' }).click()
  await drawer.getByLabel(/^USERNAME/).fill('omar.new@delta.example')
  await expect(drawer.getByRole('button', { name: 'CREATE', exact: true })).toBeDisabled()
  await drawer.getByLabel(/^TEMPORARY PASSWORD/).fill('invented-1234')
  await pressed('CREATE')
  await says(/Login created — omar\.new@delta\.example must set a new password/)
  expect(sent.at(-1)).toMatchObject({
    ...{ method: 'POST', organization_id: org, full_name: 'Omar New', portal_role: 'stakeholder_user' },
    ...{ id_type: 'NID', id_country: 'EG', manager_id: null, department_ids: [], username: 'omar.new@delta.example' },
  })
  expect(sent.at(-1)?.function_ids).toHaveLength(1)

  // invited people: a login, or taken away
  await press('Ivy Invited', 'CREATE LOGIN')
  await drawer.getByLabel(/^USERNAME/).fill('ivy@delta.example')
  await drawer.getByLabel(/^TEMPORARY PASSWORD/).fill('invented-1234')
  await pressed('CREATE LOGIN')
  await says(/Login created — ivy@delta/)
  expect(sent.at(-1)).toMatchObject({ method: 'POST', username: 'ivy@delta.example', invite_id: expect.any(String) })
  await press('Ian Invited', 'REMOVE')
  await says(/Ian Invited removed/)
  await expect(row('Ian Invited')).toHaveCount(0)

  await press('Nora 10', 'DEACTIVATE')
  await expect(row('Nora 10').getByText('INACTIVE')).toBeVisible()
  await press('Nora 10', 'REACTIVATE')
  await expect(row('Nora 10').getByText('ACTIVE', { exact: true })).toBeVisible()
  await press('Nora 10', 'REMOVE')
  await pressed('REMOVE')
  await says(/Nora 10 removed — they can no longer sign in/)
  await expect(row('Nora 10')).toHaveCount(0)
  await page.getByRole('button', { name: 'SHOW REMOVED (1)' }).click()
  await press('Nora 10', 'RESTORE')
  await expect(row('Nora 10').getByText('ACTIVE', { exact: true })).toBeVisible()
})

test('users and logins: a link to a person, filters, a new role and a new password', async ({ page }) => {
  // an organization of its own, so that the other tests keep their people
  screenSql(`create temp table org as select core.org_create('Login Tests', '300000001', 'EG') id;
    insert into core.org_role (org_uid, role) select org_uid, 'PCL' from core.organizations where organization_id = (select id from org);
    set session_replication_role = replica;
    insert into auth.users (id, email, aud, role) select md5(k)::uuid, k || '@example.com', 'authenticated', 'authenticated'
      from unnest(array['Lina Leader', 'Uma User']) k on conflict do nothing;
    insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
      select md5(k)::uuid, org.id, r::public.tenant_role, k, k || '@example.com', replace(k, ' ', '.'), pr::public.portal_role
      from org, (values ('Lina Leader', 'ADMIN', 'logistics_manager'), ('Uma User', 'OPERATOR', 'stakeholder_user')) v (k, r, pr)`)
  const sent: Record<string, unknown>[] = []
  await page.route('**/api/admin/logins/reset', async r => {
    sent.push(r.request().postDataJSON() as Record<string, unknown>)
    await r.fulfill({ json: { ok: true } })
  })
  await signIn(page, 'platform')
  const uma = screenSql(`select md5('Uma User')::uuid`)
  await page.goto(addr(`/admin/access?user=${uma}`))
  const row = (name: string) => page.locator('tr', { has: page.locator('td', { hasText: new RegExp(`^${name}`) }) })
  const press = (name: string, button: string) => row(name).getByRole('button', { name: button, exact: true }).click()
  const count = page.getByText(/^\d+ (PERSON|PEOPLE) IN \d+ ORGANIZATIONS?$/)
  // the link opens the organization and shows the person
  await expect(row('Uma User')).toBeInViewport()
  await expect(count).toHaveText('2 PEOPLE IN 1 ORGANIZATION')

  await page.getByLabel('Filter people').fill('lina')
  await expect(count).toHaveText('1 PERSON IN 1 ORGANIZATION')
  await expect(row('Uma User')).toHaveCount(0)
  await page.getByLabel('Status').selectOption({ label: 'REMOVED' })
  await expect(page.getByText('NOBODY MATCHES THESE FILTERS')).toBeVisible()
  await page.getByRole('button', { name: 'CLEAR FILTERS' }).click()
  await page.getByLabel('Role').selectOption({ label: 'PORTAL ADMIN' })
  await page.getByRole('main').getByRole('button', { name: 'PLATFORM', exact: true }).click()
  // another test may have a portal admin of its own at the same time
  await expect(row('Lina Leader')).toHaveCount(0)
  await page.getByLabel('Filter people').fill('platform@example.com')
  await expect(count).toHaveText('1 PERSON IN 1 ORGANIZATION')
  await page.getByRole('button', { name: 'EXPAND ALL' }).click()
  await expect(row('platform').getByText('YOU')).toBeVisible()
  await expect(row('platform').getByRole('button')).toHaveCount(0)
  await page.getByRole('button', { name: 'CLEAR FILTERS' }).click()

  await page.getByLabel('Filter people').fill('example.com')
  await page.getByRole('button', { name: 'EXPAND ALL' }).click()
  await press('Lina Leader', 'RESET PASSWORD')
  const drawer = page.getByRole('dialog')
  await drawer.getByLabel(/^TEMPORARY PASSWORD/).fill('invented-1234')
  await drawer.getByLabel(/^TYPE IT AGAIN/).fill('invented-1234')
  await drawer.getByRole('button', { name: 'RESET PASSWORD' }).click()
  await expect(page.getByText(/Password reset\. Give Lina Leader/)).toBeVisible()
  await expect(row('Lina Leader').getByText('TEMPORARY PASSWORD')).toBeVisible()
  expect(sent).toEqual([{ user_id: screenSql(`select md5('Lina Leader')::uuid`), password: 'invented-1234' }])

  await press('Uma User', 'MAKE LM')
  await press('Uma User', 'CANCEL')
  await press('Uma User', 'MAKE LM')
  await press('Uma User', 'CONFIRM')
  await expect(page.getByText('Logistics Manager set')).toBeVisible()
  await expect(row('Uma User').getByText('LOGISTICS MANAGER')).toBeVisible()
  await expect(row('Lina Leader').getByText('INTERNAL USER')).toBeVisible()
  await expect(page.getByLabel('Filter people')).toHaveValue('example.com') // the filters stay
})

test('the organisation page says so when it cannot be read, and asks again', async ({ page }) => {
  let refuse = 'assignment_counts'
  await page.route(/\/rpc\/(assignment_counts|fn_org_tree)/, r =>
    refuse && r.request().url().includes(refuse)
      ? r.fulfill({ status: 500, json: { message: 'The steps are not known now' } })
      : r.continue(),
  )
  await signIn(page, 'manager')
  await page.goto(addr('/organisation'))
  const main = page.getByRole('main')
  // the steps of a department are not known: the department is not offered as free to delete
  for (const name of ['assignment_counts', 'fn_org_tree']) {
    refuse = name
    await page.reload()
    await expect(main.getByText('The steps are not known now').last()).toBeVisible()
    await expect(main.getByText(/NO DEPARTMENTS YET/)).toHaveCount(0)
    await expect(main.getByText('WAREHOUSE', { exact: true })).toHaveCount(0)
  }
  refuse = ''
  await main.getByRole('button', { name: 'TRY AGAIN' }).last().click()
  await expect(main.getByText('The steps are not known now')).toHaveCount(0)
  await expect(main.getByText(/^Warehouse$/i).first()).toBeVisible()
})

test('the organisation page shows the organization that was chosen last', async ({ page }) => {
  await signIn(page, 'platform')
  await page.goto(addr('/organisation'))
  const people = page.getByText(/^\d+ DEPARTMENTS? ·/).first()
  await expect(people).toBeVisible()
  const nile = screenSql(`select tenant_id from public.users where username = 'manager'`)
  // the people who can be given a function
  const shown = (person: string) => page.locator('option').getByText(person, { exact: true })
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  await page.route(`**/rest/v1/users?*tenant_id=eq.${nile}*`, async r => {
    await held
    await r.continue()
  })
  const choose = page.locator('select', { hasText: 'Nile Foods' }).last()
  await choose.selectOption({ label: 'Nile Foods' })
  await choose.selectOption({ label: 'Other Trading' })
  await expect(async () => {
    await page.getByRole('button', { name: 'EXPAND ALL' }).first().click() // opens what is loaded by then
    await expect(shown('other_manager')).not.toHaveCount(0, { timeout: 500 })
  }).toPass()
  const late = page.waitForResponse(r => r.url().includes(`users?`) && r.url().includes(nile))
  release()
  await late
  await page.waitForTimeout(400) // time for the screen to change, if it wrongly did
  await expect(shown('other_manager')).not.toHaveCount(0)
  await expect(shown('purchaser')).toHaveCount(0)
})

test.describe('the bill of material', () => {
  test.beforeAll(() => {
    screenSql(`with co as (select core.tenant_org(u.tenant_id) uid from public.users u join auth.users a on a.id = u.id
        where a.email = 'other_manager@example.com'),
      ty as (insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
        select co.uid, v.code, v.name, v.name, v.kind from co, (values ('FG', 'Finished', 'FINISHED'), ('RM', 'Raw', 'RAW')) v (code, name, kind)
        on conflict do nothing returning 1)
      select count(*) from ty`)
    screenSql(`insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, is_manufacturable, status)
      select core.tenant_org(u.tenant_id), v.code, v.name, v.type, 'KG', v.type = 'FG', 'DRAFT'
        from public.users u join auth.users a on a.id = u.id,
          (values ('CAKE1', 'Date cake', 'FG'), ('DATES1', 'Dates', 'RM'), ('FLOUR1', 'Flour', 'RM')) v (code, name, type)
       where a.email = 'other_manager@example.com' on conflict do nothing`)
    // a substitute must be in use to be chosen
    for (const status of ['PENDING_APPROVAL', 'ACTIVE'])
      screenSql(
        `update goods_services.goods_services set status = '${status}' where item_code = 'FLOUR1' and status <> 'ACTIVE'`,
      )
  })

  test('it is written, checked, approved, calculated, versioned and retired', async ({ page }) => {
    test.setTimeout(90_000)
    await signIn(page, 'other_manager')
    await page.goto(addr('/admin/goods&services/recipes'))
    await page.getByRole('button', { name: '+ CAKE1' }).click()
    const drawer = page.getByRole('dialog')
    const field = (label: RegExp) => drawer.getByLabel(label)
    const button = (name: string) => drawer.getByRole('button', { name, exact: true })
    const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
    const row = (n: number) => drawer.locator('tbody tr').nth(n)
    const pick = async (n: number, words: string, code: string) => {
      await row(n).getByPlaceholder('Code or words…').fill(words)
      await drawer.getByText(code, { exact: true }).click()
    }
    const qty = (n: number) => row(n).locator('input[inputmode="decimal"]').first()

    // every rule of the form, one after the other
    await expect(drawer.getByPlaceholder('Code or words…').first()).toHaveValue('CAKE1')
    await button('SAVE DRAFT').click()
    await says(/Add at least one line/)
    await pick(0, 'date', 'DATES1')
    await expect(row(0).getByText('Dates', { exact: true })).toBeVisible()
    await button('SAVE DRAFT').click()
    await says(/DATES1: qty must be above 0/)
    await qty(0).fill('9')
    await row(0).getByRole('button', { name: '+ LOSS' }).click()
    const loss = row(0).locator('input[inputmode="decimal"]').nth(1)
    await loss.fill('100')
    await button('SAVE DRAFT').click()
    await says(/DATES1: the losses must add up to less than 100 %/)
    await loss.fill('10')
    await expect(row(0).getByText('10 %', { exact: true })).toBeVisible()

    // a second line in a substitute group, a third one that is taken away again
    await button('+ ADD LINE').click()
    await pick(1, 'FLOUR', 'FLOUR1')
    await qty(1).fill('2')
    await row(1).locator('input').nth(2).fill('grp')
    await expect(row(1).locator('input').nth(2)).toHaveValue('GRP')
    await row(1).locator('input').nth(3).fill('1')
    await button('+ ADD LINE').click()
    await row(2).getByTitle('Remove line').click()
    await expect(drawer.locator('tbody tr')).toHaveCount(2)
    await field(/^makes/i).fill('10')
    await field(/^note/i).fill('Screen test')
    await button('SAVE DRAFT').click()
    await says(/Bill of material saved as draft/)
    await expect(drawer.getByText('CAKE1 · v1')).toBeVisible()
    await expect(field(/^note/i)).toHaveValue('Screen test')
    await expect(qty(1)).toHaveValue('2')

    await button('APPROVE').click()
    await says(/Bill of material approved/)
    await expect(drawer.getByText(/AN APPROVED BILL OF MATERIAL IS NEVER CHANGED/)).toBeVisible()
    await expect(qty(0)).toBeDisabled()

    // for 20: 9 of 10 with 10 % loss = 20 of dates, 4 of flour
    await field(/^qty to make/i).fill('20')
    await button('SHOW ALL LEVELS').click()
    const buy = drawer.locator('table').last()
    await expect(buy.getByRole('row', { name: /DATES1/ })).toContainText('20 KG')
    await expect(buy.getByRole('row', { name: /FLOUR1/ })).toContainText('4 KG')

    await button('NEW VERSION').click()
    await expect(drawer.getByText('CAKE1 · v2')).toBeVisible()
    await button('DELETE DRAFT').click()
    await says(/Draft deleted/)
    await expect(drawer).toHaveCount(0)
    await page.getByRole('button', { name: 'EXPAND' }).click() // the list starts folded
    await expect(page.getByRole('cell', { name: 'CAKE1', exact: true })).toHaveCount(1) // the deleted draft has left the list
    await page.getByRole('cell', { name: 'CAKE1', exact: true }).click()
    await button('RETIRE').click()
    await says(/Bill of material retired/)
    await expect(drawer.getByText('RETIRED', { exact: true })).toBeVisible()
  })
})

test.describe('the shared inbox', () => {
  test.describe.configure({ mode: 'default' }) // one after another: both work with the same e-mails

  test.beforeAll(() => {
    screenSql(`set session_replication_role = replica;
      create temp table who as select u.id, u.tenant_id org from public.users u join auth.users a on a.id = u.id
        where a.email = 'other_manager@example.com';
      insert into public.functions (id, organization_id, name, module_code)
      select md5('mail-function')::uuid, org, 'Rates desk', 'FOU' from who on conflict do nothing;
      update public.users set function_ids = array[md5('mail-function')::uuid] where id = (select id from who);
      insert into public.organization_mailboxes (id, organization_id, function_id, email_address, provider)
      select md5('mail-box')::uuid, org, md5('mail-function')::uuid, 'rates@example.com', 'imap' from who on conflict do nothing;
      insert into public.email_folders (id, organization_id, mailbox_id, function_id, name)
      select md5('mail-folder')::uuid, org, md5('mail-box')::uuid, md5('mail-function')::uuid, 'Offers' from who on conflict do nothing;
      insert into public.email_threads (id, organization_id, mailbox_id, function_id, provider_thread_id, subject, from_address,
        snippet, last_message_at, message_count, is_read, folder_id, initiated_by_agent)
      select md5('mail-' || k)::uuid, org, md5('mail-box')::uuid, md5('mail-function')::uuid, k, subject, sender, 'Text of ' || k,
        now() - no * interval '1 hour', 1, read, case when k = 'filed' then md5('mail-folder')::uuid end, k = 'ai'
      from who, (values (1, 'first', 'Rates to Hamburg', 'anna@first.example', false), (2, 'second', 'Booking 77', 'ben@second.example', true),
        (3, 'ai', 'Release of cargo', 'line@ship.example', true), (4, 'filed', 'Old offer', 'old@offer.example', true)) v (no, k, subject, sender, read)
      on conflict do nothing;
      insert into public.email_messages (thread_id, organization_id, provider_message_id, from_address, to_addresses, subject, body_text, sent_at)
      select t.id, t.organization_id, 'm-' || t.provider_thread_id, t.from_address, array['rates@example.com'], t.subject, t.snippet, t.last_message_at
      from public.email_threads t where t.mailbox_id = md5('mail-box')::uuid on conflict do nothing;
      insert into public.agent_email_threads (id, organization_id, thread_id, function_id, agent_id, intent, status, escalation_reason)
      select md5('mail-agent')::uuid, org, md5('mail-ai')::uuid, md5('mail-function')::uuid, 'a', 'ask_release', 'escalated', 'The answer was not clear'
      from who on conflict do nothing;
      insert into public.shipments
      select (jsonb_populate_record(null::public.shipments, to_jsonb(s) || jsonb_build_object('id', md5('mail-shipment')::uuid,
        'reference', 'MAIL-1', 'tenant_id', w.org))).* from who w, lateral (select * from public.shipments order by id limit 1) s
      on conflict do nothing`)
  })

  const open = async (page: Page) => {
    await signIn(page, 'other_manager')
    await page.goto(addr('/inbox/shared'))
    const mail = (subject: string) => page.getByRole('button', { name: new RegExp(subject) })
    await expect(mail('Rates to Hamburg')).toBeVisible()
    return mail
  }

  test('e-mails are found, read, filed, linked to a shipment, taken over and archived', async ({ page }) => {
    // the folders are changed on the mail server too; here only the database is
    await page.route('**/api/email/folders', async r => {
      const b = r.request().postDataJSON() as {
        action: string
        id?: string
        name?: string
        thread_id?: string
        folder_id?: string
      }
      const run = {
        create: `insert into public.email_folders (id, organization_id, mailbox_id, function_id, name) select md5('mail-new')::uuid, organization_id,
          mailbox_id, function_id, '${b.name}' from public.email_folders where id = md5('mail-folder')::uuid`,
        rename: `update public.email_folders set name = '${b.name}' where id = '${b.id}'`,
        move: `update public.email_threads set folder_id = ${b.folder_id ? `'${b.folder_id}'` : 'null'} where id = '${b.thread_id}'`,
        delete: `delete from public.email_folders where id = '${b.id}'`,
      }[b.action]
      const id = screenSql(`${run ?? 'wrong'}; select md5('mail-new')::uuid`)
      await r.fulfill({ json: { ok: true, id } })
    })
    const mail = await open(page)
    await expect(mail('Old offer')).toHaveCount(0) // it is in a folder
    await page.getByRole('button', { name: 'Offers' }).click()
    await expect(mail('Old offer')).toBeVisible()
    await page.getByRole('button', { name: 'Sent', exact: true }).click()
    await expect(page.getByText(/Nothing sent yet/)).toBeVisible()
    await page.getByRole('button', { name: /^Inbox/ }).click()

    const search = page.getByPlaceholder(/Search/).last()
    await search.fill('BOOKING')
    await expect(mail('Rates to Hamburg')).toHaveCount(0)
    await expect(mail('Booking 77')).toBeVisible()
    await search.fill('')

    // reading, a shipment, and a folder
    await mail('Rates to Hamburg').click()
    await expect(page.getByRole('heading', { name: 'Rates to Hamburg' })).toBeVisible()
    await expect(page.getByText('To: rates@example.com')).toBeVisible()
    await expect
      .poll(() => screenSql(`select is_read from public.email_threads where id = md5('mail-first')::uuid`))
      .toBe('t')
    await page.getByRole('button', { name: 'Link to shipment' }).click()
    const find = page.getByPlaceholder('Find a shipment by reference or counterparty')
    // an earlier word is answered last: the shipments of the newest word stay
    await page.route('**/rest/v1/*shipment*ilike.*slow*', async r => {
      await new Promise(go => setTimeout(go, 1200))
      await r.fulfill({ json: [{ id: '1', reference: 'OLD-ANSWER', module_code: 'FIN', counterparty_name: '' }] })
    })
    const asked = page.waitForRequest(r => r.url().includes('slow'))
    const late = page.waitForResponse(r => r.url().includes('slow'))
    await find.fill('slow')
    await asked
    await find.fill('mail-1')
    await late
    await page.waitForTimeout(200)
    await expect(page.getByRole('button', { name: /OLD-ANSWER/ })).toHaveCount(0)
    await page.getByRole('button', { name: /MAIL-1/ }).click()
    await expect(page.getByRole('link', { name: 'MAIL-1' })).toBeVisible()
    await page.getByTitle('Unlink from the whole conversation').click()
    await expect(page.getByRole('link', { name: 'MAIL-1' })).toHaveCount(0)

    await page.getByRole('button', { name: '+ New' }).click()
    await page.getByPlaceholder('Folder name').fill('Hamburg')
    await page.getByPlaceholder('Folder name').press('Enter')
    await expect(page.getByText('This folder is empty. Drag emails here from the Inbox.')).toBeVisible()
    // the list was asked for before the e-mail is moved and answers after it: the e-mail does not come back
    let before = true
    let answered = () => {}
    const old = new Promise<void>(done => (answered = done))
    await page.route('**/rest/v1/email_threads?*id=in.*', async r => {
      if (!before) return r.continue()
      before = false
      const list = await r.fetch()
      await expect(page.getByText('Moved to Hamburg')).toBeVisible()
      await r.fulfill({ response: list })
      answered()
    })
    await page.getByRole('button', { name: /^Inbox/ }).click()
    await mail('Rates to Hamburg').click()
    await page.getByLabel('Move to folder').selectOption({ label: 'Move to Hamburg' })
    await expect(page.getByText('Moved to Hamburg')).toBeVisible()
    await old
    await page.waitForTimeout(300)
    await expect(mail('Rates to Hamburg')).toHaveCount(0)
    await page.getByRole('button', { name: /Hamburg/ }).dblclick()
    await page.locator('nav[aria-label=Folders] input').fill('Hamburg 2027')
    await page.locator('nav[aria-label=Folders] input').press('Enter')
    await page.getByRole('button', { name: /Hamburg 2027/ }).hover()
    await page.getByTitle('Delete folder').first().click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText(/Folder deleted/)).toBeVisible()

    // the AI hands an e-mail over, and an e-mail is archived
    await mail('Release of cargo').click()
    await expect(page.getByText('Why it came to you: The answer was not clear')).toBeVisible()
    await page.getByRole('button', { name: 'Take over' }).click()
    await expect(page.getByText(/A person took this over/)).toBeVisible()
    await page.getByRole('button', { name: 'Archive' }).click()
    await expect(mail('Release of cargo')).toHaveCount(0)
    expect(
      screenSql(`select t.is_archived || ' ' || a.status from public.email_threads t join public.agent_email_threads a
        on a.thread_id = t.id where t.id = md5('mail-ai')::uuid`),
    ).toBe('true taken_over')
  })

  test('writing an e-mail: the tools work with the keyboard, files count together and stay until it is sent', async ({
    page,
  }) => {
    const mail = await open(page)
    let silent = true
    await page.route('**/rest/v1/email_messages?*', r =>
      silent ? r.fulfill({ status: 500, json: { message: 'no answer' } }) : r.continue(),
    )
    const removed: string[] = []
    await page.route('**/storage/v1/object/email-attachments**', r => {
      if (r.request().method() === 'DELETE') removed.push(r.request().postData() || '')
      return r.fulfill({ json: { Key: 'x', Id: 'x', path: 'x' } })
    })
    let sent: { to: string[]; subject: string; html: string; attachments: { name: string }[] } | null = null
    let go = false
    await page.route('**/api/email/send', async r => {
      sent = r.request().postDataJSON()
      while (!go) await new Promise(next => setTimeout(next, 50))
      await r.fulfill({ json: { ok: false, error: 'The mail server said no' } })
    })

    await mail('Booking 77').click()
    const again = page.getByRole('button', { name: 'Try again' })
    await expect.soft(again).toBeVisible()
    await expect.soft(page.getByText('Loading…')).toHaveCount(0)
    silent = false
    if (await again.isVisible()) await again.click()
    else await mail('Booking 77').click()
    await expect(page.getByText('<ben@second.example>')).toBeVisible()

    await page.getByRole('button', { name: 'Reply', exact: true }).click()
    const form = page.getByRole('dialog')
    await expect(form.getByPlaceholder('name@company.com, …').first()).toHaveValue('ben@second.example')
    await expect(form.locator('blockquote')).toContainText('Text of second')
    await form.getByTitle('B', { exact: true }).focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(100)
    await form.locator('.byk-compose-body').focus()
    await page.keyboard.type('Agreed')

    const big = (name: string) => ({ name, mimeType: 'application/pdf', buffer: Buffer.alloc(11 * 1024 * 1024) })
    await form.locator('input[type=file]').setInputFiles([big('one.pdf'), big('two.pdf')])
    await expect(form.getByText('one.pdf')).toBeVisible()
    await expect.soft(form.getByText('Attachments are over 20 MB in total')).toBeVisible()
    await expect.soft(form.getByText('two.pdf')).toHaveCount(0)
    await expect(form.getByRole('button', { name: 'ATTACH FILES' })).toBeEnabled()

    // closed by accident while it is on its way
    await form.getByRole('button', { name: 'SEND', exact: true }).click()
    await expect.poll(() => sent?.subject).toBe('Re: Booking 77')
    await page.mouse.click(20, 300) // beside the window
    await page.waitForTimeout(300)
    expect.soft(removed).toEqual([])
    go = true
    await expect.soft(form.getByText('The mail server said no')).toBeVisible()
    expect(sent!.to).toEqual(['ben@second.example'])
    expect.soft(sent!.html).toContain('<strong>Agreed</strong>')
    expect.soft(sent!.attachments.map(a => a.name)).toEqual(['one.pdf'])
    // a click beside the window asks first; without a yes nothing is thrown away
    let question = ''
    page.once('dialog', d => {
      question = d.message()
      void d.dismiss()
    })
    await page.mouse.click(20, 300)
    await expect.poll(() => question).toBe('Close this window? Changes that were not saved are lost.')
    await expect(form.locator('.byk-compose-body')).toContainText('Agreed')
    expect(removed).toEqual([])
    await form.getByRole('button', { name: 'DISCARD' }).click()
    await expect(form).toHaveCount(0)
    expect(removed.join()).toContain('one.pdf')
  })

  test('folders: a taken or reserved name stays to be corrected, a dragged e-mail comes back from a deleted one', async ({
    page,
  }) => {
    // the server route itself answers; the mailboxes have no saved sign-in, so the mail server is not told
    screenSql(`set session_replication_role = replica;
      insert into public.functions (id, organization_id, name, module_code)
        select md5('mail-function-2')::uuid, organization_id, 'Shipping desk', 'FOU' from public.functions
         where id = md5('mail-function')::uuid on conflict do nothing;
      insert into public.organization_mailboxes (id, organization_id, function_id, email_address, provider)
        select md5('mail-box-2')::uuid, organization_id, md5('mail-function-2')::uuid, 'claims@example.com', provider
          from public.organization_mailboxes where id = md5('mail-box')::uuid on conflict do nothing;
      update public.users set function_ids = array[md5('mail-function')::uuid, md5('mail-function-2')::uuid] where username = 'other_manager'`)
    const folderOf = (k: string) =>
      screenSql(`select coalesce(f.name, '-') from public.email_threads t left join public.email_folders f on f.id = t.folder_id
        where t.id = md5('mail-${k}')::uuid`)
    await signIn(page, 'other_manager')
    await page.route('**/rpc/fn_email_my_mailboxes*', r =>
      r.fulfill({ status: 500, json: { message: 'Mailboxes not known now' } }),
    )
    await page.goto(addr('/inbox/shared'))
    // the page brings the mailboxes: a refusal to the browser afterwards takes nothing away (without them: tests/unit/inboxPage.test.ts)
    const mail = (subject: string) => page.getByRole('button', { name: new RegExp(subject) })
    await expect(mail('Rates to Hamburg')).toBeVisible()
    await expect(page.getByText('Mailboxes not known now')).toHaveCount(0)
    await expect(page.getByText(/No shared mailbox is available|No mailbox connected/)).toHaveCount(0)
    await page.unroute('**/rpc/fn_email_my_mailboxes*')
    const nav = page.getByRole('navigation', { name: 'Folders' })
    const name = nav.getByPlaceholder('Folder name')
    await nav.getByRole('button', { name: '+ New' }).click()
    await name.press('Escape')
    await expect(name).toHaveCount(0)
    await nav.getByRole('button', { name: '+ New' }).click()
    await nav.getByRole('combobox').selectOption({ label: 'In Rates desk' })
    await name.fill('Sent')
    await nav.getByRole('button', { name: 'Create' }).click()
    await expect(page.getByText('"Sent" is a reserved name')).toBeVisible()
    await expect(name).toHaveValue('Sent')
    await name.fill('Offers')
    await name.press('Enter')
    await expect(page.getByText('There is already a folder called "Offers"')).toBeVisible()
    await name.fill('Quotes')
    await name.press('Enter')
    await expect(page.getByText(/Folder created in MyLogistics, but not on the mail server/)).toBeVisible()
    const quotes = nav.getByRole('button', { name: /Quotes/ })
    await expect(quotes).toBeVisible()

    // a refused new name stays in the field
    await quotes.dblclick()
    const rename = nav.getByRole('textbox')
    await rename.fill('Offers')
    await rename.press('Enter')
    await expect(page.getByText('There is already a folder called "Offers"')).toBeVisible()
    await expect(rename).toHaveValue('Offers')
    await rename.fill('Prices')
    await rename.press('Enter')
    await expect(page.getByText(/Renamed in MyLogistics, but not on the mail server/)).toBeVisible()
    const prices = nav.getByRole('button', { name: /Prices/ })

    await nav.getByRole('button', { name: /^Inbox/ }).click()
    await mail('Booking 77').dragTo(prices)
    await expect(page.getByText(/Moved in MyLogistics, but not on the mail server/)).toBeVisible()
    await expect(mail('Booking 77')).toHaveCount(0)
    expect(folderOf('second')).toBe('Prices')

    // a deleted folder gives its e-mails back
    await prices.hover()
    await nav.locator('.byk-folder', { hasText: 'Prices' }).getByTitle('Delete folder').click()
    await nav.getByRole('button', { name: 'Keep' }).click()
    await nav.locator('.byk-folder', { hasText: 'Prices' }).getByTitle('Delete folder').click()
    await nav.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(prices).toHaveCount(0)
    await nav.getByRole('button', { name: /^Inbox/ }).click()
    await expect(mail('Booking 77')).toBeVisible()
    expect(folderOf('second')).toBe('-')
  })

  test('a slow answer for an e-mail or folder that was left does not replace what is open', async ({ page }) => {
    screenSql(`update public.email_threads set folder_id = null where id = md5('mail-first')::uuid`)
    const mail = await open(page)
    const first = screenSql(`select md5('mail-first')::uuid`)
    let release = () => {}
    const held = new Promise<void>(r => (release = r))
    await page.route(`**/rest/v1/email_messages?*thread_id=eq.${first}*`, async r => {
      await held
      await r.continue()
    })
    await mail('Rates to Hamburg').click()
    await mail('Booking 77').click()
    await expect(page.getByText('<ben@second.example>')).toBeVisible()
    const late = page.waitForResponse(r => r.url().includes(first) && r.url().includes('email_messages'))
    release()
    await late
    await page.waitForTimeout(300) // time for the screen to change, if it wrongly did
    // an answer goes to the people in the messages that are shown
    await expect(page.getByText('<ben@second.example>')).toBeVisible()
    await expect(page.getByText('<anna@first.example>')).toHaveCount(0)

    let letFolder = () => {}
    const slow = new Promise<void>(r => (letFolder = r))
    await page.route('**/rest/v1/email_threads?*folder_id=eq.*', async r => {
      await slow
      await r.continue()
    })
    await page.getByRole('button', { name: 'Offers' }).click()
    await page.getByRole('button', { name: /^Inbox/ }).click()
    await expect(mail('Booking 77')).toBeVisible()
    const lateFolder = page.waitForResponse(r => r.url().includes('folder_id=eq.'))
    letFolder()
    await lateFolder
    await page.waitForTimeout(300)
    await expect(mail('Booking 77')).toBeVisible()
    await expect(mail('Old offer')).toHaveCount(0)
  })
})

test.describe('the documentation library', () => {
  test.beforeAll(() => {
    addPerson('librarian', 'super_admin', 'platform')
    screenSql(`insert into public.app_docs (code, group_no, group_title, sort_order, title, kind, style) values
        ('scr_guide', 1, 'Screen guides', 1, 'Reading guide', 'text', null),
        ('scr_more', 1, 'Screen guides', 2, 'Second guide', 'text', null),
        ('scr_deck', 2, 'Screen decks', 1, 'Short deck', 'slides', 'p{color:red}'),
        ('scr_page', 3, 'Screen pages', 1, 'One page', 'page', null),
        ('scr_live', 4, 'Screen tables', 1, 'Live tables', 'live', null)
      on conflict (code) do nothing;
      insert into public.app_doc_sections (doc_id, sort_order, level, heading, body)
      select d.id, v.no, v.level, v.heading, v.body from (values
        ('scr_guide', 1, 1, 'Introduction', '<p>Start here. <a href="/documentation?doc=scr_more">Go on</a></p><img src="x" onerror="window.hurt=1">'),
        ('scr_guide', 2, 2, 'First chapter', '<p>Chapter text</p>'),
        ('scr_more', 1, 2, 'Only chapter', '<p>Second text <a href="https://example.com/">Outside</a></p>'),
        ('scr_deck', 1, 2, 'Slide one', '<p>Deck text</p>'),
        ('scr_deck', 2, 2, 'Slide two', '<p>More deck text</p>'),
        ('scr_page', 1, 2, 'Page', '<p>Page text</p>'),
        ('scr_live', 1, 2, 'Tables', '')) v (code, no, level, heading, body)
      join public.app_docs d on d.code = v.code
      on conflict (doc_id, sort_order) do nothing`)
  })

  const open = async (page: Page, who: string, doc = 'scr_guide') => {
    await signIn(page, who)
    const body = page.locator('.byk-docs-body')
    // on a slow machine the start page may still be opening after the sign-in, and stops or replaces this one
    await expect(async () => {
      await page.goto(addr(`/documentation?doc=${doc}`))
      await expect(body).not.toBeEmpty()
    }).toPass({ timeout: 40_000 })
    return { nav: page.locator('.byk-docs-nav'), body }
  }

  test('documents are found, read and followed', async ({ page }) => {
    const { nav, body } = await open(page, 'librarian')
    await expect(body.getByText('Chapter text')).toBeVisible()
    await expect(body.getByText('First chapter')).toBeVisible()
    expect(await page.evaluate(() => 'hurt' in window)).toBe(false)

    await body.getByRole('link', { name: 'Go on' }).click()
    await expect(body.getByText('Second text')).toBeVisible()
    expect(new URL(page.url()).searchParams.get('doc')).toBe('scr_more')
    await body.getByRole('button', { name: 'Reading guide' }).click()
    await expect(body.getByText('Chapter text')).toBeVisible()

    await nav.getByRole('textbox').fill('one pa')
    await expect(nav.getByRole('button', { name: /SCREEN GUIDES/ })).toHaveCount(0)
    await nav.getByRole('button', { name: /SCREEN PAGES/ }).focus()
    await page.keyboard.press('Enter')
    await expect(body.locator('iframe[title="One page"]').contentFrame().getByText('Page text')).toBeVisible()
    await nav.getByRole('textbox').fill('')
    await nav.getByRole('button', { name: /SCREEN TABLES/ }).click()
    await expect(body.getByRole('textbox', { name: 'Search tables and columns' })).toBeVisible()
  })

  test('a document is shown as a presentation and printed', async ({ page }) => {
    await page.addInitScript(() => {
      window.print = () => document.body.setAttribute('data-printed', 'yes')
    })
    const { nav, body } = await open(page, 'librarian')
    await expect(body.getByRole('button', { name: 'DOWNLOAD PDF' })).toHaveCount(0)
    await body.getByRole('button', { name: 'PRESENTATION' }).click()
    await expect(body.getByText('16:9 · 3 slides')).toBeVisible()
    await expect(body.locator('.byk-cover-t')).toHaveText('Reading guide')
    await expect(body.locator('.byk-slide')).toHaveCount(3)
    await expect(body.locator('.byk-slide-h').last()).toHaveText('First chapter')

    const slide = body.locator('.byk-frame').first()
    const small = (await slide.boundingBox())!.width
    await body.getByRole('checkbox', { name: 'Actual size (100%)' }).check()
    await expect.poll(async () => (await slide.boundingBox())!.width).toBe(1280)
    expect(small).toBeLessThan(1280)
    await body.getByRole('button', { name: 'DOWNLOAD PDF' }).click()
    await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes')
    await body.getByRole('button', { name: 'READ', exact: true }).click()
    await expect(body.locator('.byk-slide')).toHaveCount(0)

    await nav.getByRole('button', { name: /SCREEN DECKS/ }).click()
    await expect(body.getByText('16:9 · 2 slides')).toBeVisible()
    await expect(body.locator('.byk-pslide')).toHaveCount(2)
    await expect(body.getByText('2 / 2')).toBeVisible()
  })

  test('one section, then the whole document, is published to an audience', async ({ page, browser }) => {
    await page.route('**/rpc/fn_app_doc_watch_run_now', r => r.fulfill({ json: { queued: 2 } }))
    const { nav, body } = await open(page, 'librarian')
    const customers = body.getByRole('checkbox', { name: /^PORTAL CUSTOMERS/ })
    const shared = () =>
      screenSql(`select string_agg(s.to_customers::text, ',' order by s.sort_order) from public.app_doc_sections s
        join public.app_docs d on d.id = s.doc_id where d.code = 'scr_guide'`)
    await expect(customers).toHaveCount(3) // the document, then its two sections
    await customers.nth(2).click()
    await expect(page.getByText('Published.')).toBeVisible()
    expect(shared()).toBe('false,true')
    expect(await customers.first().evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true)

    // a Portal Customer sees that section and nothing else, and has no boxes to tick
    const customer = await (await browser.newContext()).newPage()
    const seen = await open(customer, 'manager')
    await expect(seen.body.getByText('Chapter text')).toBeVisible()
    await expect(seen.body.getByText('Start here.')).toHaveCount(0)
    await expect(seen.nav.getByRole('button')).toHaveCount(1)
    await expect(seen.body.getByRole('checkbox')).toHaveCount(0)

    await customers.first().click()
    await expect.poll(shared).toBe('true,true')
    await expect(customers.nth(1)).toBeChecked()
    await customers.first().click()
    await expect(page.getByText('Unpublished.')).toBeVisible()
    await expect.poll(shared).toBe('false,false')

    await nav.getByRole('button', { name: 'CHECK NOW' }).click()
    await expect(page.getByText(/^✓ Check started/)).toBeVisible()
  })
})

test('the speed that a person gets reaches the SPEED screen, without who it was', async ({ browser }) => {
  const person = await (await browser.newContext()).newPage()
  await signIn(person, 'purchaser')
  await person.goto(addr('/shipments'))
  await person.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  // switching to another app or tab sends the numbers
  const answer = person.waitForResponse('**/api/speed')
  await person.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  })
  const sent = (await answer).request().postData() ?? ''
  expect(sent).toContain('"/shipments"')
  expect(sent).not.toMatch(/purchaser|@|[0-9a-f]{8}-[0-9a-f]{4}/)
  expect((await answer).status()).toBe(204)

  const admin = await (await browser.newContext()).newPage()
  await signIn(admin, 'platform')
  await admin.goto(addr('/admin/speed'))
  await admin.getByText('PAGES, AS PEOPLE GET THEM').click() // the title opens the card
  await expect(admin.getByRole('cell', { name: '/shipments', exact: true }).first()).toBeVisible()
  await expect(admin.getByText('First answer of the server').first()).toBeVisible()
})

test('ENGINEERING HEALTH shows measured values to the Super Admin, and does not exist for others', async ({
  page,
  browser,
}) => {
  addPerson('engineer', 'super_admin', 'platform')
  screenSql(`insert into audit.engineering_health (day, key, value, n) values
      (current_date - 2, 'infra.db_mb', 10, 1), (current_date - 1, 'infra.db_mb', 12, 1) on conflict do nothing`)
  await signIn(page, 'engineer')
  await page.goto(addr('/admin'))
  await page.getByRole('link', { name: /ENGINEERING HEALTH/ }).click()
  await expect(page.getByRole('heading', { name: 'ENGINEERING HEALTH' })).toBeVisible()
  await expect(page.getByText(/^[\d.]+ \/ 100$/)).toBeVisible()

  await page.getByText('INFRASTRUCTURE UTILIZATION').click() // the title opens the section
  const size = page.locator('tr', { hasText: 'Size of the database' })
  await expect(size).toContainText(/\d+ MB≤ 500 MB12 MB \(\d{4}-\d\d-\d\d\)ON TARGET/)
  await expect(size.locator('polyline')).toHaveCount(1)
  const processor = page.locator('tr', { hasText: 'Processor and memory' })
  await expect(processor).toContainText('NOT MEASURED')
  await expect(processor).toContainText('No source is connected')
  await page.getByText('AUTOMATED TEST COVERAGE').click()
  await expect(page.locator('tr', { hasText: 'Lines reached by unit tests' })).toContainText('≥ 90%')

  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.flatMap(v => v.nodes.map(n => `${v.id}: ${n.html.slice(0, 160)}`))).toEqual([])

  const other = await (await browser.newContext()).newPage()
  await signIn(other, 'platform')
  await other.goto(addr('/admin'))
  await expect(other.getByRole('link', { name: /DATA QUALITY/ })).toBeVisible()
  await expect(other.getByRole('link', { name: /ENGINEERING HEALTH/ })).toHaveCount(0)
  const answer = await other.goto(addr('/admin/engineering-health'))
  expect(answer?.status()).toBe(404)
  await expect(other.getByText('ENGINEERING HEALTH')).toHaveCount(0)
})

test('My MAP as the start page: full screen after signing in, from CONTINUE, and on the first click', async ({
  page,
}) => {
  // a browser that knows its theme: otherwise the first screen after signing in loads twice, and that ends full screen
  await page.addInitScript(() => {
    localStorage.setItem('byk-theme', 'dark')
    localStorage.setItem('byk-appearance', JSON.stringify({ theme: 'void', ts: Date.now() }))
  })
  await page.route(/^https:/, r => r.abort()) // the globe itself is tested above; without it this test stays light
  await page.route('**/rpc/fn_nav_start_page', r => r.fulfill({ json: '/my-map/full' }))
  // somebody without two-step sign-in: nothing stands between the password and the map
  await page.route('**/auth/v1/token*', async r => {
    const answer = await r.fetch()
    const json = await answer.json()
    await r.fulfill({ response: answer, json: { ...json, user: { ...json.user, factors: [] } } })
  })
  const isFull = () => page.evaluate(() => !!document.fullscreenElement)
  const map = page.locator('.byk-mapwrap')
  await signIn(page, 'manager')
  expect(new URL(page.url()).pathname).toBe(addr('/my-map/full'))
  expect(await isFull()).toBe(true)
  // the map covers the whole window, the side menu too
  const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  expect(await map.boundingBox()).toEqual({ x: 0, y: 0, ...size })
  await page.getByRole('button', { name: 'Exit full screen' }).click()
  await expect.poll(isFull).toBe(false)
  await expect.poll(async () => (await map.boundingBox())?.x).toBeGreaterThan(0)

  await page.goto(addr('/login'))
  await page.getByRole('button', { name: 'CONTINUE', exact: true }).click()
  await page.waitForURL('**' + addr('/my-map/full'))
  await expect.poll(isFull).toBe(true)

  // after a reload (or Google, LinkedIn) the browser waits for a click
  await page.evaluate(() => document.exitFullscreen())
  await page.goto(addr('/my-map/full'))
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  expect(await isFull()).toBe(false)
  await map.click({ position: { x: 700, y: 500 } })
  await expect.poll(isFull).toBe(true)
})

test('My MAP is only for managers and portal admins, who alone filter by Portal Customer', async ({ page }) => {
  test.setTimeout(120_000)
  addPerson('map_inside', 'stakeholder_user', 'manager')
  addPerson('map_outside', 'stakeholder_admin', 'manager')
  await page.route(/^https:/, r => r.abort()) // the globe itself is tested above
  const link = page.getByRole('link', { name: 'MY MAP', exact: true })
  for (const who of ['map_inside', 'map_outside']) {
    await signIn(page, who)
    for (const path of ['/my-map', '/my-map/full']) {
      await page.goto(addr(path))
      await page.waitForURL(u => !u.pathname.startsWith('/my-map'))
    }
    await expect(page.getByRole('navigation').first(), who).toBeVisible()
    await expect(link, who).toHaveCount(0)
    await page.goto(addr('/settings'))
    await openCards(page, 'MY ACCOUNT SETTINGS')
    await expect(page.getByRole('button', { name: 'APPEARANCE SETTINGS', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'MY MAP SETTINGS', exact: true })).toHaveCount(0)
    await page.context().clearCookies()
  }
  const filter = page.getByLabel('Portal Customer')
  await signIn(page, 'manager')
  await page.goto(addr('/my-map'))
  await expect(page.locator('.byk-mapwrap')).toBeVisible()
  await expect(link.first()).toBeVisible()
  await expect(filter).toHaveCount(0)
  await page.context().clearCookies()
  await signIn(page, 'platform')
  await page.goto(addr('/my-map/full'))
  await expect(filter).toBeVisible()
  await expect(filter.locator('option').first()).toHaveText('All Portal Customers')
  const asked = page.waitForRequest(r => r.url().includes('fn_my_map') && /"p_company":"/.test(r.postData() || ''))
  await filter.selectOption({ index: 1 })
  await asked
  await page.screenshot({ path: process.env.MAP_SHOT || 'test-results/my-map-filter.png' })
})

test('the start address opens the usual page when no start page is chosen', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/start'))
  expect(new URL(page.url()).pathname).toContain(addr('/inbox'))
})

test('a description typed in Arabic is shown in the language of each viewer', async ({ browser }) => {
  const open = async (lang: string) => {
    const context = await browser.newContext()
    await context.addCookies([{ name: 'byk_lang', value: lang, domain: 'localhost', path: '/' }])
    const page = await context.newPage()
    await signIn(page, 'manager')
    await page.goto(addr('/admin/goods&services'))
    return page
  }
  const arabic = await open('ar')
  await arabic.getByRole('button', { name: '+ سلعة/خدمة جديدة' }).click()
  const form = arabic.getByRole('dialog')
  await form.locator('input').nth(0).fill('PEN-SCREEN')
  await form.locator('input').nth(1).fill('قلم رصاص')
  await form.locator('button').last().click()
  await expect(form).toHaveCount(0)
  expect(screenSql(`select lang || ' ' || state from public.record_texts where typed = 'قلم رصاص'`)).toBe('ar waiting')
  // what the translation service would answer
  screenSql(`update public.record_texts set state = 'ready', en = 'Pencil', ar = typed, tr = 'Kurşun kalem', fr = 'Crayon', es = 'Lápiz',
    zh = '铅笔', de = 'Bleistift', hi = 'पेंसिल', pt = 'Lápis', ja = '鉛筆', ru = 'Карандаш', ko = '연필' where typed = 'قلم رصاص';
    select public.fn_texts_collect()`)
  for (const [lang, name] of [
    ['en', 'Pencil'],
    ['fr', 'Crayon'],
    ['ar', 'قلم رصاص'],
  ]) {
    const page = await open(lang)
    await page.locator('main input').first().fill('PEN-SCREEN')
    await page.locator('main button').last().click() // the list starts closed
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
    await page.getByText('PEN-SCREEN', { exact: true }).first().click()
    await expect(page.getByRole('dialog').locator('input').first()).toHaveValue(name)
  }
})

test('organizations: the list, a new one, and an external organization that becomes a customer', async ({ page }) => {
  screenSql(`select core.org_create(n, t, 'EG') from (values ('Grow Alpha', '900000001'), ('Grow Beta', '900000002'), ('Grow Delta', '900000004')) v(n, t);
    insert into core.partner_code_link (organization_uid, internal_code, partner_uid, prt_type)
      select n.org_uid, right(g.legal_name_en, 5), g.org_uid, 'VND' from core.organizations g, core.organizations n
      where g.legal_name_en like 'Grow %' and n.legal_name_en = 'Nile Foods';
    update core.organizations set org_uid = 'EG' || core.org_tax(organization_id), status = 'UNVERIFIED' where legal_name_en like 'Grow %';
    insert into public.tenant_stakeholders (tenant_id, stakeholder_id, category, approval_status) select n.organization_id, g.organization_id, 'VENDOR', 'approved'
      from core.organizations g, core.organizations n where g.legal_name_en = 'Grow Delta' and n.legal_name_en = 'Nile Foods'`)
  addPerson('grow_admin', 'portal_admin', 'platform') // it acts as a Logistics Manager
  await signIn(page, 'grow_admin')
  await page.goto(addr('/platform/organizations'))
  await page.getByRole('button', { name: 'EXPAND', exact: true }).click()
  const main = page.getByRole('main')
  const item = (name: string) => main.getByRole('button', { name: new RegExp(`${name} \\d+ USERS`) })
  const drawer = page.getByRole('dialog')
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()

  // the list: by type, by name, by tax ID
  await expect(item('Grow Alpha')).toBeVisible()
  await main.getByRole('button', { name: 'PORTAL CUSTOMER', exact: true }).click()
  await expect(item('Grow Alpha')).toHaveCount(0)
  await expect(item('Nile Foods')).toContainText(/LM: manager/)
  await main.getByRole('button', { name: 'ALL', exact: true }).click()
  await page.getByPlaceholder('Search name or Tax ID…').fill('000002')
  await expect(item('Grow Beta')).toBeVisible()
  await expect(item('Grow Alpha')).toHaveCount(0)
  await page.getByPlaceholder('Search name or Tax ID…').fill('grow')

  // a new organization; the same tax ID a second time is refused and the form stays
  const create = async (name: string) => {
    await page.getByRole('button', { name: '+ NEW ORGANIZATION' }).click()
    await expect(drawer.getByLabel(/^ORGANIZATION NAME/)).toHaveValue('')
    await drawer.getByLabel(/^ORGANIZATION NAME/).fill(name)
    await expect(drawer.getByRole('button', { name: 'CREATE' })).toBeDisabled()
    await drawer.getByLabel(/^TAX ID/).fill('900-000-003')
    await drawer.getByRole('button', { name: 'CREATE' }).click()
  }
  await create('Grow Gamma')
  await says(/✓ Organization created/)
  await expect(item('Grow Gamma')).toBeVisible()
  await create('Grow Gamma Two')
  await says(/An organization with this Tax ID already exists/)
  await expect(drawer.getByLabel(/^ORGANIZATION NAME/)).toHaveValue('Grow Gamma Two')
  await drawer.getByRole('button', { name: 'CANCEL' }).click()

  // the open organization becomes a Portal Customer
  await item('Grow Alpha').click()
  await page.getByRole('button', { name: 'UPGRADE TO PORTAL CUSTOMER' }).click()
  await expect(drawer.getByText(/Grow Alpha keeps its ID/)).toBeVisible()
  await drawer.getByRole('button', { name: 'MAKE PORTAL CUSTOMER' }).click()
  await says(/Grow Alpha is now a portal customer · \d+ departments/)
  await drawer.getByRole('button', { name: 'CLOSE' }).click()
  await expect(drawer).toHaveCount(0)
  await expect(page.getByText('Not assigned')).toBeVisible()
  await expect(page.getByRole('button', { name: 'UPGRADE TO PORTAL CUSTOMER' })).toHaveCount(0)

  // the same through the search; a late answer to an earlier word is not shown, and another search is possible after a choice
  await page.route('**/rpc/fn_portal_company_candidates', async r => {
    if ((r.request().postDataJSON() as { p_q: string }).p_q === 'grow')
      await new Promise(done => setTimeout(done, 1200))
    await r.continue()
  })
  await page.getByRole('button', { name: 'FROM AN EXTERNAL ORGANIZATION' }).click()
  const find = drawer.getByLabel('FIND THE EXTERNAL ORGANIZATION')
  const late = page.waitForResponse(r => r.url().includes('candidates') && !!r.request().postData()?.includes('"grow"'))
  await find.fill('grow')
  await page.waitForTimeout(400) // the first question is on its way
  await find.fill('Grow Beta')
  await expect(drawer.getByRole('button', { name: /^Grow Beta/ })).toBeVisible()
  await late
  await expect(drawer.getByRole('button', { name: /^Grow/ })).toHaveCount(1)
  await drawer.getByRole('button', { name: /^Grow Beta/ }).click()
  await find.fill('Grow Delta')
  await expect(drawer.getByRole('button', { name: 'MAKE PORTAL CUSTOMER' })).toBeDisabled()
  await drawer.getByRole('button', { name: /^Grow Delta/ }).click()
  await drawer.getByRole('button', { name: 'MAKE PORTAL CUSTOMER' }).click()
  await says(/Grow Delta is now a portal customer/)

  // the same window goes on: a new person is its Logistics Manager, then the modules, then the connection that waits
  await expect(drawer.getByText(/This organization has no people yet/)).toBeVisible()
  await drawer.getByRole('button', { name: 'SKIP FOR NOW' }).click()
  await expect(drawer.getByText('Its Logistics Manager switches the modules on in Settings.')).toBeVisible()
  await drawer.getByRole('button', { name: 'BACK' }).click()
  screenSql(`set session_replication_role = replica;
    insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
      select md5('grow_boss')::uuid, organization_id, 'ADMIN', 'Grow Boss', 'grow_boss@example.com', 'grow_boss', 'stakeholder_admin'
        from core.organizations where legal_name_en = 'Grow Delta'`)
  await drawer.getByRole('button', { name: 'SKIP FOR NOW' }).click()
  await drawer.getByRole('button', { name: 'BACK' }).click()
  await expect(drawer.getByText('Grow Boss')).toBeVisible()
  await drawer.getByRole('button', { name: 'MAKE LM' }).click()
  await expect(drawer.getByText('LOGISTICS MANAGER', { exact: true })).toHaveCount(2) // the step and the person
  await drawer.getByRole('button', { name: 'NEXT' }).click()
  await drawer.getByRole('button', { name: 'NEXT' }).click()
  await expect(drawer.getByText('Nile Foods')).toBeVisible()
  await expect(drawer.getByText('WAITING', { exact: true })).toBeVisible()
  await drawer.getByRole('button', { name: 'ANSWER AS ITS LOGISTICS MANAGER' }).click()
  await page.waitForURL('**' + addr('/connections'))
  await expect(page.getByText('WAITS FOR YOUR ANSWER')).toBeVisible()
  await expect(page.getByText('It has your organization as a vendor.')).toBeVisible()
  await page.getByPlaceholder('Message to them (optional)').fill('Welcome')
  await page.getByRole('button', { name: 'ACCEPT', exact: true }).click()
  await expect(page.getByText('CONNECTED', { exact: true })).toBeVisible()
  await expect(page.getByText('“Welcome”')).toBeVisible()
  await expect(page.getByRole('button', { name: 'ACCEPT', exact: true })).toHaveCount(0)
  screenSql(`delete from public.act_as_manager_sessions where user_id = md5('grow_admin')::uuid`)
  await page.goto(addr('/platform/organizations'))
  await page.getByRole('button', { name: 'EXPAND', exact: true }).click()
  await page.getByPlaceholder('Search name or Tax ID…').fill('grow')
  await item('Grow Delta').click()
  await expect(page.getByRole('button', { name: 'CONTINUE SETUP' })).toHaveCount(0)
  await expect(page.getByText('GROW DELTA', { exact: true })).toBeVisible()
})

test('departments and functions: added once, renamed, removed, and an unread list never looks empty', async ({
  page,
}) => {
  const kept = (table: string) =>
    screenSql(
      `select coalesce(string_agg(name, ',' order by name), '') from public.${table} where name ~ '^(Quay|Yard|Berth)'`,
    )
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const button = (name: string) => main.getByRole('button', { name, exact: true })
  const unfold = async () => {
    const folded = main.getByRole('button', { name: /^expand$/i })
    await expect(main.getByRole('button', { name: /^(expand|collapse)$/i }).first()).toBeVisible()
    while (await folded.count()) await folded.first().click()
  }
  await signIn(page, 'platform')

  // how many steps a department has cannot be read: it does not look free to delete
  let refuse = true
  await page.route('**/rpc/assignment_counts', r =>
    refuse ? r.fulfill({ status: 500, json: { message: 'Steps cannot be counted now' } }) : r.continue(),
  )
  await page.goto(addr('/platform/organizations'))
  await unfold()
  await main.getByRole('button', { name: /Other Trading \d+ USERS/ }).click()
  await expect(button('+ NEW DEPARTMENT')).toBeVisible()
  await expect(main.getByText('DEPARTMENTS · 0')).toHaveCount(0)
  await unfold()
  await expect(main.getByText('Steps cannot be counted now')).toBeVisible()
  await expect(main.getByText(/^\d+ MEMBERS/)).toHaveCount(0)
  await expect(main.getByText('NO DEPARTMENTS YET')).toHaveCount(0)
  refuse = false
  await main.getByRole('button', { name: 'TRY AGAIN' }).first().click()
  await expect(main.getByText(/^\d+ MEMBERS/).first()).toBeVisible()

  // Enter pressed twice adds one department; it is renamed and removed
  await page.route('**/rest/v1/departments*', async r => {
    if (r.request().method() === 'POST') await new Promise(done => setTimeout(done, 400))
    await r.continue()
  })
  const line = (name: string) =>
    main
      .locator('div')
      .filter({ hasText: new RegExp(`^${name}\\s*0 MEMBERS`) })
      .last()
  await button('+ NEW DEPARTMENT').click()
  await drawer.getByRole('textbox').fill('Quay')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Department added').last()).toBeVisible()
  await expect(line('Quay')).toBeVisible()
  expect(kept('departments')).toBe('Quay')
  await line('Quay').getByRole('button', { name: 'RENAME' }).click()
  await drawer.getByRole('textbox').fill('Yard')
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await expect(page.getByText('Department renamed').last()).toBeVisible()
  await line('Yard').getByRole('button', { name: 'DELETE' }).click()
  await drawer.getByRole('button', { name: 'DELETE', exact: true }).click()
  await expect(page.getByText('Department deleted').last()).toBeVisible()
  expect(kept('departments')).toBe('')

  // the same for a function
  // (the parts opened before stay open)
  await button('+ NEW FUNCTION').click()
  await drawer.getByRole('textbox').fill('Berth planner')
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await expect(page.getByText('Function added').last()).toBeVisible()
  await expect(main.getByText('Berth planner', { exact: true }).last()).toBeVisible()
  expect(kept('functions')).toBe('Berth planner')

  // people that cannot be read do not look like an organization without people
  refuse = true
  await page.route('**/rest/v1/users*', r =>
    refuse && r.request().url().includes('manager_id')
      ? r.fulfill({ status: 500, json: { message: 'People cannot be read now' } })
      : r.continue(),
  )
  await main.getByRole('button', { name: /Nile Foods \d+ USERS/ }).click()
  await unfold()
  await expect(main.getByText('People cannot be read now')).toBeVisible()
  await expect(main.getByText('NO ACTIVE USERS YET')).toHaveCount(0)
  refuse = false
  await main.getByRole('button', { name: 'TRY AGAIN' }).last().click()
  await expect(main.getByRole('row').filter({ hasText: 'manager' }).first()).toBeVisible()
})

test('department portals: one for each department, all together, filters, and acting as somebody', async ({ page }) => {
  // one step that is late, and one of a second organization with the same name
  screenSql(`update public.shipment_steps ss set due_at = now() - interval '2 days' from public.shipments s
      where s.id = ss.shipment_id and s.reference = 'SHIP-4' and ss.status = 'PENDING'`)
  const title = (name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  const portal = (name: RegExp) => page.getByRole('tablist', { name: 'Portals' }).getByRole('button', { name })
  const step = page
    .getByRole('row')
    .filter({ hasText: 'SHIP-4' })
    .filter({ has: page.getByRole('link') })

  /** The cards start closed: open them all. */
  const open = async () => {
    const closed = page.locator('main button[aria-expanded="false"]')
    while (await closed.count()) await closed.first().click()
  }

  await signIn(page, 'manager')
  await page.goto(addr('/portal'))
  await title('ALL MY DEPARTMENTS')
  await expect(portal(/^ALL MY DEPARTMENTS\s*\d+\s*1 LATE$/)).toHaveAttribute('aria-pressed', 'true')
  await open()
  await expect(step).toHaveCount(1)
  await expect(step).toContainText('Warehouse')

  // a department from the breakdown; its name goes into the address and opens again after a reload
  await page.getByRole('row').filter({ hasText: 'OPEN PORTAL' }).filter({ hasText: 'Warehouse' }).click()
  await title('WAREHOUSE')
  await expect(page.getByText('BY PROCESS')).toBeVisible()
  await page.reload()
  await title('WAREHOUSE')
  await open()
  await expect(step).toHaveCount(1)
  await portal(/^TREASURY/).click()
  await title('TREASURY')
  await expect(page.getByText('NOTHING ASSIGNED TO THIS DEPARTMENT YET')).toBeVisible()
  await portal(/^WAREHOUSE/).click()

  // the filters
  await page.getByPlaceholder('Search step, shipment, process…').fill('no such step')
  await expect(page.getByText('NO STEPS MATCH THESE FILTERS')).toBeVisible()
  await page.getByPlaceholder('Search step, shipment, process…').fill('ship-4')
  await open()
  await expect(step).toHaveCount(1)
  await page.getByRole('combobox', { name: 'Open' }).selectOption('IN_PROGRESS')
  await expect(step).toHaveCount(0)
  await page.context().clearCookies()

  // acting as two people quickly: the late answer for the first one is not shown
  const id = (who: string) => screenSql(`select id from public.users where username = '${who}'`)
  await page.route('**/rpc/fn_queue', async r => {
    if (r.request().postData()?.includes(id('manager'))) await new Promise(done => setTimeout(done, 1500))
    await r.continue()
  })
  await signIn(page, 'platform')
  await page.goto(addr('/portal'))
  await expect(page.getByText(/YOU ARE NOT IN A DEPARTMENT YET/)).toBeVisible()
  const acting = page.getByRole('combobox', { name: /myself/ })
  const late = page.waitForResponse(
    r => r.url().includes('fn_queue') && !!r.request().postData()?.includes(id('manager')),
  )
  await acting.selectOption(id('manager'))
  await acting.selectOption(id('warehouse'))
  await title('WAREHOUSE')
  await late
  await page.waitForTimeout(500)
  await title('WAREHOUSE')
  await expect(portal(/./)).toHaveCount(1)
  await open()
  await expect(step.getByRole('link')).toHaveAttribute('href', new RegExp(`\\?as=${id('warehouse')}$`))
})

test('the portal search: keys, completion, kinds, last searches, and nothing old while it asks', async ({ page }) => {
  // the screen tests have no key for the server search: these are its answers, some of them slow
  const nile = { type: 'Organization', id: 'n', title: 'Nile Foods', sub: 'Portal Customer', href: '/tenants' }
  const person = { type: 'Person', id: 'w', title: 'warehouse', sub: 'Internal User', href: '/admin/access' }
  await page.route('**/api/search?q=*', async r => {
    const words = new URL(r.request().url()).searchParams.get('q') || ''
    if (words !== 'nile') await new Promise(done => setTimeout(done, 1500))
    const hits = [nile, person].filter(h => h.title.toLowerCase().includes(words))
    await r.fulfill({ json: { hits } }).catch(() => {}) // the page may have stopped waiting
  })
  await signIn(page, 'platform')
  await page.goto(addr('/tenants'))
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  const box = page.getByRole('combobox', { name: 'Search the portal' })
  const list = page.locator('#byk-search-list')
  const option = (name: string | RegExp) => list.getByRole('option', { name })

  // / opens it, Escape closes it; the kinds
  await page.keyboard.press('/')
  await expect(box).toBeFocused()
  await expect(option(/^New shipping request/)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await box.click()
  await box.fill('nile')
  await expect(list.getByRole('group', { name: 'ORGANIZATIONS', exact: true })).toContainText('Nile Foods')
  await page.getByRole('button', { name: 'People', exact: true }).click()
  await expect(option(/Nile Foods/).first()).toBeHidden()
  await page.getByRole('button', { name: 'Everything' }).click()

  // while the server is asked for other words, the finds for the old ones do not stay, and it does not say "Nothing matches"
  await box.fill('nil')
  await page.waitForTimeout(250) // asked, and not needed any more
  await box.fill('warehouse')
  await page.waitForTimeout(700)
  await expect(option(/Nile Foods/)).toHaveCount(0, { timeout: 100 })
  await page.getByRole('button', { name: 'People', exact: true }).click()
  await expect(page.getByText('Searching…')).toBeVisible({ timeout: 100 })
  await expect(option(/^warehouse/)).toBeVisible()
  await page.getByRole('button', { name: 'Everything' }).click()

  // Tab completes, the arrows move, Enter opens, and the search is remembered
  await box.fill('master d')
  await page.keyboard.press('Tab')
  await expect(box).toHaveValue('master data')
  await expect(option(/^Master Data/)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await page.waitForURL('**' + addr('/admin/master-data'))
  await expect(box).toHaveValue('')
  await box.click()
  await page.getByRole('button', { name: 'master data', exact: true }).click()
  await expect(box).toHaveValue('master data')
})

test('my profile: details, and a new password that keeps what is typed and refuses a leaked one', async ({ page }) => {
  screenSql(`update auth.users set encrypted_password = extensions.crypt('screen-test', extensions.gen_salt('bf', 4))
    where id = (select id from public.users where username = 'seller')`)
  // the list of leaked passwords holds one of the two that are tried
  const leaked = createHash('sha1').update('sunflower2024').digest('hex').toUpperCase()
  await page.route('https://api.pwnedpasswords.com/range/*', r =>
    r.fulfill({ body: `${leaked.slice(5)}:7`, headers: { 'access-control-allow-origin': '*' } }),
  )
  await signIn(page, 'seller')
  await page.goto(addr('/profile'))
  const main = page.getByRole('main')
  const button = (name: string) => main.getByRole('button', { name, exact: true })
  const says = (text: string) => expect(main.getByText(text, { exact: true }).last()).toBeVisible()
  const phone = main.getByLabel('PHONE')
  await expect(main.getByLabel('FULL NAME')).toHaveValue('seller')
  await expect(main.getByText('INTERNAL USER')).toBeVisible()

  // the details: cancel, a name that is too short, saved
  await expect(button('SAVE DETAILS')).toBeDisabled()
  await main.getByLabel('FULL NAME').fill('x')
  await button('SAVE DETAILS').click()
  await expect(page.getByText(/Enter your full name/)).toBeVisible()
  await button('CANCEL').click()
  await expect(main.getByLabel('FULL NAME')).toHaveValue('seller')
  await phone.fill('+20 100 000 0000')
  await button('SAVE DETAILS').click()
  await expect(page.getByText(/Your details are saved/)).toBeVisible()
  await expect(button('SAVE DETAILS')).toBeDisabled()

  // the password, with a phone number typed and not saved yet
  await phone.fill('+20 111 111 1111')
  const change = async (current: string, next: string, again = next) => {
    await main.getByLabel('CURRENT PASSWORD', { exact: true }).fill(current)
    await main.getByLabel('NEW PASSWORD', { exact: true }).fill(next)
    await main.getByLabel('CONFIRM NEW PASSWORD', { exact: true }).fill(again)
    await button('CHANGE PASSWORD').click()
  }
  await change('screen-test', 'river42lamp', 'river42lamb')
  await says('The two new passwords are not the same')
  await change('wrong', 'river42lamp')
  await says('Current password is wrong')
  await change('screen-test', 'sunflower2024')
  await says('This password was found in a data leak. Choose another one')
  await change('screen-test', 'river42lamp')
  await expect(main.getByText(/^Password changed/).last()).toBeVisible()
  await expect(main.getByLabel('CURRENT PASSWORD', { exact: true })).toHaveValue('')
  await page.waitForTimeout(500)
  await expect(phone).toHaveValue('+20 111 111 1111')
})

test('my profile of the Super Admin: the own department is saved, and the own e-mail asks for a code', async ({
  page,
}) => {
  addPerson('owner_of_all', 'super_admin', 'platform')
  screenSql(`insert into public.departments (organization_id, name)
    select u.tenant_id, d from public.users u, unnest(array['Portal desk', 'Portal support']) d where u.username = 'owner_of_all'`)
  await signIn(page, 'owner_of_all')
  await page.goto(addr('/profile'))
  const main = page.getByRole('main')
  await expect(main.getByText(/managed by your admin/)).toHaveCount(0)
  const save = main.getByRole('button', { name: 'SAVE DETAILS' })
  for (const place of ['Portal desk', 'Portal support']) {
    await main.getByLabel('DEPARTMENT').selectOption({ label: place })
    await save.click()
    // the button is also grey while it saves: a reload then would stop the save
    await expect(page.getByText(/Your details are saved/)).toBeVisible()
    await expect(save).toBeDisabled()
    await page.reload()
    await expect(main.getByLabel('DEPARTMENT').locator('option:checked')).toHaveText(place)
  }
  await main.getByRole('button', { name: 'CHANGE E-MAIL' }).click()
  await expect(main.getByText('You will sign in with the new address. We send a code to it first.')).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])
})

test('the statuses of a shipment: the Super Admin chooses the events that lead to each', async ({ page }) => {
  addPerson('status_keeper', 'super_admin', 'platform')
  await signIn(page, 'status_keeper')
  await page.goto(addr('/settings?open=shipment-status'))
  const released = page.getByRole('region', { name: 'Released', exact: true })
  await expect(released.getByRole('button', { name: 'Released', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Arrived', exact: true })).toBeVisible()
  await released.getByRole('combobox').selectOption({ label: 'Left the port' })
  await expect(released.getByRole('button', { name: 'Left the port', exact: true })).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])
})

test('the dates of the status: the loading is entered on the page of the shipment', async ({ page }) => {
  const id = screenSql(`select md5('status-dates')::uuid`)
  screenSql(`insert into public.shipments
    select (jsonb_populate_record(null::public.shipments, to_jsonb(s) || jsonb_build_object('id', '${id}', 'reference', 'DATES-1', 'status', 'IN_PROGRESS', 'completed_at', null))).*
    from public.shipments s where s.reference = 'SHIP-3'`)
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${id}?tab=TRACKING`))
  // the other cards of the page are closed, so there is one button of each name
  const edit = page.getByRole('main').getByRole('button', { name: 'EDIT', exact: true })
  await expect(async () => {
    if (!(await edit.count())) await page.getByText('DATES OF THE STATUS', { exact: true }).click()
    await expect(edit).toBeVisible({ timeout: 2_000 })
  }).toPass()
  await edit.click()
  await page.getByLabel('Loaded', { exact: true }).fill('2026-12-01T09:30')
  await page.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(edit).toBeVisible()
  expect(
    screenSql(`select actual_at is not null from ops.milestone where shipment_id = '${id}' and event_code = 'LOADED'`),
  ).toBe('t')
})

test('sessions: who is signed in, the devices, and signing somebody out everywhere', async ({ page }) => {
  addPerson('phone_person', 'stakeholder_user', 'manager')
  screenSql(`insert into public.session_limits (id, enabled, bot_check, idle_minutes) values (1, false, false, 1440) on conflict do nothing;
    with s as (insert into auth.sessions (id, user_id)
      select gen_random_uuid(), id from public.users where username = 'phone_person' returning id, user_id)
    insert into public.user_sessions (session_id, user_id, device_class, user_agent, ip)
      select id, user_id, 'mobile', 'Mozilla/5.0 (iPhone; like Mac OS X) Version/17 Safari/604', '10.1.2.3' from s`)
  await signIn(page, 'platform')
  await page.goto(addr('/admin/sessions'))
  const main = page.getByRole('main')
  const row = main.getByRole('row').filter({ hasText: 'phone_person' })
  const open = async () => {
    const closed = page.locator('main button[aria-expanded="false"]')
    while (await closed.count()) await closed.first().click()
  }
  await expect(main.getByText('PHONE SESSIONS').locator('..')).toContainText('1')
  await open()
  await main.getByPlaceholder('Search', { exact: true }).fill('phone_per')
  await expect(row).toHaveCount(1)
  await row.getByRole('button', { name: 'DETAILS' }).click()
  await expect(main.getByText('Safari · iOS')).toBeVisible()
  await expect(main.getByText('10.1.2.3')).toBeVisible()

  await row.getByRole('button', { name: 'END ALL SESSIONS' }).click()
  await row.getByRole('button', { name: 'CANCEL' }).click()
  await row.getByRole('button', { name: 'END ALL SESSIONS' }).click()
  await row.getByRole('button', { name: 'CONFIRM' }).click()
  await expect(page.getByText(/All sessions ended/)).toBeVisible()
  // the search found nobody; that does not mean that nobody is signed in: the reader is
  await expect(main.getByText('No users found.')).toBeVisible()
  await expect(main.getByText('Nobody is signed in right now.')).toHaveCount(0)
  await expect(main.getByText('ENDED BY AN ADMIN')).toBeVisible()
  // everybody again: the person is there, without an empty list of devices
  await main.getByLabel('Only users signed in now').uncheck()
  await expect(row.first()).toBeVisible()
  await expect(main.getByText('IP ADDRESS')).toHaveCount(0)
})

test('translation audit: filters, a correction that stays open, and the last page', async ({ page }) => {
  // a Portal Super Admin, who alone may open it, and 101 texts: one more than a page
  addPerson('auditor', 'super_admin', 'platform')
  screenSql(`insert into public.name_translations (en, kind, source, ar)
    select 'Zz audit ' || lpad(n::text, 3, '0'), 'name', 'ai', 'كلمة' from generate_series(1, 101) n`)
  await signIn(page, 'auditor')
  await page.goto(addr('/admin/translations'))
  const main = page.getByRole('main')
  /** The card and the table start closed: open them until the row is there. */
  const open = async (n: string) => {
    await expect(async () => {
      const closed = main.getByRole('button', { name: 'EXPAND', exact: true }).first()
      if (!(await row(n).isVisible())) await closed.click({ timeout: 300 })
      await expect(row(n)).toBeVisible({ timeout: 300 })
    }).toPass()
  }
  const row = (n: string) => main.getByRole('row').filter({ hasText: `Zz audit ${n}` })
  const button = (n: string, name: string) => row(n).getByRole('button', { name, exact: true })
  await expect(main.getByRole('button', { name: /^NOT REVIEWED [1-9]/ })).toBeVisible() // the list is loaded
  await main.getByLabel('Search translations').fill('zz audit')
  await expect(main.getByText('101 TEXTS · PAGE 1 OF 2')).toBeVisible()
  await main.getByLabel('Status').selectOption({ label: 'AI errors' })
  await expect(main.getByText('0 TEXTS · PAGE 1 OF 1', { exact: true })).toBeVisible()
  await main.getByRole('button', { name: /^NOT REVIEWED/ }).click()
  await expect(main.getByLabel('Status')).toHaveValue('unreviewed')
  await main.getByLabel('Type').selectOption('name')
  await open('001')

  // the last text of the last page is reviewed: the page before it is shown
  await main.getByRole('button', { name: 'NEXT' }).click()
  await open('101')
  const saved = page.waitForResponse(r => r.url().includes('fn_tr_audit_save'))
  await button('101', 'MARK REVIEWED').click()
  expect((await saved).status(), await (await saved).text()).toBe(200)
  await expect(main.getByText('100 TEXTS · PAGE 1 OF 1')).toBeVisible()
  await open('001')

  // a correction stays open while another text is marked
  await button('001', 'EDIT').click()
  await row('001').getByRole('textbox').nth(5).fill('Prüfwort')
  await button('002', 'MARK REVIEWED').click()
  await expect(row('002')).toHaveCount(0)
  await expect(row('001').getByRole('textbox').nth(5)).toHaveValue('Prüfwort')
  await button('001', 'SAVE').click()
  await expect(row('001')).toHaveCount(0)
  await main.getByRole('button', { name: /^EDITED/ }).click()
  await open('001')
  await expect(row('001')).toContainText('Prüfwort')
  await button('001', 'UNMARK').click()
  await expect(row('001')).toContainText('NOT REVIEWED')
})

test('orders: filters, a new order, cancel and reopen, the order of a customer, and changing the organization', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const main = page.getByRole('main')
  const row = (no: string) => main.getByRole('row').filter({ hasText: new RegExp(`^\\W*${no}`) })
  const button = (no: string, name: string) => row(no).getByRole('button', { name, exact: true })
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const drawer = page.getByRole('dialog')

  await signIn(page, 'manager')
  await page.goto(addr('/orders/purchase'))
  await expect(row('PO-2')).toContainText('CANCELLED')
  await main.getByLabel('Status').selectOption({ label: 'OPEN' })
  await expect(row('PO-2')).toHaveCount(0)
  await main.getByLabel('Status').selectOption({ label: 'All statuses' })
  await main.getByLabel('Origin').selectOption('SOURCE')
  await expect(row('PO-1')).toHaveCount(0)
  await main.getByLabel('Origin').selectOption('')
  await main.getByLabel('Filter orders').fill('nothing like this')
  await says('NO ORDERS MATCH THESE FILTERS')
  await main.getByLabel('Filter orders').fill('')

  await button('PO-2', 'REOPEN').click()
  await says(/PO-2 reopened/)
  await button('PO-2', 'CANCEL').click()
  await says(/PO-2 cancelled/)
  await expect(row('PO-2')).toContainText('CANCELLED')
  await row('PO-1').click() // the lines, and the order of the vendor that is linked to it
  await expect(main.getByText(/LINKED THIS TO THEIR SO SO-77/)).toBeVisible()
  await row('PO-1').first().click()

  // a new order: what is missing, then saved
  await page.getByRole('button', { name: 'NEW PO', exact: true }).click()
  await drawer.getByRole('button', { name: 'SAVE PO' }).click()
  await says(/Check: choose an external organization, order number, line 1/)
  await drawer.getByRole('button', { name: 'CANCEL' }).click()
  await expect(drawer).toHaveCount(0)

  // the vendor sees the order as the one of its Portal Customer
  await page.context().clearCookies()
  await signIn(page, 'delta_manager')
  await page.goto(addr('/orders/sales'))
  await expect(row('PO-1')).toContainText(/LINKED · YOUR SO SO-77/)
  await row('PO-1').click()
  await expect(main.getByText(/It is theirs, so it is read-only here/)).toBeVisible()
  await expect(main.getByText('LINKED TO YOUR SO SO-77')).toBeVisible()
  await main.getByLabel('Whose orders').selectOption('ours')
  await expect(row('PO-1')).toHaveCount(0)
  await expect(row('SO-77')).toHaveCount(1)
  await button('SO-77', 'EDIT').click()
  await drawer.getByLabel('NOTES').fill('Two trucks')
  await drawer.getByRole('button', { name: 'SAVE SO' }).click()
  await says(/SO-77 saved/)
  await expect(drawer).toHaveCount(0)
  await row('SO-77').click()
  await expect(main.getByText('Two trucks')).toBeVisible()

  // another organization is chosen while the orders of the first are still on their way
  const nile = screenSql(`select organization_id from core.organizations where legal_name_en = 'Nile Foods'`)
  await page.context().clearCookies()
  await page.route('**/rest/v1/purchase_orders*', async r => {
    if (r.request().url().includes(nile)) await new Promise(done => setTimeout(done, 1500))
    await r.continue()
  })
  await signIn(page, 'platform')
  await page.goto(addr('/orders/purchase'))
  await expect(row('PO-1')).toHaveCount(1)
  const late = page.waitForResponse(r => r.url().includes('purchase_orders') && r.url().includes(nile))
  await main.getByLabel('Organization', { exact: true }).selectOption({ label: 'Nile Foods' })
  await page.waitForTimeout(300)
  await main.getByLabel('Organization', { exact: true }).selectOption({ label: 'Delta Mills' })
  await says(/NO PURCHASE ORDERS YET/)
  await late
  await page.waitForTimeout(500)
  await expect(row('PO-1')).toHaveCount(0)
})

test('system tools: a new tool, the choices of a field, the AI, a copy, switching off and deleting', async ({
  page,
}) => {
  addPerson('toolsmith', 'super_admin', 'platform')
  screenSql(
    `insert into public.system_tools (code, name, kind, route, icon) values ('SCR_BL', 'Bill check', 'BUILT_IN', 'bl-check', '★')`,
  )
  await page.route('**/api/tools/ai', r =>
    r.fulfill({
      json: {
        ok: true,
        spec: {
          name: 'Bill of lading check',
          code: 'OTHER',
          description: 'Compares',
          kind: 'FORM',
          fields: [],
          checks: [],
        },
      },
    }),
  )
  page.on('dialog', d => d.accept())
  await signIn(page, 'toolsmith')
  await page.goto(addr('/admin/tools'))
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  /** The card of one tool: the smallest box with its code and its buttons. */
  const card = (code: string) =>
    main
      .locator('div')
      .filter({ has: page.getByText(code, { exact: true }) })
      .filter({ has: page.getByRole('button', { name: 'DUPLICATE' }) })
      .last()
  const button = (name: string) => drawer.getByRole('button', { name, exact: true })
  const says = (text: string) => expect(page.getByText(text).last()).toBeVisible()
  const saved = (code: string, what: string) =>
    screenSql(`select ${what} from public.system_tools where code = '${code}'`)

  // a new tool
  await main.getByRole('button', { name: '+ NEW TOOL' }).click()
  await button('SAVE').click()
  await says('A name and a code are needed')
  await drawer.getByRole('textbox', { name: 'NAME*' }).fill('Seal check')
  await button('+ ADD FIELD').click()
  await drawer.getByPlaceholder('Label').fill('Seal type')
  await expect(drawer.getByPlaceholder('key')).toHaveValue('seal_type')
  await drawer.getByRole('combobox').last().selectOption('DROPDOWN')
  const choices = drawer.getByPlaceholder('Choices, comma separated')
  await choices.pressSequentially('Bolt, Cable, ')
  await expect(choices).toHaveValue('Bolt, Cable, ')
  await choices.press('Backspace')
  await choices.press('Backspace')
  await expect(choices).toHaveValue('Bolt, Cable')
  await button('+ ADD RULE').click()
  await drawer.getByPlaceholder(/^Rule, e\.g\./).fill('Seal number matches')
  await button('SAVE').click()
  await says('Tool saved')
  await expect(card('SEAL_CHECK')).toContainText('1 field, 1 rule')
  expect(saved('SEAL_CHECK', `fields->0->>'options' || kind`)).toBe('["Bolt", "Cable"]FORM')

  // the AI changes a built-in screen: it stays one, with its code and its icon
  await card('SCR_BL').getByRole('button', { name: 'EDIT', exact: true }).click()
  await drawer.getByPlaceholder(/^Ask the AI/).fill('explain it better')
  await button('✦ IMPROVE').click()
  await says('Draft updated. Review it, then save.')
  await button('SAVE').click()
  await expect(drawer).toHaveCount(0)
  await expect(card('SCR_BL')).toContainText('Bill of lading check')
  expect(saved('SCR_BL', `concat_ws(' ', kind, route, icon, description)`)).toBe('BUILT_IN bl-check ★ Compares')

  // a copy, the filters, switched off, deleted
  await card('SEAL_CHECK').getByRole('button', { name: 'DUPLICATE' }).click()
  await button('SAVE').click()
  await expect(card('SEAL_CHECK_COPY')).toBeVisible()
  await main.getByPlaceholder('Search tools').fill('(copy)')
  await expect(card('SEAL_CHECK')).toHaveCount(0)
  await card('SEAL_CHECK_COPY').getByRole('combobox').selectOption('OFF')
  await expect.poll(() => saved('SEAL_CHECK_COPY', 'status')).toBe('OFF')
  await card('SEAL_CHECK_COPY').getByRole('button', { name: 'DELETE' }).click()
  await says('Tool deleted')
  await expect(main.getByText('NO TOOL MATCHES')).toBeVisible()
  expect(saved('SEAL_CHECK_COPY', 'count(*)')).toBe('0')
})

test('customs: a declaration from an invoice, its links, late answers and a window closed while saving', async ({
  page,
}) => {
  await signIn(page, 'manager')
  await page.goto(addr('/customs'))
  const form = page.getByRole('dialog')
  const field = (name: string) => form.getByLabel(name, { exact: true })
  const lines = form.locator('tbody tr')
  const cell = (line: number, n: number) => lines.nth(line).locator('input').nth(n)
  const stored = (what: string) =>
    screenSql(`select coalesce(string_agg(${what}, ' | '), '') from cst.declaration where declaration_no like 'SCR-%'`)
  const hs = screenSql(`select min(hs_code) from md.hsc where length(hs_code) >= 6`)

  // a line with only a quantity stays when the lines of an invoice are added
  await page.getByRole('button', { name: '+ NEW ICD' }).click()
  await field('DECLARATION NO').fill('SCR-1')
  await cell(0, 3).fill('7')
  const invoice = form.locator('select', { hasText: 'Add lines from a purchase invoice' })
  const addInvoice = async () =>
    invoice.selectOption({
      index: await invoice.locator('option', { hasText: 'INV-1 ·' }).evaluate(o => (o as HTMLOptionElement).index),
    })
  // the line of this invoice is fully declared already: a no leaves it out, a yes adds it again
  const questions: string[] = []
  let yes = false
  page.on('dialog', async d => {
    questions.push(d.message())
    await (yes ? d.accept() : d.dismiss())
  })
  await addInvoice()
  await expect.poll(() => questions).toHaveLength(1)
  expect(questions[0]).toMatch(/^Already fully declared\. Add it again\?\nINV-1 \/ 1/)
  await expect(lines).toHaveCount(1)
  yes = true
  await addInvoice()
  await expect(lines).toHaveCount(2)
  await expect(cell(0, 3)).toHaveValue('7')
  await expect(lines.nth(1).getByRole('button', { name: '1', exact: true })).toBeVisible()
  await cell(0, 0).fill(hs)
  await cell(1, 0).fill(hs)

  // a link is opened, taken away and made again
  await lines.nth(1).getByRole('button', { name: '1', exact: true }).click()
  await expect(form.getByText('LINKED PURCHASE INVOICE LINES')).toBeVisible()
  await lines.nth(2).getByRole('button', { name: '✕' }).click()
  await expect(form.getByText('No invoice lines linked yet.')).toBeVisible()
  await lines.nth(2).getByLabel('INVOICE LINES').selectOption({ index: 1 })
  await expect(lines.nth(1).getByRole('button', { name: '1', exact: true })).toBeVisible()

  // what is typed while a save runs stays, and the next save changes the same declaration
  let answer: (() => void) | null = null // set when the database has saved and the browser still waits
  await page.route('**/rpc/fn_cst_declaration_save*', async r => {
    const response = await r.fetch()
    await new Promise<void>(go => (answer = go))
    await r.fulfill({ response })
  })
  const save = async () => {
    const asked = page.waitForRequest('**/rpc/fn_cst_declaration_save*')
    await form.getByRole('button', { name: 'SAVE', exact: true }).click()
    await asked
    await expect(form.getByRole('button', { name: 'SAVING…' })).toBeVisible()
  }
  const goOn = async () => {
    await expect.poll(() => !!answer).toBe(true)
    answer?.()
    answer = null
  }
  const done = () => page.getByText('Saved. Duty and VAT estimated.').last()
  await save()
  await field('REMARK').fill('typed meanwhile')
  await expect.poll(() => stored('declaration_no')).toBe('SCR-1')
  await goOn()
  await expect(done()).toBeVisible()
  await expect(field('REMARK')).toHaveValue('typed meanwhile')

  // a window that is closed while the save runs stays closed
  await save()
  await expect.poll(() => stored('remark')).toBe('typed meanwhile')
  await form.getByRole('button', { name: 'CANCEL' }).click()
  await expect(form).toHaveCount(0)
  const reloaded = page.waitForResponse('**/rpc/fn_cst_home*')
  await goOn()
  await reloaded
  await expect(form).toHaveCount(0)
  await page.unroute('**/rpc/fn_cst_declaration_save*')

  // the declaration that was clicked last is shown, also when the answer for the first one comes later
  await page.getByRole('button', { name: 'EXPAND' }).click()
  const row = (text: string) => page.locator('tbody tr', { hasText: text })
  let first: (() => void) | null = null
  await page.route('**/rpc/fn_cst_declaration_get*', async r => {
    if (!first) await new Promise<void>(go => (first = go))
    await r.fallback()
  })
  await row('1234567890123456789').first().click()
  await expect.poll(() => !!first).toBe(true)
  await row('SCR-1').click()
  await expect(field('DECLARATION NO')).toHaveValue('SCR-1')
  const late = page.waitForResponse('**/rpc/fn_cst_declaration_get*')
  ;(first as (() => void) | null)?.()
  await late
  await page.waitForTimeout(300)
  await expect(field('DECLARATION NO')).toHaveValue('SCR-1')
  await cell(0, 0).fill(hs.slice(0, 4))
  await expect(page.locator(`#byk-cst-hs option[value="${hs}"]`)).toHaveCount(1)
  await form.getByRole('button', { name: 'CANCEL' }).click()

  // an export has its own regime and links by its UCRD
  await page.getByRole('button', { name: '+ NEW ECD' }).click()
  await expect(field('REGIME*')).toHaveValue('EXPORT')
  await expect(form.getByText('An ECD is linked by its UCRD')).toBeVisible()
  await expect(form.getByLabel('UCRD NO')).toBeVisible()
})

test('ports of a declaration: filed inland and discharged at the port, both needed before it goes to customs', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  const no = `PLC-${Date.now() % 1000000}`
  const icd = { decl_type: 'ICD', declaration_no: no, acid_no: '1234567890123456789', currency: 'EGP', fx_rate: 1 }
  const lines = [{ hs_code: '110100', description: 'Flour', quantity: 1, uom: 'KG', customs_value: 10 }]
  screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
    from public.users where username = 'manager';
  select public.fn_module_save('CST', true), public.fn_cst_declaration_save('${JSON.stringify({ ...icd, lines })}')`)
  const stored = () =>
    screenSql(
      `select concat_ws(' ', status, customs_office, discharge_place) from cst.declaration where declaration_no = '${no}'`,
    )
  await signIn(page, 'manager')
  await page.goto(addr('/customs'))
  await main.getByRole('button', { name: 'EXPAND' }).click()
  const row = main.locator('tbody tr', { hasText: no })
  await expect(row.getByText('MISSING')).toHaveCount(2)
  await row.click()
  const save = () => form.getByRole('button', { name: 'SAVE', exact: true }).click()
  const choose = async (field: string, words: string) => {
    await form.getByLabel(new RegExp(`^${field}`)).fill(words)
    await form.getByRole('option', { name: words }).first().click()
  }
  await form.getByLabel(/^STATUS/).selectOption('LODGED')
  await save()
  await expect(page.getByText('Enter the port of filing (POF) before the declaration goes to customs')).toBeVisible()
  await choose('PORT OF DISCHARGE', 'Alexandria')
  await choose('PORT OF FILING', 'Cairo')
  await save()
  await expect.poll(stored).toBe('LODGED EGCAI EGALY')
})

test('order editor: small amounts, a new goods/service, a new external organization, lines', async ({ page }) => {
  const drawer = page.getByRole('dialog').first()
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const type = async (label: string, line: number, text: string) => {
    const field = drawer.getByLabel(label, { exact: true }).nth(line)
    await field.fill('')
    await field.pressSequentially(text)
    await expect(field).toHaveValue(text)
  }
  await signIn(page, 'manager')
  await page.goto(addr('/orders/purchase'))
  await page.getByRole('button', { name: 'NEW PO', exact: true }).click()

  // an amount below one is kept as it is typed
  for (const amount of ['0.05', '0.5', '10.05', '1.005']) await type('Unit price', 0, amount)
  await type('Quantity', 0, '100')
  await expect(drawer.getByText('TOTAL 100.50')).toBeVisible()

  // a code that is not in the list is made there, and the line is linked to it
  const code = drawer.getByLabel('Goods/service code').first()
  await code.fill('scr cable*2')
  await expect(drawer.getByText('NOT IN GOODS & SERVICES')).toBeVisible()
  await drawer.getByRole('button', { name: '+ NEW GOODS/SERVICE' }).click()
  const form = page.getByRole('dialog', { name: 'New goods/service' })
  await expect(form.getByLabel('Goods/service code')).toHaveValue('SCR-CABLEX2')
  await form.getByRole('button', { name: 'CREATE GOODS/SERVICE' }).click()
  await expect(form.getByText('Goods/service code and a description are required')).toBeVisible()
  await form.getByLabel('Description').fill('Cable for screens')
  await form.getByRole('button', { name: 'CREATE GOODS/SERVICE' }).click()
  await expect(form).toHaveCount(0)
  await expect(code).toHaveValue('SCR-CABLEX2')
  await expect(drawer.getByLabel('Description English')).toHaveValue('Cable for screens')
  await expect(drawer.getByText('✓ IN GOODS & SERVICES')).toBeVisible()

  // a second line from the list, and one that is taken away again
  await drawer.getByRole('button', { name: '+ ADD GOODS/SERVICE' }).click()
  await drawer.getByLabel('Goods/service code').nth(1).fill('SCR')
  await expect(page.getByRole('option', { name: /SCR-CABLEX2/ })).toBeVisible()
  await drawer.getByLabel('Goods/service code').nth(1).press('ArrowDown')
  await expect(page.getByRole('option', { name: /SCR-CABLEX2/, selected: true })).toBeVisible()
  await drawer.getByLabel('Goods/service code').nth(1).press('Enter')
  await expect(drawer.getByLabel('Description English').nth(1)).toHaveValue('Cable for screens')
  await type('Quantity', 1, '0.025')
  await type('Unit price', 1, '40')
  await drawer.getByRole('button', { name: '+ ADD GOODS/SERVICE' }).click()
  await drawer.getByRole('button', { name: 'Remove line 3' }).click()
  await expect(drawer.getByLabel('Quantity', { exact: true })).toHaveCount(2)

  // an external organization that is not in the list
  await drawer.getByLabel('External organization').fill('Screen Cables')
  await drawer.getByRole('button', { name: /CREATE A NEW EXTERNAL ORGANIZATION/ }).click()
  await expect(drawer.getByLabel('NAME*', { exact: true })).toHaveValue('Screen Cables')
  await drawer.getByLabel(/^tax id/i).fill('900000077')
  await drawer.getByLabel(/PURCHASE ORDER NUMBER/).fill('SCR-PO')
  await drawer.getByRole('button', { name: 'SAVE PO' }).click()
  await says(/SCR-PO saved/)
  expect(
    screenSql(`select string_agg(l.qty::float || ' x ' || l.unit_price::float, ', ' order by l.line_no)
      from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where o.order_no = 'SCR-PO'`),
  ).toBe('100 x 1.005, 0.025 x 40')
})

test('order upload: matching the columns, the check, the import, and a file read by AI in parts', async ({ page }) => {
  test.setTimeout(60_000)
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const drawer = page.getByRole('dialog')
  const upload = (name: string, text: string) =>
    page.locator('input[type="file"]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
  await signIn(page, 'manager')
  await page.goto(addr('/orders/purchase'))
  await expect(page.getByRole('button', { name: 'NEW PO', exact: true })).toBeVisible()

  // a report of another system: its titles are recognised, and what is missing is named
  const report = [
    'Order No,Order Date,Vendor Name,Item Code,Description,Unit,Qty,Unit Price',
    'SCR-UP1,23/12/2026,Delta Mills,FLOUR,Flour,KILO,5,"1,200.5"',
    'SCR-UP1,23/12/2026,Delta Mills,SUGAR,Sugar,KILO,2,3',
    'SCR-UP2,not a date,Delta Mills,FLOUR,Flour,KILO,1,1',
  ].join('\n')
  await upload('Screen report.csv', report)
  await expect(drawer.getByLabel('Source for Order number')).toHaveValue('0')
  await expect(drawer.getByLabel('Portal UOM for KILO')).toHaveValue('KG')
  await drawer.getByLabel('Source for Quantity').selectOption('')
  await expect(drawer.getByText('Still needed: Quantity.')).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'CHECK 3 ROWS' })).toBeDisabled()
  await drawer.getByLabel('Source for Quantity').selectOption('fixed')
  await expect(drawer.getByText('Still needed: Quantity.')).toBeVisible() // no value yet
  await drawer.getByLabel('Source for Quantity').selectOption('6')
  await drawer.getByRole('button', { name: 'CHECK 3 ROWS' }).click()

  // one order is ready, the other is corrected here
  await expect(drawer.getByText('1 ready · 1 with a problem (skipped)')).toBeVisible()
  await expect(drawer.getByText('Order date is missing or not a date')).toBeVisible()
  await drawer.getByLabel('Show only problems').check()
  await expect(drawer.getByLabel('Order number')).toHaveCount(1)
  await drawer.getByLabel('Order date').fill('2026-12-24')
  await drawer.getByRole('button', { name: 'IMPORT 2 POS' }).click()
  await says(/2 orders imported/)
  await expect(drawer).toHaveCount(0)
  expect(
    screenSql(`select string_agg(o.order_no || ' ' || l.item_code || ' ' || l.qty::float || ' ' || l.unit_price::float, ', '
      order by o.order_no, l.line_no) from public.purchase_orders o join public.purchase_order_lines l on l.order_id = o.id
      where o.order_no like 'SCR-UP%'`),
  ).toBe('SCR-UP1 FLOUR 5 1200.5, SCR-UP1 SUGAR 2 3, SCR-UP2 FLOUR 1 1')

  // an order that the database refuses stays in the window, is corrected there and goes in
  await page.route('**/rpc/fn_save_orders', r =>
    r.request().postData()?.includes('SCR-UP4')
      ? r.fulfill({ status: 400, json: { message: 'Order SCR-UP4 is locked' } })
      : r.continue(),
  )
  await upload(
    'Refused.csv',
    report.replaceAll('SCR-UP1', 'SCR-UP3').replace('SCR-UP2,not a date', 'SCR-UP4,24/12/2026'),
  )
  await drawer.getByRole('button', { name: 'CHECK 3 ROWS' }).click()
  await drawer.getByRole('button', { name: 'IMPORT 2 POS' }).click()
  await says(/1 order imported · 1 failed/)
  await expect(drawer.getByText('• Order SCR-UP4 is locked')).toBeVisible()
  await expect(drawer.getByLabel('Order number')).toHaveCount(1)
  await drawer.getByLabel('Order number').fill('SCR-UP5')
  await drawer.getByRole('button', { name: 'IMPORT 1 POS' }).click()
  await expect(drawer).toHaveCount(0)
  expect(
    screenSql(
      `select string_agg(order_no, ' ' order by order_no) from public.purchase_orders where order_no like 'SCR-UP%'`,
    ),
  ).toBe('SCR-UP1 SCR-UP2 SCR-UP3 SCR-UP5')

  // the same layout again: the first row is unticked, and that choice is remembered too
  await upload('Screen report.csv', report)
  await expect(drawer.getByText('SAVED MAPPING LOADED')).toBeVisible()
  await drawer.getByLabel('First row is column titles').uncheck()
  await drawer.getByLabel('Portal UOM for UNIT').selectOption({ index: 1 })
  await drawer.getByRole('button', { name: 'CHECK 4 ROWS' }).click()
  await drawer.getByRole('button', { name: 'CLOSE' }).click()
  await upload('Screen report.csv', report)
  await expect(drawer.getByText('SAVED MAPPING LOADED')).toBeVisible()
  await expect(drawer.getByLabel('First row is column titles')).not.toBeChecked()
  await drawer.getByRole('button', { name: 'CANCEL' }).click()

  // AI reads a long list in parts: the first part answers last, and one part gets no answer
  await page.route('**/api/orders/ai-import', async r => {
    const { part } = r.request().postDataJSON()
    if (part === 3) return r.abort()
    if (part === 1) await new Promise(go => setTimeout(go, 600))
    const row = { order_no: 'SCR-AI', order_date: '2026-12-23', stakeholder_name: 'Delta Mills', qty: 1, unit_price: 1 }
    return r.fulfill({
      json: { rows: [{ ...row, item_code: `P${part}`, description_en: `Part ${part}`, uom: 'KG' }] },
    })
  })
  await upload('list.txt', Array.from({ length: 150 }, (_, i) => `line ${i}`).join('\n'))
  await expect(drawer.getByText('✗ Part 3 could not be read')).toBeVisible()
  await drawer.getByRole('button', { name: 'IMPORT 1 POS' }).click()
  await expect(drawer).toHaveCount(0) // the message of the import before this one may still be there
  expect(
    screenSql(`select string_agg(l.item_code, ' ' order by l.line_no) from public.purchase_order_lines l
      join public.purchase_orders o on o.id = l.order_id where o.order_no = 'SCR-AI'`),
  ).toBe('P1 P2')
})

test('goods and services: a new one, a change in another language, the filters and answers that come late', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  const row = (code: string) => main.locator('tbody tr', { hasText: code })
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const search = main.getByPlaceholder('Search code, description, barcode or HS…')
  const hs = screenSql(`select min(hs_code) from goods_services.hs_code where length(hs_code) >= 6`)
  await signIn(page, 'manager')
  await page.goto(addr('/admin/goods&services'))

  for (const [code, name] of [
    ['SCRN-ONE', 'First screen thing'],
    ['SCRN-TWO', 'Second screen thing'],
  ] as const) {
    await main.getByRole('button', { name: '+ NEW GOODS/SERVICE' }).click()
    await expect(form.getByRole('button', { name: 'SAVE' })).toBeDisabled()
    await form.getByLabel('GOODS/SERVICE CODE').fill(code.toLowerCase())
    await form.getByLabel('DESCRIPTION').fill(name)
    await form.getByRole('button', { name: 'SAVE' }).click()
    await says(`${code} added`)
    await expect(form).toHaveCount(0)
  }

  await main.getByRole('button', { name: 'EXPAND' }).click()

  // a change: weight, HS code from the list, the unit is fixed
  await search.fill('SCRN-ONE')
  await expect(row('SCRN-TWO')).toHaveCount(0)
  await row('SCRN-ONE').click()
  await expect(form.getByLabel('BASE UNIT · FIXED AFTER APPROVAL')).toBeDisabled()
  // no type was chosen so far: it can still be chosen, once
  await expect(form.getByLabel('TYPE', { exact: false }).first()).toBeEnabled()
  await form.getByLabel('NET WEIGHT KG').fill('0.05')
  await form.getByPlaceholder('…or search the HS list by words').fill(hs)
  await form.getByText(hs, { exact: true }).click()
  // only fields that are kept are offered
  await expect(form.getByText(/OTHER MASTER DATA FIELDS/)).toHaveCount(0)
  await form.getByRole('button', { name: 'SAVE' }).click()
  await says('SCRN-ONE saved')
  expect(
    screenSql(`select net_weight_kg::float || ' ' || hs_code
      from goods_services.goods_services where item_code = 'SCRN-ONE'`),
  ).toBe(`0.05 ${hs}`)

  // the first search is answered last: the rows of the newest search stay
  await page.route('**/rpc/fn_items_page_by*', async r => {
    const answer = await r.fetch()
    if (r.request().postDataJSON().p_q === 'SCRN-TWO') await new Promise(go => setTimeout(go, 1500))
    await r.fulfill({ response: answer })
  })
  const late = page.waitForResponse(r => r.request().postData()?.includes('SCRN-TWO') === true)
  const asked = page.waitForRequest(r => r.postData()?.includes('SCRN-TWO') === true)
  await search.fill('SCRN-TWO')
  await asked
  await search.fill('SCRN-O')
  await expect(row('SCRN-ONE')).toHaveCount(1)
  await late
  await page.waitForTimeout(300)
  await expect(row('SCRN-TWO')).toHaveCount(0)
  await expect(row('SCRN-ONE')).toHaveCount(1)

  await search.fill('nothing like this')
  await expect(main.getByText('NO GOODS & SERVICES MATCH')).toBeVisible()
})

test('goods and services setup: categories, routings, price lists and sites are added, changed and removed', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const org = `(select core.tenant_org(u.tenant_id) from public.users u join auth.users a on a.id = u.id
    where a.email = 'manager@example.com')`
  screenSql(`select goods_services.ensure_item_types(${org})`)
  screenSql(`insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
    values (${org}, 'SET-GOOD', 'Good with a price', 'UNSORTED', 'PCS', 'DRAFT')`)
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const button = (name: string) => main.getByRole('button', { name, exact: true })
  const field = (name: string) => drawer.getByLabel(name, { exact: false }).first()
  const save = () => drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  const line = (text: string) => main.locator('tr', { hasText: text })
  /** Parts of the page start folded, and a window opens from a folded part too */
  const unfold = async () => {
    const folded = main.getByRole('button', { name: 'EXPAND' })
    await expect(main.getByRole('button', { name: /^(EXPAND|COLLAPSE)$/ }).first()).toBeVisible()
    await expect(async () => {
      while (await folded.count()) await folded.first().click()
      await page.waitForTimeout(300)
      expect(await folded.count()).toBe(0)
    }).toPass()
  }
  await signIn(page, 'manager')

  await page.goto(addr('/admin/goods&services/setup?tab=categories'))
  await button('+ NEW CATEGORY').click()
  await expect(drawer.getByRole('button', { name: 'SAVE', exact: true })).toBeDisabled()
  await expect(drawer.getByRole('button', { name: 'REMOVE' })).toHaveCount(0)
  await field('CATEGORY CODE').fill('set-cat')
  await field('NAME').fill('Test category')
  // a refusal keeps the window and what was typed
  await page.route('**/rpc/fn_itemx_category_save*', r => r.fulfill({ status: 400, json: { message: 'Not this one' } }))
  await save()
  await says('Not this one')
  await expect(field('NAME')).toHaveValue('Test category')
  await page.unroute('**/rpc/fn_itemx_category_save*')
  await save()
  await says('Category added')
  await unfold()
  await line('Test category').click()
  await field('NAME').fill('Second name')
  await save()
  await says('Category saved')
  // a line, a price list and its EDIT also open with the keyboard
  await line('Second name').press('Enter')
  await drawer.getByRole('button', { name: 'REMOVE' }).click()
  await says('Category removed')
  await expect(line('Second name')).toHaveCount(0)

  await button('ROUTINGS').click()
  await button('+ NEW ROUTING').click()
  await field('ROUTING CODE').fill('SETROUTE')
  await field('NAME').fill('Test routing')
  await save()
  await says('Routing added')
  await unfold()
  await line('Test routing').click()
  await drawer.getByRole('button', { name: 'REMOVE' }).first().click()
  await says('Routing removed')

  await button('SALES PRICES').click()
  await button('+ NEW PRICE LIST').click()
  await field('PRICE LIST CODE').fill('SETLIST')
  await field('NAME').fill('Test prices')
  await save()
  await says('Price list added')
  await unfold()
  await button('+ ADD PRICE').click()
  await drawer.getByPlaceholder('Code or words…').fill('SET-GOOD')
  await drawer.getByText('SET-GOOD', { exact: true }).click()
  await field('PRICE (EGP)').fill('12.5')
  await save()
  await says('Price saved')
  await unfold()
  await expect(line('SET-GOOD')).toContainText('12.5')
  await line('SET-GOOD').click()
  await drawer.getByRole('button', { name: 'REMOVE' }).click()
  await says('Price removed')
  await main.getByRole('button', { name: 'EDIT', exact: true }).press('Space')
  await drawer.getByRole('button', { name: 'REMOVE WITH ITS PRICES' }).click()
  await says('Price list removed')

  await button('STOCK').click()
  await button('+ NEW SITE').click()
  await field('SITE CODE').fill('setsite')
  await field('NAME').fill('Test site')
  await choosePlace(drawer)
  await save()
  await says('Site added')
  expect(screenSql(`select count(*) from goods_services.site where site_code = 'SETSITE'`)).toBe('1')
})

test('goods and services setup: nothing of one price list, type or organization is shown or saved under another', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const org = `(select org_uid from core.organizations where legal_name_en = 'Nile Foods')`
  screenSql(`select goods_services.ensure_item_types(${org});
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      values (${org}, 'STK-GOOD', 'Good in stock', 'UNSORTED', 'PCS', 'DRAFT')`)
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const button = (name: string | RegExp) => main.getByRole('button', { name, exact: true })
  const field = (name: string) => drawer.getByLabel(name, { exact: false }).first()
  const line = (text: string) => main.locator('tr', { hasText: text })
  const unfold = () =>
    expect(async () => {
      const folded = main.getByRole('button', { name: 'EXPAND' })
      // the parts of the page are there: before that, nothing is folded either
      expect(await main.getByRole('button', { name: /^(EXPAND|COLLAPSE)$/ }).count()).toBeGreaterThan(0)
      while (await folded.count()) await folded.first().click()
      await page.waitForTimeout(200)
      expect(await folded.count()).toBe(0)
    }).toPass()
  let letSlow = () => {}
  const slow = new Promise<void>(r => (letSlow = r))
  const price = (code: string) => ({ id: code, item_code: `ONLY-${code}`, item_name: code, price: 1, per_qty: 1 })
  await page.route('**/rpc/fn_itemx_meta*', async r => {
    const answer = await r.fetch()
    const meta = await answer.json()
    const list = (code: string, d: boolean) => ({
      code,
      name: code,
      currency: 'EGP',
      prices: 1,
      is_default: d,
      active: true,
    })
    await r.fulfill({ response: answer, json: { ...meta, price_lists: [list('LISTA', false), list('LISTB', true)] } })
  })
  await page.route('**/rpc/fn_itemx_prices*', async r => {
    const code = r.request().postDataJSON().p_list
    if (code === 'LISTA') await slow
    await r.fulfill({ json: [price(code)] })
  })
  await signIn(page, 'manager')

  // prices: the default list first; a late answer for the list that was left changes nothing
  await page.goto(addr('/admin/goods&services/setup?tab=prices'))
  await unfold()
  await expect(line('ONLY-LISTB')).toBeVisible()
  await main.getByRole('button', { name: /^LISTA/ }).click()
  await expect(line('ONLY-LISTB')).toHaveCount(0)
  await main.getByRole('button', { name: /^LISTB/ }).click()
  await expect(line('ONLY-LISTB')).toBeVisible()
  letSlow()
  await page.waitForTimeout(400)
  await expect(line('ONLY-LISTB')).toBeVisible()
  await expect(line('ONLY-LISTA')).toHaveCount(0)

  // accounts: saving one type keeps what is typed for another
  await button('TAX & ACCOUNTS').click()
  await unfold()
  const account = (type: string) => line(type).getByRole('textbox').first()
  await account('UNSORTED').fill('1200')
  const other = main.locator('tr', { has: page.getByRole('textbox') }).first()
  await other.getByRole('textbox').last().fill('7000')
  await line('UNSORTED').getByRole('button', { name: 'SAVE' }).click()
  await says('Accounts saved')
  await page.waitForTimeout(500)
  await expect(other.getByRole('textbox').last()).toHaveValue('7000')
  await expect(account('UNSORTED')).toHaveValue('1200')
  expect(
    screenSql(
      `select inventory_account from goods_services.goods_services_type where organization_uid = ${org} and type_code = 'UNSORTED'`,
    ),
  ).toBe('1200')

  // stock: two sites, goods in, goods moved, found with the keyboard only
  await page.route('**/rpc/fn_itemx_stock', r => r.fulfill({ status: 500, json: { message: 'Stock not known now' } }), {
    times: 1,
  })
  await button('STOCK').click()
  await expect(main.getByText('Stock not known now')).toBeVisible()
  await unfold()
  await expect(main.getByText('NO STOCK YET')).toHaveCount(0)
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(main.getByText('NO STOCK YET')).toBeVisible()
  for (const code of ['STKONE', 'STKTWO']) {
    await button('+ NEW SITE').click()
    await field('SITE CODE').fill(code)
    await field('NAME').fill(`Site ${code}`)
    await choosePlace(drawer)
    await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(drawer).toHaveCount(0)
  }
  await unfold()
  const post = drawer.getByRole('button', { name: 'POST', exact: true })
  await main.getByRole('button', { name: /^STKONE/ }).click()
  await button('+ POST STOCK MOVE').click()
  await expect(post).toBeDisabled()
  await drawer.getByPlaceholder('Code or words…').fill('STK-GOOD')
  await expect(drawer.getByRole('button', { name: /STK-GOOD/ })).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await field('QUANTITY').fill('10')
  await field('UNIT COST').fill('2.5')
  await drawer.getByLabel('BIN', { exact: true }).fill('A-1')
  await field('LOT').fill('L-1')
  await post.click()
  await says('The stock of a lot changes on the page WAREHOUSE, tab STOCK')
  await field('LOT').fill('')
  await post.click()
  await says('Stock move posted')
  await unfold()
  await expect(line('Good in stock')).toContainText('10 PCS')
  await button('+ POST STOCK MOVE').click()
  await drawer.getByRole('combobox').first().selectOption('TRANSFER')
  await drawer.getByPlaceholder('Code or words…').fill('STK-GOOD')
  await drawer.getByRole('button', { name: /STK-GOOD/ }).click()
  await field('QUANTITY').fill('40')
  await expect(post).toBeDisabled()
  await drawer.getByLabel('TO SITE', { exact: false }).selectOption('STKTWO')
  await drawer.getByLabel('BIN', { exact: true }).fill('A-1') // the bin that the goods leave
  await post.click()
  await says(/Not enough stock of STK-GOOD at site STKONE: 10 in this bin and lot, 40 needed/)
  await field('QUANTITY').fill('4')
  await post.click()
  await expect(drawer).toHaveCount(0)
  await unfold()
  await expect(line('Good in stock')).toContainText('6 PCS')
  await main.getByRole('button', { name: /^STKTWO/ }).click()
  await expect(line('Good in stock')).toContainText('4 PCS')
  expect(
    screenSql(`select string_agg(move_type || ' ' || site_code || coalesce(' ' || bin_code, '') || ' ' || qty::float, ', ' order by id)
    from goods_services.stock_move where item_code = 'STK-GOOD'`),
  ).toBe('RECEIPT STKONE A-1 10, TRANSFER_OUT STKONE A-1 -4, TRANSFER_IN STKTWO 4')
})

test('goods and services setup: another organization starts with nothing of the one before', async ({ page }) => {
  await signIn(page, 'platform')
  await page.goto(addr('/admin/goods&services/setup?tab=stock'))
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const choice = main.locator('select').first()
  await main.getByRole('button', { name: '+ NEW SITE' }).click()
  await drawer.getByLabel('SITE CODE', { exact: false }).first().fill('HALF')
  let letGo = () => {}
  const wait = new Promise<void>(r => (letGo = r))
  await page.route('**/rpc/fn_itemx_meta*', async r => {
    await wait
    await r.continue()
  })
  await choice.selectOption({ index: 1 })
  // until the other organization is there, nothing of the first one is open or can be saved
  await expect(drawer).toHaveCount(0)
  await expect(main.getByText('LOADING…')).toBeVisible()
  await expect(main.getByRole('button', { name: '+ NEW SITE' })).toHaveCount(0)
  letGo()
  await expect(main.getByRole('button', { name: '+ NEW SITE' })).toBeVisible()
  await expect(drawer).toHaveCount(0)
})

test('sizes and colours: a list, a style with its variants, a pack and quantities by size', async ({ page }) => {
  test.setTimeout(90_000)
  const org = `(select organization_uid from goods_services.goods_services where item_code = 'STYLE-A')`
  screenSql(`select goods_services.ensure_item_types(core.tenant_org(u.tenant_id))
    from public.users u join auth.users a on a.id = u.id where a.email = 'manager@example.com'`)
  screenSql(`insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, is_manufacturable, status)
    select core.tenant_org(u.tenant_id), x.code, x.name, 'UNSORTED', 'PCS', x.code <> 'CLOTH-A', 'DRAFT'
    from public.users u join auth.users a on a.id = u.id,
      (values ('STYLE-A', 'First style'), ('STYLE-B', 'Second style'), ('CLOTH-A', 'Cloth')) x(code, name)
    where a.email = 'manager@example.com'`)
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const button = (name: string) => main.getByRole('button', { name, exact: true })
  const pick = async (code: string) => {
    await page.waitForTimeout(250) // the list of the search before closes 200 ms after a choice
    await main.getByPlaceholder('Search the style (parent goods)…').fill(code)
    await main.getByText(code, { exact: true }).click()
  }
  /** Parts of the page start folded */
  const unfold = async (title: string) => {
    await expect(main.getByText(title, { exact: true })).toBeVisible()
    const folded = main.getByRole('button', { name: 'EXPAND' })
    // they fold a moment after they appear, so look again until nothing is folded any more
    await expect(async () => {
      while (await folded.count()) await folded.first().click()
      await page.waitForTimeout(300)
      expect(await folded.count()).toBe(0)
    }).toPass()
  }
  await signIn(page, 'manager')
  await page.goto(addr('/admin/goods&services/setup'))
  await button('SIZES & COLOURS').click()

  // a list of sizes, put in order
  await button('+ NEW LIST').click()
  await drawer.getByLabel('LIST CODE').fill('letters 1')
  await drawer.getByLabel('NAME', { exact: false }).last().fill('Letters')
  for (const [k, code] of ['m', 's', 'l'].entries()) {
    await drawer.getByRole('button', { name: '+ ADD VALUE' }).click()
    await drawer.locator('tbody tr').nth(k).locator('input').first().fill(code)
  }
  await drawer.locator('tbody tr').nth(1).getByRole('button', { name: '↑' }).click()
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await says('List added')
  await unfold('SIZE RUNS & COLOUR LISTS')
  await expect(main.locator('tr', { hasText: 'LETTERS1' })).toContainText(/S\s*M\s*L/)

  // two drafts become styles; the first one is answered late, after the second one was picked
  for (const code of ['STYLE-B', 'STYLE-A']) {
    await pick(code)
    await unfold('MAKE THIS A STYLE')
    await button('MAKE IT A STYLE').click()
    await expect(main.getByText('SIZES & COLOURS OF THIS STYLE')).toBeVisible()
  }
  screenSql(`with r as (insert into goods_services.recipe (organization_uid, item_code, version, base_qty, effective_from)
      values (${org}, 'STYLE-A', 1, 1, (now() at time zone 'Africa/Cairo')::date) returning recipe_id)
    insert into goods_services.recipe_line (organization_uid, recipe_id, line_no, component_code, qty)
    select ${org}, recipe_id, 10, 'CLOTH-A', 2 from r`)

  // an axis that is ticked and not saved yet is used by CREATE ALL VARIANTS
  await unfold('SIZES & COLOURS OF THIS STYLE')
  await button('+ ADD AXIS').click()
  await main.locator('select').last().selectOption('LETTERS1')
  for (const v of ['S', 'M']) await main.getByLabel(v, { exact: true }).check()
  await button('SAVE').click()
  await says('Sizes and colours saved')
  await main.getByLabel('L', { exact: true }).check()
  await button('CREATE ALL VARIANTS').click()
  await says('3 variants created')
  await expect(main.getByRole('link', { name: /STYLE-A-L/ })).toBeVisible()

  // a pack
  await button('+ NEW PACK').click()
  await drawer.getByLabel('PACK CODE').fill('style-a-pp')
  await drawer.getByLabel('NAME', { exact: false }).last().fill('Three')
  await drawer.getByLabel('S', { exact: true }).fill('1')
  await drawer.getByLabel('M', { exact: true }).fill('2')
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await says('Pack saved')
  await expect(main.locator('tr', { hasText: 'STYLE-A-PP' })).toContainText('×2')

  // quantities by size: the axis saved above is offered without opening the style again
  const line = main.locator('tr', { hasText: 'CLOTH-A' })
  await line.locator('select').selectOption('SIZE')
  await line.getByLabel('L', { exact: true }).fill('2.5')
  await button('SAVE').last().click()
  await says('Quantities by size saved')
  expect(screenSql(`select axis_value || qty::float from goods_services.recipe_line_variant_qty`)).toBe('L2.5')

  // the answer for the first style comes after that of the second one: the second one stays
  let answered = false
  await page.route('**/rpc/fn_itemx_get*', async r => {
    const answer = await r.fetch()
    if (r.request().postDataJSON().p_item !== 'STYLE-A') return r.fulfill({ response: answer })
    await new Promise(go => setTimeout(go, 2000))
    await r.fulfill({ response: answer })
    answered = true
  })
  await pick('STYLE-B')
  await expect(main.getByText('Second style', { exact: true })).toBeVisible()
  await pick('STYLE-A')
  await pick('STYLE-B')
  await expect.poll(() => answered).toBe(true)
  await page.waitForTimeout(300)
  await expect(main.getByText('Second style', { exact: true })).toBeVisible()
  await unfold('SIZES & COLOURS OF THIS STYLE')
  await expect(main.getByText('ADD AN AXIS SUCH AS COLOUR AND SIZE')).toBeVisible()
})

test('the AI manager page: a legal update is logged and reviewed, and a refresh that fails closes nothing', async ({
  page,
}) => {
  addPerson('teacher', 'super_admin', 'platform')
  const drawer = page.getByRole('dialog')
  const main = page.getByRole('main')
  await signIn(page, 'teacher')
  await page.clock.install()
  await page.goto(addr('/platform/learning'))
  await main.getByRole('button', { name: 'LOG AN UPDATE' }).click()
  await drawer.getByLabel('TITLE').fill('Circular on test goods')
  await drawer.getByLabel('REFERENCE').fill('77')

  // the page asks again every 30 seconds; this time there is no answer
  await page.route('**/rpc/fn_learn_dashboard*', r => r.fulfill({ status: 500, json: { message: 'no answer' } }))
  const asked = page.waitForResponse('**/rpc/fn_learn_dashboard*')
  await page.clock.fastForward(31_000)
  await asked
  await page.waitForTimeout(300)
  await expect(drawer.getByLabel('TITLE')).toHaveValue('Circular on test goods')
  await page.unroute('**/rpc/fn_learn_dashboard*')

  await drawer.getByLabel('RULE TAGS (COMMA SEPARATED)').fill('ACI, , form 4')
  await drawer.getByRole('button', { name: 'LOG & FLAG SHIPMENTS' }).click()
  await expect(drawer).toHaveCount(0)
  expect(screenSql(`select reference || ' ' || array_to_string(rule_tags, '+') from public.legal_updates`)).toBe(
    '77 ACI+form 4',
  )
  screenSql(`insert into public.legal_update_flags (update_id, shipment_id, organization_id)
    select u.id, s.id, s.tenant_id from public.legal_updates u, (select * from public.shipments limit 1) s
    on conflict do nothing`)
  await main.getByRole('button', { name: 'REFRESH' }).first().click()
  await expect(main.getByRole('button', { name: 'Expand', exact: true }).first()).toBeVisible()
  await main.getByText('LEGAL & REGULATORY UPDATES', { exact: true }).click() // the part starts folded
  await main.getByRole('button', { name: 'SHIPMENTS', exact: true }).click()
  const mark = drawer.getByRole('button', { name: 'MARK REVIEWED' }).first()

  // a change that is refused is told
  await page.route('**/rpc/fn_learn_legal_review*', r => r.fulfill({ status: 400, json: { message: 'Not now' } }))
  await mark.click()
  await expect(drawer.getByText('Not now')).toBeVisible()
  await page.unroute('**/rpc/fn_learn_legal_review*')
  await mark.click()
  await expect(drawer.getByRole('button', { name: 'REOPEN' }).first()).toBeVisible()
})

test('e-mail setup: servers that were typed stay, only what stands in the form counts as tested', async ({ page }) => {
  const drawer = page.getByRole('dialog')
  const main = page.getByRole('main')
  const address = drawer.getByLabel('EMAIL ADDRESS*', { exact: true })
  const imap = drawer.getByLabel('INCOMING SERVER (IMAP)')
  const save = drawer.getByRole('button', { name: 'SAVE & START SYNC' })
  const check = drawer.getByRole('button', { name: 'TEST CONNECTION' })
  let held = false
  let go = false
  await page.route('**/api/email/test', async r => {
    held = true
    while (!go) await new Promise(next => setTimeout(next, 50))
    await r.fulfill({ json: { ok: true, imap: { ok: true }, smtp: { ok: true } } })
  })
  await signIn(page, 'manager')
  await page.goto(addr('/settings?open=e-mail'))
  await expect(main.getByRole('button', { name: 'Expand', exact: true }).first()).toBeVisible()
  await main.getByText('MY EMAIL · PERSONAL INBOX').click() // the part starts folded
  await main.locator('#personal').getByRole('button', { name: 'CONNECT', exact: true }).click()
  await address.fill('me@nile.example')
  await drawer.getByLabel('SENDER NAME (OPTIONAL)').click()
  await expect(imap).toHaveValue('mail.nile.example')

  // typed servers stay when the address is corrected
  await imap.fill('in.nile.example')
  await address.fill('mine@nile.example')
  await drawer.getByLabel('PASSWORD OR APP PASSWORD').fill('first')
  await expect(imap).toHaveValue('in.nile.example')

  // a password typed while the test runs was not tested
  await check.click()
  await expect.poll(() => held).toBe(true)
  await drawer.getByLabel('PASSWORD OR APP PASSWORD').fill('second')
  go = true
  await expect(check).toBeEnabled()
  await expect(save).toBeDisabled()
  await check.click()
  await expect(drawer.getByText('Reading mail (IMAP) works')).toBeVisible()
  await expect(save).toBeEnabled()
  await drawer.getByRole('button', { name: 'CANCEL' }).click()

  // no answer is not the same as no mailbox
  screenSql(`insert into public.user_mailboxes (user_id, organization_id, email_address, provider, sync_status, is_active)
    select u.id, u.tenant_id, 'mine@nile.example', 'imap', 'pending', true from public.users u
      join auth.users a on a.id = u.id where a.email = 'manager@example.com'`)
  await page.goto(addr('/settings?open=e-mail'))
  await expect(main.getByRole('button', { name: 'Expand', exact: true }).first()).toBeVisible()
  await main.getByText('MY EMAIL · PERSONAL INBOX').click()
  const mine = main.locator('#personal')
  await expect(mine.getByText('mine@nile.example')).toBeVisible()
  await page.route('**/rest/v1/user_mailboxes*', r => r.fulfill({ status: 500, json: { message: 'no answer' } }))
  await page.waitForResponse('**/rest/v1/user_mailboxes*') // the page asks again every 8 seconds during a first sync
  await page.waitForTimeout(300)
  await expect(mine.getByText('mine@nile.example')).toBeVisible()
  screenSql(`delete from public.user_mailboxes where email_address = 'mine@nile.example'`)
})

test('WhatsApp: a phone is linked, stays shown without an answer, and the search tells when nothing matches', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const me = `(select u.id from public.users u join auth.users a on a.id = u.id where a.email = 'manager@example.com')`
  await page.route('**/api/whatsapp/status', r => r.fulfill({ json: { ready: true, number: '4915' } }))
  screenSql(`insert into public.wa_messages (user_id, organization_id, direction, kind, body, status, phone)
    select id, tenant_id, 'in', 'text', 'Photo of the seal', 'received', '201001234567' from public.users where id = ${me}`)
  await signIn(page, 'manager')
  await page.goto(addr('/settings?open=whatsapp'))
  await expect(main.getByRole('button', { name: 'Expand', exact: true }).first()).toBeVisible()
  await main.getByText('MY WHATSAPP', { exact: true }).click()
  await main.getByLabel('MOBILE NUMBER ON WHATSAPP').fill('+20 100 123 4567')
  await main.getByRole('button', { name: 'LINK WHATSAPP' }).click()
  await expect(main.getByText(/^LINK \d{6}$/)).toBeVisible()

  // the message arrives: the screen notices by itself
  screenSql(`insert into public.user_whatsapp (user_id, phone) values (${me}, '201001234567')`)
  await expect(main.getByText('✓ LINKED')).toBeVisible()
  const alert = main.getByLabel(/^A step is ready/)
  await alert.uncheck()
  await expect
    .poll(() => screenSql(`select alerts ->> 'step_ready' from public.user_whatsapp where user_id = ${me}`))
    .toBe('false')

  // a change that is refused asks for the state again; without an answer the phone stays shown
  await page.route('**/rpc/fn_wa_set_alerts*', r => r.fulfill({ status: 400, json: { message: 'Not now' } }))
  await page.route('**/rest/v1/user_whatsapp*', r => r.fulfill({ status: 500, json: { message: 'no answer' } }))
  const asked = page.waitForResponse('**/rest/v1/user_whatsapp*')
  await alert.click()
  await asked
  await page.waitForTimeout(300)
  await expect(main.getByText('✓ LINKED')).toBeVisible()
  await expect(alert).not.toBeChecked()

  await page.goto(addr('/whatsapp'))
  await expect(main.getByRole('button', { name: 'Expand', exact: true }).first()).toBeVisible()
  await main.getByPlaceholder('Search…').fill('nothing like this')
  await main.getByText(/WHATSAPP MESSAGES · \d+$/).click()
  await expect(main.getByText('NOTHING MATCHES')).toBeVisible()
})

test('WHATSAPP SETUP: keys that Meta refuses are not saved, and after saving the webhook values are shown', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const setup = {
    phone_id: null,
    account_id: null,
    verify_token: null as string | null,
    webhook: 'https://x.example/hook',
  }
  let ready = false
  await page.route('**/api/whatsapp/status', r => r.fulfill({ json: { ready, number: ready ? '4915' : null, setup } }))
  await page.route('**/api/whatsapp/setup', async r => {
    ready = r.request().postDataJSON().token === 'good'
    if (ready) setup.verify_token = 'word-for-meta'
    const checks = [{ key: 'number', ok: ready, ...(ready ? {} : { error: 'Invalid OAuth access token' }) }]
    await r.fulfill({ json: { saved: ready, checks } })
  })
  await signIn(page, 'platform')
  await page.goto(addr('/settings?open=whatsapp'))
  await expect(main.getByRole('button', { name: 'Expand', exact: true }).first()).toBeVisible()
  await main.getByText(/^ByKONSOL WHATSAPP NUMBER/).click()
  const save = main.getByRole('button', { name: 'TEST AND SAVE' })
  await main.getByLabel('PHONE NUMBER ID').fill('12345')
  await main.getByLabel('WHATSAPP BUSINESS ACCOUNT ID').fill('67890')
  await main.getByLabel(/^ACCESS TOKEN/).fill('bad')
  await expect(save).toBeDisabled()
  await main.getByLabel(/^APP SECRET/).fill('secret')
  await save.click()
  await expect(main.getByText('Invalid OAuth access token')).toBeVisible()
  await expect(main.getByLabel('VERIFY TOKEN')).toHaveCount(0)
  await main.getByLabel(/^ACCESS TOKEN/).fill('good')
  await save.click()
  await expect(main.getByLabel('VERIFY TOKEN')).toHaveValue('word-for-meta')
  await expect(main.getByLabel(/^ACCESS TOKEN/)).toHaveValue('')
})

test('WECOM: a manager answers within the limit, names the person and files the conversation on a shipment', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const org = `(select u.tenant_id from public.users u join auth.users a on a.id = u.id where a.email = 'manager@example.com')`
  screenSql(`insert into public.wecom_accounts (open_kfid, name, organization_id, link_url)
    values ('wk-screen', 'Nile on WeChat', ${org}, 'https://work.weixin.qq.com/kfid/screen')`)
  const hello = (id: string, text: string) =>
    screenSql(`select public.fn_wecom_save((select id from public.wecom_accounts where open_kfid = 'wk-screen'),
      jsonb_build_object('msgid', '${id}', 'external_userid', 'wm-screen', 'nickname', 'Li', 'direction', 'in', 'body', '${text}',
        'send_time', extract(epoch from now())::bigint))`)
  hello('scr-1', 'The seal is broken')
  // the server writes the answer down through the same function, then sends it; here nothing goes to WeCom
  await page.route('**/api/wecom/send', async r => {
    const sent = r.request().postDataJSON()
    screenSql(`insert into public.wa_messages (channel, direction, organization_id, wecom_contact_id, body, event, status)
      select 'wecom', 'out', organization_id, id, '${sent.text}', 'reply', 'sent' from public.wecom_contacts where id = '${sent.contact}'`)
    await r.fulfill({ json: { ok: true } })
  })
  await signIn(page, 'manager')
  await page.goto(addr('/wecom'))
  await main.getByText('YOUR WECHAT LINK').click()
  await expect(main.getByRole('img', { name: 'QR code for WeChat' })).toBeVisible()
  await main.getByRole('button', { name: /^Li/ }).click()
  await expect(main.getByText('5 of 5 answers left')).toBeVisible()
  await main.getByLabel('Your answer').fill('好'.repeat(700))
  await expect(main.getByText('This message is too long for WeChat')).toBeVisible()
  await expect(main.getByRole('button', { name: 'SEND', exact: true })).toBeDisabled()
  await main.getByLabel('Your answer').fill('Please send a photo')
  await main.getByRole('button', { name: 'SEND', exact: true }).click()
  await expect(main.getByText('4 of 5 answers left')).toBeVisible()
  await expect(main.getByLabel('Your answer')).toHaveValue('')

  await main.getByRole('button', { name: 'PERSON AND SHIPMENT' }).click()
  await main.getByLabel('NAME', { exact: true }).fill('Li Wei')
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(main.getByRole('button', { name: /^Li Wei/ })).toBeVisible()
  const reference = screenSql(`select reference from public.shipments where tenant_id = ${org} and not is_test limit 1`)
  await main.getByRole('button', { name: 'PERSON AND SHIPMENT' }).click()
  await main.getByLabel('SHIPMENT REFERENCE').fill('NO-SUCH-1')
  await main.getByRole('button', { name: 'FILE ON THIS SHIPMENT' }).click()
  await expect(page.getByText('No shipment has this reference')).toBeVisible()
  await main.getByLabel('SHIPMENT REFERENCE').fill(reference)
  await main.getByRole('button', { name: 'FILE ON THIS SHIPMENT' }).click()
  await main.getByRole('link', { name: reference }).click()
  await expect(main.getByText('WECOM · 2')).toBeVisible()
  screenSql(`delete from public.wecom_accounts where open_kfid = 'wk-screen'`)
})

test('WECOM SETUP: the corp id gives the callback values, keys that WeCom refuses are not saved, then accounts get organizations', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const setup = {
    ...{ corp_id: null as string | null, token: null as string | null, aes_key: null as string | null },
    ...{ relay_url: null, has_relay_key: false, callback_ok_at: null, callback: 'https://x.example/callback' },
  }
  let ready = false
  let chosen: string | null = null
  await page.route('**/api/wecom/status', r => r.fulfill({ json: { ready, setup } }))
  await page.route('**/api/wecom/setup', async r => {
    const f = r.request().postDataJSON()
    if (f.secret === 'bad')
      return r.fulfill({
        status: 400,
        json: { ok: false, error: 'The secret is wrong. Copy it again from the app in WeCom' },
      })
    ready = f.secret === 'good'
    Object.assign(setup, { corp_id: f.corp_id, token: 'word-for-wecom', aes_key: 'A'.repeat(43) })
    await r.fulfill({ json: { ok: true, connected: ready } })
  })
  await page.route('**/api/wecom/accounts', async r => {
    if (r.request().method() === 'POST') chosen = r.request().postDataJSON().organization_id
    const one = { open_kfid: 'wk1', name: 'Nile on WeChat', organization_id: chosen, link_url: null, sync_error: null }
    await r.fulfill({ json: { ok: true, accounts: [one] } })
  })
  await signIn(page, 'platform')
  await page.goto(addr('/settings?open=wecom'))
  await main.getByText(/^WECOM CONNECTION/).click()
  const save = main.getByRole('button', { name: 'TEST AND SAVE' })
  await expect(save).toBeDisabled()
  await main.getByLabel('CORP ID').fill('ww0123456789abcdef')
  await save.click()
  await expect(main.getByLabel('CALLBACK TOKEN')).toHaveValue('word-for-wecom')
  await expect(main.getByText('WeCom has not checked this address yet.')).toBeVisible()
  await main.getByLabel(/^SECRET OF THE APP/).fill('bad')
  await save.click()
  await expect(main.getByText(/^The secret is wrong/)).toBeVisible()
  await expect(main.getByText('ACCOUNTS AND ORGANIZATIONS')).toHaveCount(0)
  await main.getByLabel(/^SECRET OF THE APP/).fill('good')
  await save.click()
  await main.getByText('ACCOUNTS AND ORGANIZATIONS').click()
  await expect(main.getByText('NOT IN USE', { exact: true })).toBeVisible()
  await main.getByLabel('Organization of Nile on WeChat').selectOption({ index: 1 })
  await expect(main.getByText('IN USE', { exact: true })).toBeVisible()
  expect(chosen).toMatch(/^[0-9a-f-]{36}$/)
})

test('external organizations: those waiting for approval are found on any page, and a late answer changes nothing', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const row = (n: number, status = 'approved') => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    partner_code: `C${n}`,
    name: `Listed ${n}`,
    country_code: 'EG',
    is_active: true,
    approval_status: status,
    roles: ['VND'],
  })
  let refuse = false
  await page.route('**/rpc/fn_pv2_list*', async r => {
    if (refuse) return r.fulfill({ status: 400, json: { message: 'Not now' } })
    const after = r.request().postDataJSON().p_after
    const rows = after ? [row(101, 'pending')] : Array.from({ length: 100 }, (_, i) => row(i + 1))
    await r.fulfill({ json: { rows, next: after ? null : 'C100' } })
  })
  await page.route('**/rpc/fn_pv2_counts*', async r => {
    if (refuse) return r.fulfill({ status: 400, json: { message: 'Not now' } })
    const countries = [{ code: 'EG', name: 'Egypt', n: 101 }]
    await r.fulfill({ json: { total: 101, roles: { VND: 101 }, countries, types: {}, pending: 1, review: null } })
  })
  partnerRights()
  await signIn(page, 'manager')
  await page.goto(addr('/external-organizations'))
  await expect(main.getByText('Listed 1', { exact: true })).toBeVisible()
  await main.getByRole('button', { name: /^WAITING FOR APPROVAL/i }).click()
  await expect.soft(main.getByText('Listed 101', { exact: true })).toBeVisible()
  await main.getByRole('button', { name: /^WAITING FOR APPROVAL/i }).click()

  // without an answer the chosen country stays, and the screen does not say that there is nothing
  const country = main.getByLabel('Country', { exact: true }).first()
  await country.selectOption('EG')
  await expect(main.getByText('Listed 1', { exact: true })).toBeVisible()
  refuse = true
  await main.getByRole('button', { name: /^VENDOR/i }).click()
  await expect.soft(main.getByRole('button', { name: 'TRY AGAIN' })).toBeVisible()
  await expect.soft(country).toHaveValue('EG')
  refuse = false
  if (await main.getByRole('button', { name: 'TRY AGAIN' }).isVisible())
    await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(main.getByText('Listed 1', { exact: true })).toBeVisible()
  await page.unroute('**/rpc/fn_pv2_list*')
  await page.unroute('**/rpc/fn_pv2_counts*')

  // the answer for a tax ID that was corrected meanwhile does not count
  let go = false
  let held = false
  await page.route('**/rpc/fn_org_lookup_by_identifier*', async r => {
    if (r.request().postDataJSON().p_value !== '700-111-222') return r.fulfill({ json: [] })
    held = true
    while (!go) await new Promise(next => setTimeout(next, 50))
    await r.fulfill({ json: [{ org_id: row(1).id, name: 'Somebody Else', is_tenant: false }] })
  })
  await main.getByRole('button', { name: 'ADD EXTERNAL ORGANIZATION' }).click()
  const drawer = page.getByRole('dialog')
  const tax = drawer.getByLabel(/^tax id/i)
  const name = drawer.getByLabel(/^legal name/i)
  await tax.fill('700-111-222')
  await expect.poll(() => held).toBe(true)
  await tax.fill('700-111-333')
  const late = page.waitForResponse('**/rpc/fn_org_lookup_by_identifier*')
  go = true
  await late
  await page.waitForTimeout(700)
  await expect.soft(name).toHaveValue('')
  // the name that came with a tax ID goes with it
  await tax.fill('700-111-222')
  await expect(name).toHaveValue('Somebody Else')
  await tax.fill('700-111-333')
  await expect.soft(name).toHaveValue('')
  await name.fill('Late Answer Trading')
  await drawer.getByLabel('MAINLAND OR ZONE').selectOption('DOMESTIC')
  await drawer.getByRole('button', { name: /^save$/i }).click()
  await expect(page.getByRole('dialog').getByText('Late Answer Trading').first()).toBeVisible()
})

test('the legal registry page: no answer is told and can be asked again, and a question is asked once', async ({
  page,
}) => {
  addPerson('jurist', 'super_admin', 'platform')
  const main = page.getByRole('main')
  const refuse = (r: Route) => r.fulfill({ status: 400, json: { message: 'Not now' } })
  await signIn(page, 'jurist')
  await page.route('**/rpc/fn_lex_dashboard*', refuse)
  await page.goto(addr('/platform/learning/legal'))
  const again = main.getByRole('button', { name: 'TRY AGAIN' })
  await expect.soft(again).toBeVisible()
  await page.unroute('**/rpc/fn_lex_dashboard*')
  if (await again.isVisible()) await again.click()
  else await page.reload()

  const unfold = (title: RegExp | string, inside: Locator) =>
    expect(async () => {
      if (!(await inside.isVisible())) await main.getByText(title).first().click()
      await expect(inside).toBeVisible({ timeout: 500 })
    }).toPass()

  // terms that could not be read are not the same as no terms
  const show = main.getByRole('button', { name: 'SHOW', exact: true })
  await unfold(/^GLOSSARY · \d+$/, main.getByText('PRESS SHOW TO LOAD THE TERMS'))
  await page.route('**/rpc/fn_lex_glossary*', refuse)
  await show.click()
  await expect.soft(page.getByText('Not now').first()).toBeVisible()
  await expect.soft(main.getByText('NO TERMS YET')).toHaveCount(0)
  await page.unroute('**/rpc/fn_lex_glossary*')
  await show.click()
  await expect(main.getByText('NO TERMS YET')).toBeVisible()

  const ask = main.getByPlaceholder(/^Ask the researcher/)
  await unfold('OPEN QUESTIONS', ask)
  await page.route('**/rpc/fn_lex_question_add*', async r => {
    await new Promise(next => setTimeout(next, 600))
    await r.continue()
  })
  await ask.fill('Which ports accept form 4?')
  const add = main.getByRole('button', { name: 'ADD', exact: true })
  await add.click()
  await expect.soft(add).toBeDisabled({ timeout: 300 })
  await ask.fill('And the next one?')
  await expect(main.getByText('Which ports accept form 4?')).toBeVisible()
  await expect.soft(ask).toHaveValue('And the next one?')
  expect(screenSql(`select count(*) from public.lex_questions where question like 'Which ports%'`)).toBe('1')
})

test('the legal registry page: the newest search counts, and an instrument that cannot be read says so', async ({
  page,
}) => {
  addPerson('legal_reader', 'super_admin', 'platform')
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const row = (id: string) => ({
    ...{ inst_id: id, title_en: `Title of ${id}`, title_ar: null, title_fr: null, status: 'in_force', depth: 1 },
    ...{ domain_tags: [], coverage: 'none', source_tier: 1, confidence: 'high', verified_at: null, source_url: null },
  })
  let release = () => {}
  const held = new Promise<void>(done => (release = done))
  await page.route('**/rpc/fn_lex_search', async r => {
    const q = r.request().postDataJSON().p_q
    if (q === 'slow') await held
    if (q === 'lost') return r.fulfill({ status: 400, json: { message: 'Not now' } })
    return r.fulfill({ json: { total: 1, rows: [row(q ? `LAW-${q}` : 'LAW-1')] } })
  })
  let refuse = true
  await page.route('**/rpc/fn_lex_instrument', r =>
    refuse
      ? r.fulfill({ status: 400, json: { message: 'No answer yet' } })
      : r.fulfill({ json: { current: row('LAW-new'), changes: [], history: [] } }),
  )
  await signIn(page, 'legal_reader')
  await page.goto(addr('/platform/learning/legal'))
  const search = main.getByPlaceholder(/^Number, id or title/)
  await expect(async () => {
    if (!(await search.isVisible())) await main.getByText('REGISTRY', { exact: true }).click()
    await expect(search).toBeVisible({ timeout: 500 })
  }).toPass()
  await expect(main.getByText('Any status')).toBeAttached()
  const slow = page.waitForRequest(r => r.url().includes('fn_lex_search') && r.postDataJSON().p_q === 'slow')
  await search.fill('slow')
  await slow
  await search.fill('new')
  await expect(main.getByText('Title of LAW-new')).toBeVisible()
  const late = page.waitForResponse('**/rpc/fn_lex_search')
  release()
  await late
  await page.waitForTimeout(300)
  await expect(main.getByText('Title of LAW-new')).toBeVisible()

  await search.fill('lost')
  await expect(main.getByText('Not now')).toBeVisible()
  await expect(main.getByText('NO INSTRUMENTS MATCH')).toHaveCount(0)
  await search.fill('new')
  await main.getByText('Title of LAW-new').click()
  await expect(drawer.getByText('No answer yet')).toBeVisible()
  refuse = false
  await drawer.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(drawer.getByText('Title of LAW-new')).toBeVisible()
})

test('the type of an organization, the AI key and the recovery e-mail say when they cannot be read', async ({
  page,
}) => {
  addPerson('asker', 'super_admin', 'platform')
  await signIn(page, 'asker')
  const main = page.getByRole('main')
  const again = main.getByRole('button', { name: 'TRY AGAIN' })
  /** The first answer is a refusal; asked again it comes, and then the page shows this */
  const lost = async (rpc: string, address: string, then: Locator, opens = async () => {}) => {
    await page.route(`**/rpc/${rpc}`, r => r.fulfill({ status: 400, json: { message: 'Not now' } }))
    await page.goto(addr(address))
    await opens()
    await expect(main.getByText('Not now')).toBeVisible()
    await page.unroute(`**/rpc/${rpc}`)
    await again.click()
    await expect(main.getByText('Not now')).toHaveCount(0)
    await expect(then).toBeVisible()
  }
  await lost('fn_flow_ai_status', '/platform/learning', main.getByText(/^AI KEY · /))
  await lost('fn_recovery_mine', '/profile', main.getByText('RECOVERY E-MAIL'))
  await lost('fn_org_type_of', '/platform/organizations', main.getByText('ORGANIZATION TYPE'), async () => {
    await page.getByRole('button', { name: 'EXPAND', exact: true }).click()
    await page.getByRole('button', { name: /Delta Mills/ }).click()
  })
})

test('the legal registry page: sources, search words, links and messages are added, changed and stopped', async ({
  page,
}) => {
  addPerson('legal_clerk', 'super_admin', 'platform')
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const no = (r: Route) => r.fulfill({ status: 400, json: { message: 'Not now' } })
  const refused = async (rpc: string, press: () => Promise<void>) => {
    await page.route(`**/rpc/${rpc}`, no, { times: 1 })
    await press()
    await expect(page.getByText('✗ Not now')).toBeVisible()
  }
  await signIn(page, 'legal_clerk')
  await page.goto(addr('/platform/learning/legal'))
  const unfold = (title: RegExp | string, inside: Locator) =>
    expect(async () => {
      if (!(await inside.isVisible())) await main.getByText(title).first().click()
      await expect(inside).toBeVisible({ timeout: 500 })
    }).toPass()

  // a site to watch
  await unfold(/^WATCHED SOURCES/, main.getByRole('button', { name: '+ ADD SOURCE' }))
  await main.getByRole('button', { name: '+ ADD SOURCE' }).click()
  await drawer.getByRole('textbox', { name: /^Name/ }).fill('Harbour office')
  await drawer.getByRole('textbox', { name: /^Link/ }).fill('https://harbour.example.com/')
  await drawer.getByLabel('How reliable is it?').selectOption('D')
  await expect(drawer.getByText(/^Tier D content is kept only as unconfirmed/)).toBeVisible()
  await drawer.getByLabel('How often to check').selectOption('daily')
  await drawer.getByLabel('English').check()
  await drawer.getByLabel('Arabic').uncheck()
  const add = () => drawer.getByRole('button', { name: 'ADD SOURCE' }).click()
  await refused('fn_lex_source_save', add)
  await add()
  await expect(drawer).toHaveCount(0)
  const source = main.getByRole('row').filter({ hasText: 'Harbour office' })
  await expect(source).toContainText('daily')
  await source.getByRole('button', { name: 'EDIT', exact: true }).click()
  await drawer.getByLabel('What to look for there (optional)').fill('Circulars')
  await drawer.getByRole('button', { name: 'SAVE SOURCE' }).click()
  await expect(source).toContainText('Circulars')
  await refused('fn_lex_source_save', () => source.getByRole('button', { name: 'STOP' }).click())
  await source.getByRole('button', { name: 'STOP' }).click()
  await expect(source.getByRole('button', { name: 'WATCH' })).toBeVisible()
  expect(
    screenSql(
      `select tier || ' ' || cadence || ' ' || active || ' ' || notes from public.lex_sources where name = 'Harbour office'`,
    ),
  ).toBe('D daily false Circulars')

  // words to search with
  const words = main.getByPlaceholder(/قرار وزير|pre-arrival/)
  await unfold(/^SEARCH QUERIES/, words)
  await main.getByRole('combobox').filter({ hasText: 'Arabic' }).last().selectOption('en')
  await words.fill('Harbour fees decree')
  await refused('fn_lex_query_save', () => words.press('Enter'))
  await words.press('Enter')
  const query = main.getByText('Harbour fees decree').locator('..')
  await query.getByRole('button', { name: 'EDIT', exact: true }).click()
  const edited = main.locator('input[dir="auto"]')
  await edited.fill('Harbour dues decree')
  await edited.press('Enter')
  const changed = main.getByText('Harbour dues decree').locator('..')
  await changed.getByRole('button', { name: 'STOP' }).click()
  await expect(changed.getByRole('button', { name: 'USE AGAIN' })).toBeVisible()

  // links to read, and a message with a paper
  await main
    .getByLabel('Links for the engine to read, one per line')
    .fill('https://a.example.com/1\nhttps://a.example.com/2')
  await refused('fn_lex_links_add', () => main.getByRole('button', { name: 'SEND 2 LINKS' }).click())
  await main.getByRole('button', { name: 'SEND 2 LINKS' }).click()
  await expect(page.getByText('✓ 2 links sent — read on the next run')).toBeVisible()

  const message = main.getByPlaceholder('Paste text here (any language)')
  await unfold('LEGAL INBOX', message)
  await message.fill('The harbour closes on Friday')
  await main.getByPlaceholder('Short title (optional)').fill('Harbour closes')
  const send = main.getByRole('button', { name: 'ADD TO INBOX' })
  await refused('fn_lex_inbox_add', () => send.click())
  await expect(message).toHaveValue('The harbour closes on Friday')
  await send.click()
  await expect(message).toHaveValue('')
  expect(screenSql(`select kind || ' ' || content from public.lex_inbox where title = 'Harbour closes'`)).toBe(
    'signal The harbour closes on Friday',
  )
})

test('a shipment is shared: an organization is added, starts its own process, and messages that cannot be read are told', async ({
  page,
}) => {
  // a shipment of its own, with a message on it
  const shipment = screenSql(`set session_replication_role = replica;
    insert into public.shipments select (jsonb_populate_record(null::public.shipments, to_jsonb(s) ||
      '{"id": "00000000-0000-4000-8000-00000000abcd", "reference": "SHARE-1"}')).* from public.shipments s
      join public.users u on u.tenant_id = s.tenant_id where u.username = 'manager' order by s.id limit 1;
    insert into public.shipment_parties (shipment_id, organization_id, role, run_id)
      select id, tenant_id, 'owner', id from public.shipments where reference = 'SHARE-1' on conflict do nothing;
    insert into public.wa_messages (organization_id, shipment_id, direction, kind, body, status, phone, media_name, media_path)
      select tenant_id, id, 'in', 'image', 'Seal is broken', 'received', '201001234567', 'seal.jpg', 'x/seal.jpg'
        from public.shipments where reference = 'SHARE-1';
    insert into public.templates select (jsonb_populate_record(t, jsonb_build_object('id', gen_random_uuid(), 'name', 'Process of Delta',
      'tenant_id', (select tenant_id from public.users where username = 'delta_manager')))).* from public.templates t
      join public.shipments s on s.template_id = t.id where s.reference = 'SHARE-1';
    select id from public.shipments where reference = 'SHARE-1'`)
  const main = page.getByRole('main')
  const card = main.getByText('SHARED SHIPMENT', { exact: true })
  const add = main.getByRole('button', { name: 'ADD ORGANIZATION' })
  // the server sends the card with the page: a click before the page is ready for clicks would be lost
  const unfold = async () => {
    await page.waitForLoadState('networkidle')
    await card.click()
  }
  let refuse = true
  await page.route('**/rest/v1/wa_messages*', r =>
    refuse ? r.fulfill({ status: 500, json: { message: 'Messages not known now' } }) : r.continue(),
  )
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${shipment}`))

  // messages of the shipment: not read is not the same as none
  await expect(main.getByText('Messages not known now')).toBeVisible()
  refuse = false
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  await main.getByText('WHATSAPP · 1').click()
  await expect(main.getByText('Seal is broken')).toBeVisible()
  await page.route('**/storage/v1/object/sign/**', r => r.fulfill({ status: 400, json: { message: 'File is gone' } }))
  await main.getByRole('button', { name: /seal\.jpg/ }).click()
  await expect(page.getByText('File is gone')).toBeVisible()

  // another organization joins; the card then says that it could not be read again
  await unfold()
  await expect(add).toBeDisabled()
  await main.getByRole('combobox').filter({ hasText: 'Add a Portal Customer' }).selectOption({ label: 'Delta Mills' })
  await page.route('**/rpc/fn_shipment_shared', r => r.fulfill({ status: 500, json: { message: 'Not known now' } }), {
    times: 1,
  })
  await add.click()
  await expect(main.getByText('Not known now')).toBeVisible()
  await page.reload()
  await unfold()
  await expect(main.getByText('NOT STARTED', { exact: true })).toBeVisible()

  // that organization sees only the shared part, and starts its own process
  await page.context().clearCookies()
  await signIn(page, 'delta_manager')
  await page.goto(addr(`/shipments/${shipment}`))
  await expect(main.getByText('SHARED BY NILE FOODS')).toBeVisible()
  await expect(main.getByText('Seal is broken')).toHaveCount(0)
  await unfold()
  await main.getByRole('combobox').selectOption('LOU')
  await main.getByRole('button', { name: 'START OUR PROCESS' }).click()
  await expect(main.getByText('Unknown process LOU')).toBeVisible()
  await main
    .getByRole('combobox')
    .selectOption(
      screenSql(
        `select m.code from public.shipments s join public.modules m on m.id = s.module_id where s.reference = 'SHARE-1'`,
      ),
    )
  await main.getByRole('button', { name: 'START OUR PROCESS' }).click()
  await expect(page).not.toHaveURL(new RegExp(shipment))
  await expect(main.getByText('SHARE-1').first()).toBeVisible()
  await page.goto(addr(`/shipments/${shipment}`))
  await unfold()
  await expect(main.getByRole('link', { name: 'OPEN OUR STEPS' })).toBeVisible()
  await page.goto(addr('/shipments/no-such-shipment'))
  await expect(page.getByText(/404|not found/i).first()).toBeVisible()
})

test('the documents of a shipment: shown on its page and printed one by one', async ({ page }) => {
  const id = screenSql(`select id from public.shipments where reference = 'SHIP-3'`)
  screenSql(`insert into ops.commercial_invoice (id, tenant_id, direction, invoice_no, invoice_date, currency, shipment_id)
      select 'c0000000-0000-4000-8000-000000000391', tenant_id, 'SALE', 'PRINT-1', '2026-12-11', 'USD', id from public.shipments where id = '${id}';
    insert into ops.commercial_invoice_line (invoice_id, tenant_id, line_no, description, quantity, uom, unit_price, line_value)
      select id, tenant_id, 1, 'Fig jam', 10, 'KG', 2.5, 25 from ops.commercial_invoice where invoice_no = 'PRINT-1'`)
  const main = page.getByRole('main')
  await page.context().addInitScript(() => void (window.print = () => {}))
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${id}?tab=DOCUMENTS`))
  await page.waitForLoadState('networkidle')
  await main.getByText('SHIPMENT DOCUMENTS').click()
  await main.getByRole('button', { name: 'SHOW', exact: true }).first().click()
  await expect(main.locator('tr', { hasText: 'Fig jam' }).first()).toContainText('25.00')
  const [paper] = await Promise.all([
    page.waitForEvent('popup'),
    main.getByRole('button', { name: 'PRINT', exact: true }).first().click(),
  ])
  await expect(paper.getByRole('heading', { name: 'Commercial Invoice' })).toBeVisible()
  await expect(paper.locator('tr', { hasText: 'Fig jam' }).last()).toContainText('25.00')
  await expect(paper.locator('.doc button')).toHaveCount(0)
})

test('the e-mails of a shipment: no answer is not the same as no e-mails, and the newest search counts', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const thread = (n: number, subject: string) => ({
    id: id(n),
    subject,
    from_address: 'port@example.com',
    last_message_at: '2026-01-01T10:00:00Z',
    message_count: 1,
    user_mailbox_id: null,
    is_read: true,
  })
  const links = [{ id: id(90), thread_id: id(1), linked_at: '2026-01-01T10:00:00Z' }]
  let silent = false
  let slowDone = false
  await page.route('**/rest/v1/shipment_email_links*', r =>
    silent ? r.fulfill({ status: 500, json: { message: 'no answer' } }) : r.fulfill({ json: links }),
  )
  await page.route('**/rest/v1/email_threads*', async r => {
    const url = decodeURIComponent(r.request().url())
    if (url.includes('id=in.')) return r.fulfill({ json: [thread(1, 'Gate pass'), thread(2, 'Seal photo')] })
    if (!url.includes('slow')) return r.fulfill({ json: [thread(2, 'Seal photo')] })
    await new Promise(next => setTimeout(next, 1200))
    await r.fulfill({ json: [thread(3, 'Old answer')] })
    slowDone = true
  })
  await page.route('**/rpc/fn_email_link_shipments*', r => r.fulfill({ json: 1 }))
  const shipment = screenSql(
    `select s.id from public.shipments s join public.users u on u.tenant_id = s.tenant_id where u.username = 'manager' order by s.id limit 1`,
  )
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${shipment}?tab=DOCUMENTS`))
  const gate = main.getByRole('link', { name: 'Gate pass' })
  await expect(async () => {
    if (!(await gate.isVisible())) await main.getByText('EMAILS', { exact: true }).click()
    await expect(gate).toBeVisible({ timeout: 500 })
  }).toPass()

  // the answer of an earlier search comes late
  await main.getByRole('button', { name: '+ Link another email' }).click()
  const search = main.getByPlaceholder('Search your emails by subject or sender')
  const slow = page.waitForRequest(r => r.url().includes('slow'))
  await search.fill('slow')
  await slow
  await search.fill('seal')
  await expect.poll(() => slowDone).toBe(true)
  await page.waitForTimeout(200)
  await expect.soft(main.getByRole('button', { name: /^Old answer/ })).toHaveCount(0)
  await search.fill('sea')
  await page.waitForTimeout(400)

  // linked, but the card gets no answer: what was there stays
  silent = true
  await main.getByRole('button', { name: /^Seal photo/ }).click()
  await expect(page.getByText(/^✓ Linked\. Every earlier/)).toBeVisible()
  await expect.soft(main.getByRole('button', { name: /^Try again$/i })).toBeVisible()
  await expect.soft(gate).toBeVisible()
  silent = false
  links.push({ id: id(91), thread_id: id(2), linked_at: '2026-01-01T10:00:00Z' })
  const again = main.getByRole('button', { name: /^Try again$/i })
  if (await again.isVisible()) await again.click()
  await expect(main.getByRole('link', { name: 'Seal photo' })).toBeVisible()
})

test('the workflow run of a shipment stays shown without an answer, and the newest answer counts', async ({ page }) => {
  const main = page.getByRole('main')
  const at = '2026-01-01T10:00:00Z'
  let answer: 'none' | 'ok' | 'late' = 'none'
  let status = 'RUNNING'
  let lateAsked = false
  let lateDone = false
  const none = (r: Route) => r.fulfill({ status: 500, json: { message: 'no answer' } })
  await page.route('**/rest/v1/shipments?*flow_status*', async r => {
    if (answer === 'none') return none(r)
    const mine = answer
    if (mine === 'late') lateAsked = true
    const json = { flow_status: status, flow_version: 1, template_id: 't', trigger_type: 'FORM', started_at: at }
    if (mine === 'late') await new Promise(next => setTimeout(next, 1500))
    await r.fulfill({ json })
    if (mine === 'late') lateDone = true
  })
  await page.route('**/rest/v1/workflow_nodes*', r =>
    r.fulfill({ json: [{ id: 'n1', kind: 'TIMER', label: 'Wait for the gate', step_id: null }] }),
  )
  let boxes = true
  await page.route('**/rest/v1/shipment_flow*', r =>
    boxes ? r.fulfill({ json: [{ node_id: 'n1', status: 'ACTIVE', entered_at: at, attempts: 0, seq: 1 }] }) : none(r),
  )
  await page.route('**/rest/v1/workflow_events*', r =>
    r.fulfill({ json: [{ id: 1, node_id: 'n1', kind: 'ENTERED', actor: null, detail: null, at }] }),
  )
  await page.route('**/rpc/fn_run_pause*', r => r.fulfill({ json: null }))
  const shipment = screenSql(
    `select s.id from public.shipments s join public.users u on u.tenant_id = s.tenant_id where u.username = 'manager' order by s.id limit 1`,
  )
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${shipment}`))
  const again = main.getByRole('button', { name: 'TRY AGAIN', exact: true })
  const panel = main.getByText(/^WORKFLOW RUN/)
  const boxName = main.getByText('Wait for the gate', { exact: true }).first()
  await expect.soft(panel).toBeVisible()
  if (await panel.isVisible())
    await expect(async () => {
      if (!(await again.isVisible())) await panel.click()
      await expect(again).toBeVisible({ timeout: 500 })
    }).toPass()
  answer = 'ok'
  if (await again.isVisible()) await again.click()
  else await page.reload()
  await expect(async () => {
    if (!(await boxName.isVisible())) await panel.click()
    await expect(boxName).toBeVisible({ timeout: 500 })
  }).toPass()

  // the first answer after PAUSE comes late and still says RUNNING; the second one is newer
  const pause = main.getByRole('button', { name: '❚❚ PAUSE' })
  answer = 'late'
  await pause.click()
  await expect.poll(() => lateAsked).toBe(true)
  answer = 'ok'
  status = 'PAUSED'
  await pause.click()
  const resume = main.getByRole('button', { name: '▶ RESUME' })
  await expect(resume).toBeVisible()
  await expect.poll(() => lateDone).toBe(true)
  await page.waitForTimeout(300)
  await expect.soft(resume).toBeVisible()

  // boxes that cannot be read are not the same as nothing has run
  boxes = false
  status = 'RUNNING'
  await page.route('**/rpc/fn_run_resume*', r => r.fulfill({ json: null }))
  if (await resume.isVisible()) await resume.click()
  else await pause.click()
  await expect.soft(again).toBeVisible()
  await expect.soft(main.getByText('NOTHING HAS RUN YET')).toHaveCount(0)
  await expect.soft(boxName).toBeVisible()
})

test('the form of a step: every kind of field, files, a lookup, and what is typed stays', async ({ page, browser }) => {
  const uuid = (k: string) => screenSql(`select md5('step form ${k}')::uuid`)
  const [template, phase, step, shipment, mine] = ['template', 'phase', 'step', 'shipment', 'mine'].map(uuid)
  const field = (key: string, label: string, type: string, at: number, options = {}, needed = false) =>
    `('${step}', t.id('NILE'), '${key}', '${label}', '${type}', ${at}, '${JSON.stringify(options)}', ${needed})`
  screenSql(`insert into public.templates (id, tenant_id, module_id, name) values ('${template}', t.id('NILE'), t.id('module'), 'Weighing');
    insert into public.phases (id, template_id, tenant_id, name, position) values ('${phase}', '${template}', t.id('NILE'), 'Main', 1);
    insert into public.steps (id, phase_id, tenant_id, name, position) values ('${step}', '${phase}', t.id('NILE'), 'Weigh the goods', 1);
    insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, position, options, is_required) values
      ${field('boxes', 'Boxes', 'NUMBER', 1, {}, true)}, ${field('seal', 'Seal number', 'LARGE_NUMBER', 2)},
      ${field('cost', 'Cost', 'CURRENCY', 3, { currency: 'USD' })}, ${field('fine', 'In good order', 'YES_NO', 4)},
      ${field('page', 'Tracking page', 'HYPERLINK', 5)}, ${field('papers', 'Papers', 'ATTACHMENT', 6, { maxFiles: 2 })},
      ${field('port', 'Port', 'MASTER_DATA', 7, { table: 'TSTP', value: 'CODE', show: ['NAME'], fill: [{ col: 'NAME', field: 'place' }] })},
      ${field('place', 'Place', 'TEXT', 8)}, ${field('double', 'Double', 'CALCULATED', 9, { expr: '[boxes] * 2' })};
    insert into public.shipments (id, tenant_id, module_id, template_id, reference) values
      ('${shipment}', t.id('NILE'), t.id('module'), '${template}', 'WEIGH-1');
    insert into public.shipment_steps (id, shipment_id, tenant_id, step_id, status)
      select '${mine}', '${shipment}', t.id('NILE'), '${step}', 'PENDING' on conflict (shipment_id, step_id)
      do update set id = excluded.id, status = 'PENDING';
    insert into public.step_assignments (step_id, tenant_id, department_id)
      select '${step}', t.id('NILE'), id from public.departments where organization_id = t.id('NILE') and name = 'Purchasing'`)
  await signIn(page, 'purchaser')
  await page.route('**/rpc/fn_step_form*', r => r.fulfill({ status: 500, json: { message: 'Down' } }))
  await page.goto(addr(`/portal/${mine}`))
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible()
  await expect(page.getByText(/MARK IT COMPLETED/)).toHaveCount(0) // unreadable is not "this step has no form"
  await page.unroute('**/rpc/fn_step_form*')
  const main = page.getByRole('main')
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  await main.getByRole('button', { name: 'EXPAND', exact: true }).click()
  await main.getByText('FORM', { exact: true }).click()

  await main.getByRole('button', { name: 'SUBMIT RECORD' }).click()
  await says('Required: Boxes')
  await main.getByLabel('Boxes', { exact: true }).fill('12')
  await expect(main.getByText('24', { exact: true })).toBeVisible()
  await main.getByLabel('Seal number').fill('12a-34')
  await expect(main.getByLabel('Seal number')).toHaveValue('1234')
  await main.getByLabel('Cost amount').fill('9.5')
  await main.getByRole('combobox').filter({ hasText: 'Yes' }).last().selectOption('YES')
  await main.getByLabel('Tracking page').fill('track.example.com')

  // the step is started while the form is half filled in
  await main.getByRole('button', { name: 'START', exact: true }).click()
  await says('Status updated')
  await expect(main.getByRole('button', { name: 'START', exact: true })).toHaveCount(0)
  await expect(main.getByLabel('Boxes', { exact: true })).toHaveValue('12')

  // files: one more than there is room for, one that is refused, one taken away
  await page.route('**/storage/v1/object/**', r => {
    const url = r.request().url()
    if (url.includes('/sign/')) return r.fulfill({ status: 404, json: { message: 'Object not found' } })
    // the address also has a random id of 0-9 and a-f, in which the letters "bad" can stand
    return url.endsWith('-bad.txt')
      ? r.fulfill({ status: 400, json: { message: 'Not this kind' } })
      : r.fulfill({ json: { Key: 'x' } })
  })
  const file = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name) })
  const files = main.locator('input[type=file]')
  await files.setInputFiles([file('one.txt'), file('two.txt'), file('three.txt')])
  await says('Up to 2 files')
  await expect(main.getByRole('button', { name: /three.txt/ })).toHaveCount(0)
  await main.getByRole('button', { name: 'Remove two.txt' }).click()
  await files.setInputFiles([file('bad.txt')])
  await says('Not this kind')
  await main.getByRole('button', { name: '⎘ one.txt' }).click()
  await says('Object not found')

  // the answer to the first letters comes late: Enter does not choose from it
  const ports = [
    { row_key: 'ALY', data: { CODE: 'ALY', NAME: 'Alexandria' } },
    { row_key: 'PSD', data: { CODE: 'PSD', NAME: 'Port Said' } },
  ]
  await page.route('**/rpc/mdx_lookup*', async r => {
    const { p_code, p_q, p_key } = r.request().postDataJSON()
    if (p_code !== 'TSTP') return r.fulfill({ json: [] })
    if (p_q === 'x') return r.fulfill({ status: 500, json: { message: 'Down' } })
    if (p_q === 'port') await new Promise(done => setTimeout(done, 700))
    const text = String(p_key ?? p_q ?? '').toLowerCase()
    return r.fulfill({ json: ports.filter(x => JSON.stringify(x).toLowerCase().includes(text)) })
  })
  const search = main.getByLabel('Search', { exact: true })
  await search.fill('x')
  await expect(main.getByRole('listbox').getByRole('alert')).toBeVisible()
  await search.fill('')
  await expect(main.getByRole('listbox').getByRole('option')).toHaveCount(2)
  await search.fill('port')
  await search.press('Enter')
  await expect(main.getByLabel('Place')).toHaveValue('')
  await expect(main.getByRole('listbox').getByRole('option')).toHaveCount(1)
  await search.press('Enter')
  await expect(main.getByLabel('Place')).toHaveValue('Port Said')

  await main.getByRole('button', { name: 'SUBMIT RECORD' }).click()
  await says('Record submitted')
  await expect(main.getByLabel('Boxes', { exact: true })).toHaveValue('')
  const saved = JSON.parse(screenSql(`select data from public.form_records where shipment_step_id = '${mine}'`))
  expect(saved).toMatchObject({
    boxes: 12,
    seal: '1234',
    cost: 9.5,
    cost__cur: 'USD',
    fine: true,
    port: 'PSD',
    double: 24,
  })
  expect(saved.page).toBe('https://track.example.com')
  expect(saved.papers).toHaveLength(1)

  // a colleague whose department does not do this step looks at it and changes nothing
  const other = await (await browser.newContext()).newPage()
  await signIn(other, 'seller')
  await other.goto(addr(`/portal/${mine}`))
  await other.getByRole('main').getByText('FORM', { exact: true }).click()
  await expect(other.getByText(/^VIEW ONLY/)).toBeVisible()
  await expect(other.getByRole('main').getByRole('combobox').first()).toBeDisabled()
  await expect(other.getByRole('main').getByRole('combobox').last()).toBeDisabled()
  await other.context().close()
})

test('an external organization keeps its branches, departments and people at a customer', async ({ page }) => {
  page.on('dialog', d => d.accept())
  const table = (code: string, title: string, at: number, names: string) => {
    const cols = names.split(' ').map(n => ({ n, t: n === 'ACTIVE' ? 'yesno' : 'text' }))
    const own = `{"lm":"O","int":"R","ext":"O"}`
    // one at a time: each list gets its own table in the database first
    screenSql(`insert into public.mdx_tables (code, title, grp, kind, cols, key_cols, source, access, position) values
      ('${code}', '${title}', 'Custom', 'Master', '${JSON.stringify(cols)}', '{${cols[0].n}}', 'mdm', '${own}', ${at})`)
  }
  table('PRB', 'Branches', 1, 'BRN_CODE PRT_CODE PRT_NAME CNT_CODE BTY_CODE BRN_NAME LOC_CODE UNL_CODE CITY ACTIVE')
  table('PDP', 'Departments', 2, 'PDP_CODE PRT_CODE PRT_NAME CNT_CODE BRN_CODE BRN_NAME PDP_NAME ACTIVE')
  table('PUS', 'People', 3, 'PUS_CODE PRT_CODE PRT_NAME CNT_CODE BRN_CODE BRN_NAME PDP_CODE FULL_NAME ACTIVE')
  addPerson('vendor_admin', 'stakeholder_admin', 'manager')
  screenSql(`set session_replication_role = replica; update public.users set tenant_id =
    (select organization_id from core.organizations where legal_name_en = 'Fresh Vendor') where username = 'vendor_admin'`)
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const row = (text: string) => main.locator('tbody tr', { hasText: text })
  const says = (text: string | RegExp) => expect(page.getByText(text).last()).toBeVisible()
  const save = async () => drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  const add = async (what: string) => main.getByRole('button', { name: `+ ADD ${what}`, exact: true }).click()

  // what cannot be read is not "nobody has linked you"
  await page.route('**/rpc/fn_partner_my_customers*', r => r.fulfill({ status: 500, json: { message: 'Down' } }))
  await signIn(page, 'vendor_admin')
  await page.goto(addr('/external-organization-data'))
  await expect(main.getByRole('alert')).toBeVisible()
  await expect(main.getByText(/^NO CUSTOMER HAS LINKED/)).toHaveCount(0)
  await page.unroute('**/rpc/fn_partner_my_customers*')
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  await main.getByRole('button', { name: 'EXPAND' }).click()
  await expect(main.getByText(/^NONE YET/)).toBeVisible()

  // two branches, a department of the first one and a person in it; what is missing is asked for
  await add('BRANCH')
  await save()
  await says('Type the branch name')
  await drawer.getByLabel('BRN NAME').fill(' Port office ')
  await save()
  await says('Choose a UN/LOCODE or a location for this site')
  await choosePlace(drawer)
  await save()
  await expect(row('Port office')).toHaveCount(1)
  await add('BRANCH')
  await drawer.getByLabel('BRN NAME').fill('Mill')
  await choosePlace(drawer)
  await save()
  await expect(row('Mill')).toHaveCount(1)
  await main.getByRole('button', { name: /^DEPARTMENTS/ }).click()
  await add('DEPARTMENT')
  await save()
  await says('Choose the branch')
  await drawer.getByLabel(/^BRANCH/).selectOption({ index: 1 })
  await save()
  await says('Type the department name')
  await drawer.getByLabel('PDP NAME').fill('Export')
  await save()
  await expect(row('Export')).toContainText('Port office')
  await main.getByRole('button', { name: /^USERS/ }).click()
  await add('USER')
  await drawer.getByLabel(/^BRANCH/).selectOption({ index: 1 })
  await drawer.getByLabel('DEPARTMENT').selectOption({ index: 1 })
  await save()
  await says('Type the full name')
  await drawer.getByLabel('FULL NAME').fill('Mona Export')
  await save()
  await expect(row('Mona Export')).toHaveCount(1)

  // another branch takes the department away with it, and a branch with a department stays
  await row('Mona Export').click()
  await drawer.getByLabel(/^BRANCH/).selectOption({ index: 2 })
  await expect(drawer.getByLabel('DEPARTMENT')).toHaveValue('')
  await save()
  await says(/^.*Saved/)
  const person = () =>
    screenSql(`select concat_ws('/', r.data ->> 'BRN_NAME', r.data ->> 'PDP_CODE') from public.mdx_rows r
      join public.mdx_tables t on t.id = r.table_id where t.code = 'PUS'`)
  await expect.poll(person).toBe('Mill')
  await main.getByRole('button', { name: /^BRANCHES/ }).click()
  await row('Port office').click()
  await drawer.getByRole('button', { name: 'DELETE', exact: true }).click()
  await says(/Move or delete what is under/)
  await drawer.getByRole('button', { name: 'CANCEL' }).click()

  // the rows of the customer chosen first come late: they are not shown under the other one
  const [nile, other] = [screenSql(`select t.id('NILE')`), screenSql(`select t.id('OTHER')`)]
  const customers = [
    { tenant_id: nile, customer: 'Nile Foods', prt_code: 'V2', prt_name: 'Fresh Vendor', cnt_code: 'EG' },
    { tenant_id: other, customer: 'Other Trading', prt_code: 'V9', prt_name: 'Fresh Vendor', cnt_code: 'EG' },
  ]
  let late = 0
  await page.route('**/rpc/fn_partner_my_customers*', r => r.fulfill({ json: customers }))
  await page.route('**/rpc/fn_partner_rows*', async r => {
    const { p_tenant, p_code } = r.request().postDataJSON()
    if (p_tenant === nile) await new Promise(done => setTimeout(done, 1500))
    const name = p_tenant === nile ? 'Late branch' : 'Right branch'
    const json = p_code === 'PRB' ? [{ row_key: 'X', data: { BRN_CODE: 'X', BRN_NAME: name } }] : []
    await r.fulfill({ json })
    if (p_tenant === nile) late++
  })
  await page.reload()
  await main.getByRole('button', { name: 'EXPAND' }).click()
  await main.getByLabel('Customer').selectOption({ label: 'Other Trading' })
  await expect(row('Right branch')).toHaveCount(1)
  await expect.poll(() => late).toBe(3)
  await page.waitForTimeout(300)
  await expect(row('Right branch')).toHaveCount(1)
  await expect(row('Late branch')).toHaveCount(0)
})

test('Master Data from a workbook: values stay under their column, rows of an organization need an owner', async ({
  page,
}) => {
  addPerson('importer', 'super_admin', 'platform')
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  // the reader of Excel files comes from outside: here a workbook is its sheets written as JSON
  await page.addInitScript(() => {
    const read = (data: ArrayBuffer) => {
      const Sheets = JSON.parse(new TextDecoder().decode(data))
      return { SheetNames: Object.keys(Sheets), Sheets }
    }
    Object.assign(window, { XLSX: { read, utils: { sheet_to_json: (sheet: unknown) => sheet } } })
  })
  const choose = (name: string, text: string) =>
    drawer.getByLabel('Choose file').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
  const workbook = JSON.stringify({
    IDX: [
      ['CODE', 'TABLE', 'GROUP', 'TYPE', 'KEY'],
      ['TSTIMP', 'Seal shapes', 'Custom', 'Lookup', 'CODE'],
      ['ESO', 'Own list', 'Custom', 'Lookup', 'CODE'],
      ['TSTMOVE', 'Movements', 'Custom', 'Transaction', 'CODE'],
    ],
    TSTIMP: [
      ['CODE', '', 'NAME'],
      ['R', 'a remark', 'Round'],
      ['', '', 'No code'],
    ],
    ESO: [['CODE'], ['E1']],
    TSTMOVE: [['CODE'], ['M1']],
  })
  const stored = () =>
    screenSql(`select coalesce(string_agg(t.code || ' ' || r.data::text, ' | ' order by t.code), '') from public.mdx_rows r
      join public.mdx_tables t on t.id = r.table_id where t.code in ('TSTIMP', 'ESO', 'TSTMOVE')`)

  await page.route('**/rpc/mdx_access_defaults*', r => r.fulfill({ status: 500, json: { message: 'Down' } }))
  await signIn(page, 'importer')
  await page.goto(addr('/admin/master-data'))
  await main.getByRole('button', { name: /IMPORT/ }).click()
  await choose('lists.xlsx', workbook)
  await expect(drawer.getByText('Seal shapes')).toBeVisible()
  // whose rows these are is not known: nothing can be imported before it is
  await expect(drawer.getByRole('button', { name: 'IMPORT 2 TABLES' })).toBeDisabled()
  await page.unroute('**/rpc/mdx_access_defaults*')
  await drawer.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(drawer.locator('label', { hasText: 'Own list' })).toContainText('PER ORGANIZATION')

  // a file that cannot be read leaves nothing of the one before
  await choose('broken.xlsx', 'not a workbook')
  await expect(drawer.getByText('Seal shapes')).toHaveCount(0)
  await expect(drawer.getByRole('button', { name: 'IMPORT 0 TABLES' })).toBeDisabled()
  await choose('empty.xlsx', '{}')
  await expect(drawer.getByText('No table sheets found in this workbook.')).toBeVisible()

  await choose('lists.xlsx', workbook)
  await drawer.getByRole('button', { name: 'IMPORT 2 TABLES' }).click()
  await expect(page.getByText('Choose the organization that owns the per-organization tables')).toBeVisible()
  expect(stored()).toBe('')
  await drawer.getByRole('button', { name: 'NONE', exact: true }).click()
  await drawer.getByRole('checkbox').nth(0).check()
  await drawer.getByRole('button', { name: 'IMPORT 1 TABLE', exact: true }).click()
  await expect(drawer.getByText('Done: 1 tables, 1 rows imported.')).toBeVisible()
  expect(stored()).toBe('TSTIMP {"CODE": "R", "NAME": "Round"}')
  await drawer.getByRole('button', { name: 'MASTER DATA ONLY' }).click()
  await drawer.getByRole('combobox').selectOption({ index: 1 })
  await drawer.getByRole('button', { name: 'IMPORT 2 TABLES' }).click()
  await expect(drawer.getByText('Done: 2 tables, 2 rows imported.')).toBeVisible()
  expect(stored()).toBe('ESO {"CODE": "E1"} | TSTIMP {"CODE": "R", "NAME": "Round"}')
})

test('the table designer: the key stays on its column, and choices can be typed with commas', async ({ page }) => {
  addPerson('designer', 'super_admin', 'platform')
  // the data view of the lists needs one list that stays
  screenSql(`insert into public.mdx_tables (code, title, grp, kind, cols, key_cols, source)
    values ('TSTKEEP', 'A list that stays', 'Custom', 'Lookup', '[{"n":"CODE","t":"text"}]', '{CODE}', 'custom')`)
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  await signIn(page, 'designer')
  await page.goto(addr('/admin/master-data'))
  await main.getByRole('button', { name: '+ NEW TABLE' }).click()
  await drawer.getByLabel('CODE*', { exact: true }).fill('TSTDSN')
  await drawer.getByLabel('TITLE*', { exact: true }).fill('Seal colours')

  // while CODE_2 is typed, it is called CODE for a moment
  await drawer.getByRole('button', { name: '+ COLUMN' }).click()
  await drawer.getByPlaceholder('COLUMN_NAME').nth(2).pressSequentially('CODE_2')
  const keys = drawer.getByRole('checkbox')
  await expect.soft(keys.nth(0)).toBeChecked()
  await expect.soft(keys.nth(2)).not.toBeChecked()

  await drawer.getByRole('combobox').filter({ hasText: 'Yes / No' }).nth(2).selectOption('list')
  const choices = drawer.getByPlaceholder('Choices, comma separated')
  await choices.pressSequentially('Red, Dark blue')
  await expect.soft(choices).toHaveValue('Red, Dark blue')
  await drawer.getByRole('button', { name: 'CREATE TABLE' }).click()
  await expect(drawer).toHaveCount(0)
  const stored = () =>
    screenSql(
      `select array_to_string(key_cols, '+') || ' ' || (cols -> 2 ->> 'list') from public.mdx_tables where code = 'TSTDSN'`,
    )
  expect.soft(stored()).toBe('CODE ["Red", "Dark blue"]')

  // the new table is chosen only when the list was read again; before that, TABLE opens the one of before
  await expect(main.locator('section').getByText('Seal colours', { exact: true })).toBeVisible()
  page.on('dialog', d => d.accept())
  await main.getByRole('button', { name: 'TABLE', exact: true }).click()
  await expect(drawer.getByText('TSTDSN · TABLE DESIGN')).toBeVisible()
  await drawer.getByRole('button', { name: 'DELETE TABLE' }).click()
  await expect(drawer).toHaveCount(0)
  expect(stored()).toBe('')
})

test('the menu layout editor: a change made while saving stays, and no answer is told', async ({ page }) => {
  // the menu is the same for everyone, so nothing of this reaches the database
  addPerson('arranger', 'super_admin', 'platform')
  const main = page.getByRole('main')
  type Node = { cid: string; parent: string | null; label: string | null; href: string | null }
  let stored: Node[] = []
  let silent = true
  let go = false
  await page.route('**/rpc/fn_nav_menu_get*', r => {
    if (silent) return r.fulfill({ status: 500, json: { message: 'no answer' } })
    return r.fulfill({
      json: stored.map((n, i) => ({ ...n, id: 's' + n.cid, parent_id: n.parent && 's' + n.parent, sort_order: i })),
    })
  })
  await signIn(page, 'arranger') // after the route: the browser keeps the menu it has seen once
  await page.route('**/rpc/fn_nav_menu_save*', async r => {
    stored = r.request().postDataJSON().p_nodes
    while (!go) await new Promise(next => setTimeout(next, 50))
    await r.fulfill({ json: stored.length })
  })
  await page.goto(addr('/platform/menu'))
  const again = main.getByRole('button', { name: /^try again$/i })
  await expect.soft(again).toBeVisible()
  silent = false
  if (await again.isVisible()) await again.click()
  else await page.reload()

  await main.getByRole('button', { name: '+ NEW GROUP' }).click()
  const group = main.getByLabel(/^group name$/i).last()
  await group.fill('Yard')
  await expect(group).toHaveValue('YARD')
  const link = main.locator('.byk-nav-row').filter({ hasText: '/documentation' }).first()
  await link.getByRole('combobox').selectOption({ label: 'YARD' })
  const save = main.getByRole('button', { name: 'SAVE FOR EVERYONE' })
  await save.click()
  await expect.poll(() => stored.length).toBeGreaterThan(10)
  const yard = stored.find(n => n.label === 'YARD')
  expect(stored.find(n => n.href === '/documentation')?.parent).toBe(yard?.cid)

  // typed while the menu is being saved
  await group.fill('Yard two')
  go = true
  await expect(page.getByText(/Menu saved\./)).toBeVisible()
  await page.waitForTimeout(500)
  await expect.soft(group).toHaveValue('YARD TWO')
  await expect.soft(save).toBeEnabled()
  if (await save.isEnabled()) await save.click()
  await expect.soft(save).toBeDisabled()
  expect.soft(stored.some(n => n.label === 'YARD TWO')).toBe(true)
})

test("the director's desk: no answer is told, and only the open list is shown", async ({ page }) => {
  addPerson('steering', 'logistics_director', 'manager')
  screenSql(`insert into public.director_organizations (user_id, tenant_id, lm_approves_since)
    select id, tenant_id, now() from public.users where username = 'steering' on conflict do nothing`)
  const main = page.getByRole('main')
  const refuse = (r: Route) => r.fulfill({ status: 500, json: { message: 'no answer' } })
  await signIn(page, 'steering')
  await page.route('**/rpc/fn_director_overview*', refuse)
  await page.goto(addr('/director'))
  const again = main.getByRole('button', { name: 'TRY AGAIN' })
  await expect.soft(again).toBeVisible()
  await expect.soft(main.getByText(/No organizations are linked to you yet/)).toHaveCount(0)
  await page.unroute('**/rpc/fn_director_overview*')
  if (await again.isVisible()) await again.click()
  else await page.reload()
  await expect(main.locator('div').getByText('Nile Foods').and(page.locator(':not(option)')).first()).toBeVisible()

  // the locations come late, when the purchase orders are already open
  let asked = false
  let go = false
  await page.route('**/rpc/fn_director_locations*', async r => {
    asked = true
    while (!go) await new Promise(next => setTimeout(next, 50))
    await r.fulfill({ json: Array.from({ length: 77 }, (_, i) => ({ tenant_id: 't', code: `LATE${i}`, data: {} })) })
  })
  await main.getByRole('button', { name: 'LOCATIONS & SITES', exact: true }).click()
  await expect.poll(() => asked).toBe(true)
  await main.getByRole('button', { name: 'PURCHASE ORDERS', exact: true }).click()
  await expect(main.getByRole('columnheader', { name: 'ORDER NO' })).toBeVisible()
  const rows = main.getByText(/^\d+ ROWS$/)
  await expect(rows).toBeVisible()
  const before = await rows.textContent()
  const late = page.waitForResponse('**/rpc/fn_director_locations*')
  go = true
  await late
  await page.waitForTimeout(300)
  await expect.soft(rows).toHaveText(before || '')

  // a search text with a comma and brackets
  await main.getByRole('button', { name: 'SHIPMENTS', exact: true }).click()
  const answer = page.waitForResponse(r => r.url().includes('/rest/v1/shipments') && r.url().includes('ilike'))
  await main.getByPlaceholder('Search').fill('10,5 (left)')
  expect.soft((await answer).status()).toBeLessThan(300)
  await expect.soft(main.getByText('Nothing found.')).toBeVisible()
})

test('the list of shipments tells how many there are, not only how many are shown', async ({ page }) => {
  addPerson('forwarder', 'stakeholder_user', 'other_manager')
  screenSql(`set session_replication_role = replica;
    insert into public.shipments
      select (jsonb_populate_record(null::public.shipments, to_jsonb(s) || jsonb_build_object('id', md5('many' || n)::uuid,
        'reference', 'MANY-' || n, 'tenant_id', u.tenant_id, 'created_at', now() - n * interval '1 day'))).*
      from public.users u, generate_series(1, 60) n, lateral (select * from public.shipments order by id limit 1) s
      where u.username = 'other_manager' on conflict do nothing`)
  await signIn(page, 'forwarder')
  await page.goto(addr('/shipments'))
  const main = page.getByRole('main')
  await expect(main.getByText('MANY-1', { exact: true })).toBeVisible()
  await expect.soft(main.getByText(/^(6\d|[7-9]\d) RECORDS/)).toBeVisible()
  await expect.soft(main.getByRole('region')).toHaveCount(25)
  await main.getByRole('button', { name: 'NEXT', exact: true }).click()
  await expect(main.getByText('MANY-1', { exact: true })).toHaveCount(0)
  await main.getByRole('searchbox').fill('many-60')
  await expect(main.getByRole('region')).toHaveCount(1)
  await main.getByRole('button', { name: /MANY-60/ }).click()
  await main.getByRole('link', { name: /^OPEN THE WHOLE/ }).click()
  await page.waitForURL('**' + addr('/shipments/*-*'))
})

test('SHIPMENTS: a tab for each status, and a shipment opens on the step that waits', async ({ page }) => {
  screenSql(`select t.as_person('manager'); select t.ship('TAB-RUNS'); select t.ship('TAB-DONE');
    update public.shipments set status = 'COMPLETED' where reference = 'TAB-DONE'`)
  await signIn(page, 'manager')
  await page.goto(addr('/shipments'))
  const main = page.getByRole('main')
  const tabs = main.getByRole('group', { name: 'STATUS' })
  // the search works in every tab: the number beside a tab says where the shipment is
  const open = async (ref: string, tab: RegExp) => {
    await main.getByRole('searchbox').fill(ref)
    await expect(tabs.getByRole('button', { name: / [1-9]\d*$/ })).toHaveCount(1) // the numbers of this search are there
    await tabs.getByRole('button', { name: tab }).click()
    const line = main.getByRole('region').filter({ hasText: ref }).getByRole('button').first()
    await line.click()
    await expect(line).toHaveAttribute('aria-expanded', 'true')
    const id = screenSql(`select id from public.shipments where reference = '${ref}'`).trim()
    await expect(main.getByRole('link', { name: 'OPEN THE WHOLE SHIPMENT' })).toHaveAttribute(
      'href',
      addr(`/shipments/${id}`),
    )
  }
  await open('TAB-DONE', /^7_DELIVERED 1$/)
  await expect(page).toHaveURL(/tab=DELIVERED/)
  await open('TAB-RUNS', /^ARRIVAL 1$/)
  await expect(main.getByText('SUBMISSION HISTORY')).toBeVisible()
  await main.getByRole('button', { name: 'EXPAND', exact: true }).first().click() // the step starts closed
  await expect(main.getByRole('button', { name: /^(START|MARK COMPLETED)/ }).first()).toBeVisible()
})

test('0_ORDERS: orders with goods still to ship, in groups by the week of their readiness day', async ({ page }) => {
  screenSql(`select t.as_person('manager');
    select t.keep('WEEK-1', (public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', 'WEEK-1', 'order_date', (now() at time zone 'Africa/Cairo')::date - 20, 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'),
      'approved_on', (now() at time zone 'Africa/Cairo')::date - 10, 'approved_by', 'Head of purchasing', 'approval_ref', 'ERP-9', 'ready_on', (now() at time zone 'Africa/Cairo')::date, 'lines', jsonb_build_array(
        jsonb_build_object('line_no', 1, 'item_code', 'UP-MAT', 'description_en', 'Flour', 'uom', 'KG', 'qty', 250, 'unit_price', 1))))) -> 'saved' -> 0 ->> 'id')::uuid)`)
  await signIn(page, 'manager')
  await page.goto(addr('/shipments'))
  const main = page.getByRole('main')
  await main.getByRole('searchbox').fill('WEEK-1')
  await main.getByRole('button', { name: '0_ORDERS 1' }).click()
  await expect(page).toHaveURL(/tab=ORDERS/)
  const group = (name: string) => main.getByRole('region', { name, exact: true })
  await expect(main.getByText('WEEK-1')).toHaveCount(0) // every group starts closed
  await group('READY').getByRole('button').first().click()
  await group('WEEK-1').getByRole('button').first().click()
  await expect(group('WEEK-1').getByText('250 KG').first()).toBeVisible()
  await expect(group('WEEK-1').getByRole('link', { name: '+ NEW SHIPPING REQUEST' })).toHaveAttribute(
    'href',
    /kind=PO&lines=/,
  )
  // another day: the order goes to the group of that week
  await group('WEEK-1').getByLabel('READINESS DAY').fill('2020-01-05')
  await group('WEEK-1').getByRole('button', { name: 'SAVE' }).click()
  await expect(group('READY').getByText('NO ORDERS IN THIS GROUP')).toBeVisible()
  await group('DELAYED 2 WEEKS').getByRole('button').first().click()
  await expect(group('DELAYED 2 WEEKS').getByText('WEEK-1')).toBeVisible()
  await expect(main.getByText('NOT SHIPPED')).toBeVisible()
})

test('a booking is requested blank, the service provider fills it in, and My MAP gets it', async ({
  page,
  browser,
}) => {
  const id = screenSql(`select id from public.shipments where reference = 'SHIP-1'`).trim()
  screenSql(`do $$ begin perform t.as_person('manager');
    perform t.keep('BOOKER', (public.fn_request_stakeholder('Booking Forwarder', '300000317', 'EG', 'VENDOR') ->> 'id')::uuid);
    perform public.fn_decide_stakeholder(t.id('BOOKER'), true); end $$`)
  addPerson('booker', 'stakeholder_admin', 'manager')
  screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = t.id('BOOKER') where username = 'booker';
    insert into md.mtc (tenant_id, row_key, mtc_code, mtc_name) select tenant_id, 'OFRT', 'OFRT', 'Ocean Freight' from public.shipments where id = '${id}' on conflict do nothing;
    insert into md.mot (tenant_id, row_key, mot_code, mtc_code) select tenant_id, 'OFCL', 'OFCL', 'OFRT' from public.shipments where id = '${id}' on conflict (tenant_id, row_key) do update set mtc_code = 'OFRT';
    update public.shipments set lsp_forwarder_id = t.id('BOOKER'), status = 'IN_PROGRESS', mot_code = 'OFCL' where id = '${id}';
    insert into ops.shipment_cargo (shipment_id, tenant_id, container_size, container_count) select id, tenant_id, '40', 2 from public.shipments where id = '${id}'
      on conflict (shipment_id) do update set container_size = '40', container_count = 2`)
  const card = page.getByRole('main')
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${id}?tab=BOOKING`))
  const ask = card.getByRole('button', { name: 'REQUEST A BOOKING', exact: true })
  const acid = card.getByRole('textbox', { name: 'ACID NUMBER' }) // goods into Egypt need it before the booking (docs/adr/0062)
  await expect(async () => {
    if (!(await acid.isVisible())) await card.getByText('STEP 4, THE JOURNEY').click() // every card starts closed
    await acid.fill('1234567890123456789', { timeout: 500 })
  }).toPass()
  await expect(ask).toHaveCount(0)
  await card.getByRole('button', { name: 'SAVE THE ACID NUMBER' }).click()
  await expect(card.getByText('Customs has to authorize this shipment before the booking is requested.')).toBeVisible()
  await expect(ask).toHaveCount(0)
  // Customs authorizes it (docs/adr/0097); the page of it has its own test
  screenSql(`set session_replication_role = replica;
    insert into cst.shipment_authorization (tenant_id, shipment_id, facts, given_as, given_by)
      select tenant_id, id, cst.fn_authorize_facts(id), 'CUSTOMS_TEAM', t.id('manager') from public.shipments where id = '${id}'`)
  await page.reload()
  await expect(async () => {
    if (!(await ask.isVisible())) await card.getByText('STEP 4, THE JOURNEY').click()
    await ask.click({ timeout: 500 })
  }).toPass()
  await expect(card.getByLabel('ARRIVAL (ETA)')).toHaveAttribute('type', 'date')
  await expect(card.getByLabel('GATE IN CUT-OFF (GCO)')).toHaveAttribute('type', 'datetime-local')
  await card.getByLabel('Send it blank, the service provider fills in the details').check()
  await expect(card.getByRole('button', { name: 'SEND THE REQUEST' })).toBeDisabled()
  await card.getByLabel('MBL OR HBL *').selectOption('HOUSE')
  await card.getByLabel('TYPE *').selectOption('ORIGINAL')
  await card.getByLabel('NUMBER OF ORIGINALS *').fill('3')
  await card.getByLabel('NUMBER OF COPIES *').fill('2')
  await card.getByRole('button', { name: 'SEND THE REQUEST' }).click()
  await expect(card.getByText('Waits until the service provider fills in the details')).toBeVisible()

  const there = await (await browser.newContext()).newPage()
  await signIn(there, 'booker')
  const main = there.getByRole('main')
  const fill = main.getByRole('link', { name: 'FILL IN THE DETAILS' })
  for (const at of ['/portal', '/shipments']) {
    await there.goto(addr(at)) // SHIPMENTS starts on what is shared: a service provider has no shipments of its own
    await expect(main.getByText('BOOKING REQUESTS')).toBeVisible()
    await expect(fill).toHaveAttribute('href', addr(`/portal/bookings/${id}`))
  }
  await fill.click()
  const send = main.getByRole('button', { name: 'SEND THE DETAILS' })
  await expect(send).toBeDisabled()
  for (const box of await main.locator('input').all())
    await box.fill(
      { date: '2027-01-10', 'datetime-local': '2027-01-08T14:30' }[(await box.getAttribute('type'))!] ?? 'Star 7',
    )
  await main.getByLabel('ARRIVAL (ETA)').fill('2027-01-05')
  await send.click()
  await expect(main.getByText('The arrival cannot be before the departure')).toBeVisible()
  await main.getByLabel('ARRIVAL (ETA)').fill('2027-01-20')
  await send.click()
  await expect(main.getByText('The details are filled in')).toBeVisible()
  await expect(main.getByText('Ocean Freight')).toBeVisible()
  await expect(main.getByText('Loaded on the vessel')).toBeVisible()
  await expect(main.getByText('No draft was sent yet')).toBeVisible()
  // one line for each container, filled in when its number is known (docs/adr/0080)
  await main.getByRole('button', { name: 'FILL IN THE CONTAINERS' }).click()
  const second = main.getByRole('group', { name: '2/2 CNDYGP-40ST' })
  await second.getByLabel('CONTAINER NUMBER *').fill('CSQU3054384')
  await main.getByRole('button', { name: 'SAVE THE CONTAINERS' }).click()
  await expect(main.getByText(/This is not a valid container number/)).toBeVisible()
  await second.getByLabel('CONTAINER NUMBER *').fill('CSQU3054383')
  await main.getByRole('button', { name: 'SAVE THE CONTAINERS' }).click()
  await expect(second.getByText('CSQU3054383')).toBeVisible()

  await page.goto(addr(`/shipments/${id}?tab=BOOKING`))
  await expect(async () => {
    if (!(await card.getByText('Star 7').first().isVisible())) await card.getByText('STEP 4, THE JOURNEY').click()
    await expect(card.getByText('Star 7').first()).toBeVisible({ timeout: 500 })
  }).toPass()
  await expect(card.getByText('Ocean Freight')).toBeVisible()
  const onMap = page.waitForResponse(r => r.url().includes('/rpc/fn_my_map') && !r.url().includes('replay'))
  await page.goto(addr('/my-map'))
  const { shipments } = await (await onMap).json()
  expect(shipments.find((s: { id: string }) => s.id === id)).toMatchObject({ is_sample: false, carrier_name: 'Star 7' })

  // by truck, each truck says what it carries; the form adds them up beside the weight of the shipment (docs/adr/0133)
  screenSql(`set session_replication_role = replica;
    insert into md.mot (tenant_id, row_key, mot_code, mtc_code) select tenant_id, 'IFTL', 'IFTL', 'IRFT' from public.shipments where id = '${id}' on conflict do nothing;
    update public.shipments set mot_code = 'IFTL' where id = '${id}';
    update ops.leg set mode = 'ROAD' where shipment_id = '${id}';
    update ops.shipment_cargo set gross_kg = 5000, container_size = null, container_count = null where shipment_id = '${id}';
    delete from ops.consignment_unit where shipment_id = '${id}';
    delete from ops.load_plan where shipment_id = '${id}';
    with l as (insert into ops.load_plan (shipment_id, tenant_id, status, provider_organization_id, provider_key)
        select id, tenant_id, 'DONE', t.id('BOOKER'), t.id('BOOKER')::text from public.shipments where id = '${id}' returning id, tenant_id)
      insert into ops.load_equipment (load_id, tenant_id, code, quantity, place) select id, tenant_id, 'RTEGJM-DY42', 2, 1 from l`)
  await page.goto(addr(`/shipments/${id}?tab=BOOKING`))
  const edit = card.getByRole('button', { name: 'EDIT', exact: true }).first()
  await expect(async () => {
    if (!(await edit.isVisible())) await card.getByText('STEP 4, THE JOURNEY').click()
    await edit.click({ timeout: 500 })
  }).toPass()
  const truck = (n: number) => card.getByRole('group', { name: `${n}/2 RTEGJM-DY42` }).getByLabel('CARGO WEIGHT (KG)')
  const sum = card.getByRole('status', { name: 'CARGO ON THE TRUCKS' })
  await expect(truck(1)).toBeVisible()
  await expect(sum).toHaveCount(0)
  await truck(1).fill('3000')
  await expect(sum).toContainText('3,000 kg')
  await expect(sum).not.toContainText('do not add up') // the other truck may carry the rest
  await truck(2).fill('1500')
  await expect(sum).toContainText('The trucks do not add up to the weight of the shipment.')
  await truck(2).fill('2000')
  await expect(sum).not.toContainText('do not add up')
  screenSql(
    `set session_replication_role = replica; update public.shipments set status = 'COMPLETED' where id = '${id}'`,
  )
})

test('service providers: trucker, broker and forwarder work on a shipment, claim what they paid and invoice it, the customer decides', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  screenSql(`do $$ begin perform t.as_person('manager'); perform t.ship('PROVIDED');
    perform t.keep('SEA-HOUSE', (public.fn_request_stakeholder('Sea House', '300000411', 'EG', 'VENDOR') ->> 'id')::uuid);
    perform t.keep('WHEELS', (public.fn_request_stakeholder('Wheels and Papers', '300000412', 'EG', 'VENDOR') ->> 'id')::uuid);
    perform public.fn_decide_stakeholder(t.id('SEA-HOUSE'), true); perform public.fn_decide_stakeholder(t.id('WHEELS'), true); end $$`)
  addPerson('sea_house', 'stakeholder_admin', 'manager')
  addPerson('wheels', 'stakeholder_admin', 'manager')
  screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = t.id(case username when 'wheels' then 'WHEELS' else 'SEA-HOUSE' end) where username in ('wheels', 'sea_house');
    insert into ops.organization_category (tenant_id, organization_id, category)
      select t.id('NILE'), t.id(o), c from (values ('SEA-HOUSE', 'FFWD'), ('WHEELS', 'TRKR'), ('WHEELS', 'BRKR')) v (o, c) on conflict do nothing`)
  screenSql(`update public.shipments set lsp_forwarder_id = t.id('SEA-HOUSE') where reference = 'PROVIDED'`)
  screenSql(`insert into md.vfm (tenant_id, row_key, vfm_code, vehicle_class, vfm_name) values (t.id('NILE'), 'RTEG', 'RTEG', 'Rigid truck', 'Egypt rigid');
    insert into md.vhc (tenant_id, row_key, vhc_code, base_code, vfm_code, vhc_name, vhc_config, length_cm, width_cm, util_kg)
      select t.id('NILE'), c, c, left(c, 6), 'RTEG', n, 'Day cab', 400, 200, 3000 from (values ('RTEGJM-DY42', 'Jumbo'), ('RTEGDR-DY42', 'Box truck')) v (c, n)`)
  const id = screenSql(`select id from public.shipments where reference = 'PROVIDED'`)
  const card = page.getByRole('main')
  /** No error, no old word, and readable for everybody, in both themes */
  const good = async (p: Page, where: string) => {
    await p.addStyleTag({ content: '*{transition:none!important;animation:none!important}' })
    const { violations } = await new AxeBuilder({ page: p }).withTags(RULES).analyze()
    const found = violations.flatMap(v => v.nodes.map(n => `${v.id}: ${n.html.slice(0, 160)}`))
    expect.soft(found, `${where}: accessibility`).toEqual([])
    await expect.soft(p.getByText(/stakeholder|partner/i), where).toHaveCount(0)
  }

  // the Logistics Manager gives the trucking and the clearance
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${id}?tab=DELIVERY`))
  await press(
    card.getByText('SERVICE PROVIDERS', { exact: true }),
    card.getByText('CUSTOMS CLEARANCE', { exact: true }),
  )
  const part = (name: string) =>
    card.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) })
  for (const name of ['INLAND TRUCKING', 'CUSTOMS CLEARANCE']) {
    await part(name).getByLabel('SERVICE PROVIDER').selectOption({ label: 'Wheels and Papers' })
    await part(name).getByLabel('MESSAGE').fill('Before noon')
    await part(name).getByRole('button', { name: 'GIVE THE WORK' }).click()
    await expect(part(name).getByText('ASKED, NO ANSWER YET')).toBeVisible()
  }
  await good(page, 'the shipment')

  // the trucker
  const there = await (await browser.newContext()).newPage()
  there.setDefaultTimeout(20_000)
  const main = there.getByRole('main')
  const open = async (path: string) => {
    await there.goto(addr(path))
    await main.getByRole('table').getByRole('link').first().click()
    await there.waitForURL('**' + addr('/provider/jobs/*'))
  }
  const field = (name: string) => there.getByRole('dialog').getByLabel(name)
  const save = async () => {
    await there.getByRole('dialog').getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(there.getByRole('dialog')).toHaveCount(0)
  }
  await signIn(there, 'wheels')
  await there.goto(addr('/provider/forwarder'))
  await there.waitForURL('**' + addr('/provider/trucker')) // it is no forwarder: its own first portal opens
  await good(there, 'the portal of the trucker')
  await main.getByRole('button', { name: 'TRUCKS & DRIVERS' }).click()
  await main.getByRole('button', { name: '+ NEW TRUCK' }).click()
  await field('PLATE NUMBER').fill('ABC 123')
  // the vehicles of Master Data by VARIANT CODE (docs/adr/0124)
  await there.getByRole('button', { name: 'CHOOSE A VEHICLE' }).click()
  await field('VEHICLE CLASS').selectOption('RT')
  await field('SEARCH').fill('jumbo')
  await there.getByRole('option', { name: /RTEGJM/ }).click()
  await expect(there.getByText('3,000 kg')).toBeVisible()
  await good(there, 'the window of the vehicles')
  await there.getByRole('button', { name: 'CHOOSE THIS VEHICLE' }).click()
  await expect(there.getByText('RTEGJM-DY42')).toBeVisible()
  await save()
  await main.getByRole('button', { name: '+ NEW DRIVER' }).click()
  await field('NAME').fill('Omar Road')
  await field('PHONE').fill('+20 100 000 0000')
  await save()
  await expect(main.getByText('Omar Road')).toBeVisible()
  await good(there, 'trucks and drivers')
  await open('/provider/trucker')
  await expect(main.getByText('Before noon')).toBeVisible()
  await press(main.getByRole('button', { name: 'ACCEPT' }), main.getByText('IN WORK'))
  const trip = there.getByRole('dialog')
  await main.getByRole('button', { name: '+ NEW TRIP' }).click()
  await field('TRUCK').selectOption({ label: 'ABC 123 · RTEGJM-DY42' })
  await field('DRIVER').selectOption({ label: 'Omar Road' })
  await field('LOADED').fill('2026-01-05T08:00')
  await good(there, 'a trip')
  await save()
  await expect(main.getByText('ON THE ROAD')).toBeVisible()
  await main.getByRole('button', { name: 'EDIT', exact: true }).click()
  await expect(trip.getByRole('button', { name: 'DELETE' })).toHaveCount(0) // the goods are loaded
  await field('DELIVERED').fill('2026-01-05T17:00')
  await save()
  await main.getByRole('button', { name: 'FINISH THE JOB' }).click()
  await expect(main.getByText('FINISHED', { exact: true })).toBeVisible()
  await good(there, 'the job of the trucker')

  // the customs broker claims back the port fees that it paid for the customer, and invoices its own work
  await open('/provider/broker')
  await press(main.getByRole('button', { name: 'ACCEPT' }), main.getByText('IN WORK'))
  const step = async (name: string, number?: string) => {
    await main.getByRole('row', { name }).getByRole('button', { name: 'REPORT', exact: true }).click()
    await field('DONE ON').fill('2026-01-06T09:00')
    if (number) await field('NUMBER OF THE DECLARATION').fill(number)
    await save()
  }
  await step('Papers received from the customer')
  await step('Declaration filed', 'DEC-77')
  await step('Goods released by customs')
  await main.getByRole('button', { name: '+ NEW COST' }).click()
  await field('WHAT IT WAS FOR').fill('Port fees')
  await there.getByRole('dialog').getByRole('spinbutton').fill('900')
  await there.getByRole('dialog').getByText('Paid for the customer').click()
  await field('PAID AT').selectOption('POD')
  await field('NUMBER OF THE RECEIPT').fill('R-77')
  await there.route('**/storage/v1/object/**', r => r.fulfill({ json: { Key: 'x', Id: 'x', path: 'x' } }))
  await there
    .getByLabel('FILE OF THE RECEIPT')
    .setInputFiles({ name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') })
  await good(there, 'money paid for the customer')
  await save()
  await main.getByRole('button', { name: 'FINISH THE JOB' }).click()
  await good(there, 'the job of the broker')
  const job = there.url()
  await main.getByRole('link', { name: '+ NEW CLAIM REQUEST' }).click()
  await expect(main.getByRole('checkbox', { name: 'Port fees' })).toBeChecked() // it came along by itself
  await expect(main.getByRole('combobox', { name: 'SHIPMENT' })).not.toHaveValue('') // one claim request, one shipment
  await good(there, 'the form of a claim request')
  await main.getByRole('button', { name: 'SAVE THE DRAFT' }).click()
  await there.waitForURL(/provider-claim-requests\/[0-9a-f-]{36}$/)
  await main.getByRole('button', { name: 'SEND TO THE CUSTOMER' }).click()
  await expect(main.getByText('SENT', { exact: true })).toBeVisible()
  await good(there, 'the claim request')
  await page.goto(addr('/claim-requests'))
  await card.getByRole('table').getByRole('link').first().click()
  await expect(card.getByText('R-77', { exact: false }).first()).toBeVisible()
  await good(page, 'the claim request of the customer')
  await press(card.getByRole('button', { name: 'ACCEPT ALL' }), card.getByText('ACCEPTED', { exact: true }).first())
  await there.goto(job)
  await main.getByRole('link', { name: '+ NEW INVOICE' }).click()
  await expect(main.getByLabel('Service', { exact: true })).toHaveValue('') // the money claimed back is not on it
  const last = (name: string) => main.getByLabel(name, { exact: true }).last()
  await last('Service').fill('Customs clearance')
  await last('Price').fill('1000')
  await last('Tax %').fill('14')
  await expect(main.getByText('1,140.00 EGP').first()).toBeVisible()
  await good(there, 'the form of an invoice')
  await main.getByRole('button', { name: 'SAVE THE DRAFT' }).click()
  await there.waitForURL(/provider-invoices\/[0-9a-f-]{36}$/)
  await main.getByRole('button', { name: 'SEND TO THE CUSTOMER' }).click()
  await expect(main.getByText('SENT', { exact: true })).toBeVisible()
  await good(there, 'the invoice')

  // the customer accepts it, and the broker writes down the money
  await page.goto(addr('/provider-invoices'))
  await card.getByRole('table').getByRole('link').first().click()
  await press(card.getByRole('button', { name: 'ACCEPT' }), card.getByText('ACCEPTED', { exact: true }))
  await there.reload()
  await main.getByRole('button', { name: '+ MONEY RECEIVED' }).click()
  await save()
  await expect(main.getByText('PAID', { exact: true })).toBeVisible()
  await page.goto(addr(`/shipments/${id}?tab=DELIVERY`))
  await press(card.getByText('SERVICE PROVIDERS', { exact: true }), card.getByText('DEC-77'))
  await expect(card.getByText(/ABC 123 · Omar Road/)).toBeVisible()

  // the forwarder, with the booking, on a phone and in the light theme
  const sea = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await sea.addInitScript(() =>
    localStorage.setItem('byk-appearance', JSON.stringify({ theme: 'daylight', ts: Date.now() })),
  )
  await signIn(sea, 'sea_house')
  await sea.goto(addr('/provider'))
  await sea.waitForURL('**' + addr('/provider/forwarder'))
  await good(sea, 'the portal of the forwarder')
  await sea.getByRole('main').getByRole('table').getByRole('link').first().click()
  await sea.waitForURL('**' + addr('/provider/jobs/*'))
  await expect(sea.getByRole('main').getByText('Arrival notice sent')).toBeVisible()
  await good(sea, 'the job of the forwarder')
})

test('courier: a shipment keeps its tracking number, and only a Portal Admin asks 17TRACK', async ({ page }) => {
  const id = screenSql(`select id from public.shipments where reference = 'SHIP-1'`)
  const card = page.getByRole('main')
  const open = (button: string) =>
    expect(async () => {
      const it = card.getByRole('button', { name: button, exact: true })
      if (!(await it.isVisible())) await card.getByText('COURIER', { exact: true }).first().click()
      await it.click({ timeout: 500 })
    }).toPass()
  const save = card.getByRole('button', { name: 'SAVE', exact: true })
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${id}?tab=TRACKING`))
  await open('EDIT')
  await card.getByLabel('TRACKING NUMBER').fill('12345 67890')
  await save.click()
  await expect(card.getByText('Enter both the courier and the tracking number')).toBeVisible()
  await card.getByLabel('COURIER').selectOption('DHL')
  await save.click()
  await expect(card.getByRole('link', { name: 'TRACK', exact: true })).toHaveAttribute(
    'href',
    /dhl\.com.*tracking-id=1234567890$/,
  )
  await expect(card.getByRole('button', { name: 'LIVE STATUS' })).toHaveCount(0)

  addPerson('parcels', 'portal_admin', 'platform')
  await page.context().clearCookies()
  await signIn(page, 'parcels')
  await page.route('**/api/route/parcel', r => r.fulfill({ status: 502, json: { error: 'No parcel left' } }), {
    times: 1,
  })
  await page.goto(addr(`/shipments/${id}?tab=TRACKING`))
  await open('LIVE STATUS')
  await expect(card.getByText('No parcel left')).toBeVisible()
  await page.route('**/api/route/parcel', r => {
    expect(r.request().postDataJSON()).toEqual({ courier: 'DHL', number: '1234567890' })
    const events = [{ time: '2026-12-25T08:00:00Z', text: 'Arrived at the hub', place: 'CAIRO' }]
    return r.fulfill({ json: { number: '1234567890', status: 'InTransit', expected: '2026-12-28T10:00:00Z', events } })
  })
  await card.getByRole('button', { name: 'LIVE STATUS' }).click()
  await expect(card.getByText('On its way')).toBeVisible()
  await expect(card.getByText('Dec 28, 2026, 10:00 UTC')).toBeVisible()
  await expect(card.getByText('Arrived at the hub · CAIRO')).toBeVisible()
})

test('free days and storage come from the shipment and its contract, and My MAP counts them', async ({ page }) => {
  const id = screenSql(`select md5('port-days')::uuid`)
  screenSql(`insert into public.shipments
    select (jsonb_populate_record(null::public.shipments, to_jsonb(s) || jsonb_build_object('id', '${id}', 'reference', 'PORT-1', 'status', 'IN_PROGRESS', 'completed_at', null))).*
    from public.shipments s where s.reference = 'SHIP-1' on conflict do nothing`)
  screenSql(`insert into ops.leg (shipment_id, tenant_id, seq, mode) select id, tenant_id, 1, 'SEA' from public.shipments where id = '${id}'
    on conflict (shipment_id, seq) do update set mode = 'SEA'`)
  screenSql(`insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source)
    select id, tenant_id, 'ARRIVAL', now() - interval '9 days 12 hours', 'MANUAL' from public.shipments where id = '${id}'
    on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at`)
  await signIn(page, 'manager')
  const main = page.getByRole('main')

  // a contract with the port: 5 free days, then 100 a day, from day 8 on 200 a day
  await page.goto(addr('/contracts'))
  await main.getByRole('button', { name: '+ NEW CONTRACT' }).click()
  const drawer = page.getByRole('dialog')
  await drawer.getByLabel('KIND').selectOption('PORT')
  await drawer.getByLabel('SERVICE').selectOption('DSTG')
  await drawer.getByLabel('PRICE IS').selectOption('SHIPMENT')
  await drawer.getByLabel('Currency').selectOption('EGP')
  await drawer.getByLabel('FIRST DAY*').fill('2020-01-01')
  await drawer.getByLabel('FREE DAYS*').fill('5')
  await drawer.getByLabel('From day').fill('8')
  await drawer.getByLabel('Price per day').fill('200')
  await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('Enter who the contract is with')).toBeVisible()
  await drawer.getByLabel('WITH*').fill('Test Port')
  await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('The first price must begin on the day after the free days')).toBeVisible()
  await drawer.getByRole('button', { name: '+ ADD PRICE' }).click()
  await drawer.getByLabel('From day').last().fill('6')
  await drawer.getByLabel('Price per day').last().fill('100')
  await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await expect(main.getByRole('row', { name: /Test Port/ })).toContainText('8: 200 EGP')

  await page.goto(addr(`/shipments/${id}?tab=TRACKING`))
  const free = main.getByLabel('FREE DAYS OF THE CONTAINER')
  const save = main.getByRole('button', { name: 'SAVE', exact: true })
  await expect(async () => {
    const edit = main.getByRole('button', { name: 'EDIT', exact: true })
    if (!(await edit.count())) await main.getByText('DEMURRAGE AND STORAGE', { exact: true }).click() // starts closed
    await edit.last().click({ timeout: 500 })
    await expect(free).toBeVisible({ timeout: 500 })
  }).toPass()
  await free.fill('7')
  await main.getByLabel('DEMURRAGE PER DAY').fill('90')
  await main.getByLabel('CONTRACT FOR STORAGE').selectOption('Test Port')
  await save.click()
  await expect(main.getByText('Choose the currency of the price')).toBeVisible()
  await main.getByLabel('Currency').first().selectOption('USD')
  await save.click()
  await expect(free).toHaveCount(0)

  // 9 and a half days in port: two and a half over the 7 free ones, day 10 in storage
  await page.goto(addr('/my-map'))
  const row = page.locator('.byk-mm-row').filter({ hasText: 'PORT-1' })
  await expect(row).toContainText(/2 d \d\d:\d\d:\d\d in demurrage/)
  await expect(row).toContainText(/9 d \d\d:\d\d:\d\d in storage/)
  await row.click()
  await expect(page.getByText('270 USD')).toBeVisible()
  await expect(page.getByText('800 EGP')).toBeVisible() // days 6 and 7 at 100, days 8 to 10 at 200
  await expect(page.getByRole('button', { name: /Free days ending/ })).toContainText('1')
})

test('the page of a shipment: its head, its facts and its steps in order', async ({ page }) => {
  const id = screenSql(`select id from public.shipments where reference = 'SHIP-1'`)
  const main = page.getByRole('main')
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${id}`))
  await expect(main.getByText('SHIP-1', { exact: true }).first()).toBeVisible()
  const opened = async (title: string, inside: ReturnType<typeof main.getByText>) =>
    expect(async () => {
      if (!(await inside.isVisible())) await main.getByText(title, { exact: true }).last().click()
      await expect(inside).toBeVisible({ timeout: 500 })
    }).toPass()
  await toTab(page, 'DETAILS')
  await opened('SHIPMENT DETAILS', main.getByText('INCOTERM', { exact: true })) // the tab has the same name
  await expect(main.getByText('FOB · Free On Board', { exact: true }).first()).toBeVisible()
  await expect(main.getByText('PORT OF LOADING', { exact: true })).toHaveCount(0) // it has none
  await toTab(page, 'OVERVIEW')
  await expect(main.getByText('STEPS', { exact: true })).toBeVisible()
  await expect(main.getByText('3/3', { exact: true })).toBeVisible()
  const steps = ['Check the documents', 'Approve the release', 'Unload the container']
  await opened('Arrival', main.getByText(steps[0], { exact: true }).last())
  const text = await main.innerText()
  const at = steps.map(s => text.lastIndexOf(s))
  expect(at).toEqual([...at].sort((a, b) => a - b))

  // the bill of lading check: a click on the words and the keyboard tick a line
  await page.goto(addr(`/shipments/${id}/bl-check`))
  const tick = (name: string) => main.getByRole('checkbox', { name })
  await main.getByText('Notify party correct').click()
  await tick('HS code correct').press('Space')
  await expect(tick('Notify party correct')).toBeChecked()
  await expect(tick('HS code correct')).toBeChecked()
  await expect(tick('CBM correct')).not.toBeChecked()
  // a refused save is told, and the ticks stay
  await page.route('**/rest/v1/bl_checks*', r => r.fulfill({ status: 403, json: { message: 'Not for you' } }))
  await main.getByRole('button', { name: 'SAVE B/L CHECK' }).click()
  await expect(main.getByRole('alert')).toHaveText('Not for you')
  await page.unroute('**/rest/v1/bl_checks*')
  await main.getByRole('button', { name: 'SAVE B/L CHECK' }).click()
  await expect(main.getByRole('alert')).toHaveCount(0)
  await page.reload()
  await expect(tick('Notify party correct')).toBeChecked()

  // a shipment that does not exist
  const gone = await page.goto(addr('/shipments/00000000-0000-4000-8000-000000000000'))
  expect(gone?.status()).toBe(404)
})

test('document settings: another organization never shows the settings of the one before, and nothing typed is lost', async ({
  page,
}) => {
  const [one, two] = ['00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2']
  const main = page.getByRole('main')
  const answer = (id: string, name: string) => ({
    ...{ organization_id: id, organization_name: name, can_edit: true, saved: true, updated_at: null, company: {} },
    settings: { header: { name } },
  })
  await page.route('**/rpc/fn_doc_settings_companies*', r =>
    r.fulfill({
      json: [
        { id: one, name: 'First Org' },
        { id: two, name: 'Second Org' },
      ],
    }),
  )
  let silent = true
  await page.route('**/rpc/fn_doc_settings_get*', r => {
    const id = r.request().postDataJSON().p_company
    if (id === one) return r.fulfill({ json: answer(one, 'First Org') })
    return silent
      ? r.fulfill({ status: 500, json: { message: 'no answer' } })
      : r.fulfill({ json: answer(two, 'Second Org') })
  })
  let go = false
  let asked = false
  await page.route('**/rpc/fn_doc_settings_save*', async r => {
    asked = true
    while (!go) await new Promise(next => setTimeout(next, 50))
    await r.fulfill({ json: answer(one, 'First Org') })
  })
  await signIn(page, 'manager')
  await page.goto(addr('/document-settings'))
  const name = main.getByLabel('Organization name')
  await expect(name).toHaveValue('First Org')

  // something typed while the settings are being saved is still to be saved
  const save = main.getByRole('button', { name: /^(SAVE|SAVING…)$/ })
  await name.fill('First Org A')
  await save.click()
  await expect.poll(() => asked).toBe(true)
  await name.fill('First Org AB')
  go = true
  await expect(main.getByText('Document settings saved')).toBeVisible()
  await expect(name).toHaveValue('First Org AB')
  await expect.soft(save).toBeEnabled()

  // the other organization gives no answer
  if (await save.isEnabled()) await save.click()
  await expect(main.getByRole('button', { name: 'SAVE', exact: true })).toBeDisabled() // saved, not still saving
  await main.getByRole('combobox').first().selectOption(two)
  await expect(main.getByText('no answer')).toBeVisible()
  await expect.soft(name).toHaveCount(0)
  silent = false
  const again = main.getByRole('button', { name: 'TRY AGAIN' })
  await expect.soft(again).toBeVisible()
  if (await again.isVisible()) await again.click()
  await expect.soft(name).toHaveValue('Second Org')
})

test('icon library: an uploaded picture shows in the menu for everybody, and goes away again', async ({ page }) => {
  addPerson('illustrator', 'super_admin', 'platform')
  screenSql("delete from public.app_icons where name in ('icon-library', 'map-tilt')")
  const main = page.getByRole('main')
  await signIn(page, 'illustrator')
  await page.goto(addr('/platform/icons'))
  await expect(main.getByRole('heading', { name: /ICONS NEEDED/ })).toBeVisible()
  await expect(main.getByTestId('icon-shipments')).toBeHidden() // every group is closed at first
  await main.getByRole('button', { name: /^SIDE MENU/i }).click()
  await main.getByRole('button', { name: /^MYLOGISTICS/i }).click()
  await expect(main.getByTestId('icon-shipments')).toContainText('SHIPMENTS')
  const search = main.getByRole('searchbox')
  await search.fill('icon library')

  const card = main.getByTestId('icon-icon-library')
  await card.getByRole('button', { name: 'REPLACE' }).click()
  const window = page.getByRole('dialog')
  const save = window.getByRole('button', { name: 'SAVE FOR EVERYONE' })
  await expect(save).toBeDisabled()
  const file = window.getByLabel(/Picture for the dark screen/)
  await file.setInputFiles({ name: 'words.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') })
  await expect(window.getByRole('alert')).toContainText('not a picture')
  await file.setInputFiles('public/icons/v1/dark/globe.webp')
  await window.getByLabel('Note').fill('Books with a map')
  await save.click()
  await expect(window).toBeHidden()
  await expect(card).toContainText('Books with a map')

  // the menu of the next page, and the picture itself
  await page.goto(addr('/admin/translations'))
  const picture = (await page.locator('#byk-own-icons').textContent())?.match(
    /\/icons\/own\/icon-library\/dark\/\d+/,
  )?.[0]
  expect(picture).toBeTruthy()
  const answer = await page.request.get(picture!)
  expect([answer.status(), answer.headers()['content-type']]).toEqual([200, 'image/webp'])
  expect((await page.request.get('/icons/own/map-tilt/dark/1')).status()).toBe(404)

  await page.goto(addr('/platform/icons'))
  await search.fill('icon library')
  await card.getByRole('button', { name: 'REMOVE MY PICTURE' }).click()
  await expect(card.getByRole('button', { name: 'REMOVE MY PICTURE' })).toBeHidden()
  await expect(page.locator('#byk-own-icons')).not.toContainText('icon-library')
})

test('the website editor: undo, nothing is published blindly, and a draft survives a missing answer', async ({
  page,
}) => {
  addPerson('publisher', 'super_admin', 'platform')
  let silent = false
  let published = 0
  await page.route('**/rest/v1/site_content?*', r =>
    silent ? r.fulfill({ status: 500, json: { message: 'no answer' } }) : r.continue(),
  )
  await page.route('**/rpc/fn_publish_site*', r => {
    published++
    return r.fulfill({ json: '2026-01-01T10:00:00Z' })
  })
  await signIn(page, 'publisher')
  await page.goto(addr('/platform/website'))
  const bar = page.getByRole('toolbar', { name: 'Website editor' })
  const style = bar.getByRole('button', { name: 'Style' })
  const mail = page.getByLabel('Email that receives demo requests')
  // the bar is there before its buttons work
  await page.waitForLoadState('networkidle')
  await style.click()
  const first = await mail.inputValue()
  await mail.fill('new@example.com')
  await expect(bar.getByText('Unpublished changes')).toBeVisible()
  await bar.getByRole('button', { name: 'Undo' }).click()
  await expect(mail).toHaveValue(first)
  await bar.getByRole('button', { name: 'Redo' }).click()
  await expect(mail).toHaveValue('new@example.com')

  // nobody can tell whether somebody else has published in the meantime
  silent = true
  await bar.getByRole('button', { name: 'Publish' }).click()
  await expect.soft(page.getByText('Not published: no answer')).toBeVisible()
  expect.soft(published).toBe(0)

  // a draft of a newer version, while the version on the screen cannot be compared
  await page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem('byk-landing-draft') || '{"c":{}}')
    localStorage.setItem('byk-landing-draft', JSON.stringify({ ...kept, base: 'newer' }))
  })
  await page.reload()
  await expect(bar).toBeVisible()
  await page.waitForLoadState('networkidle')
  const kept = () => page.evaluate(() => (localStorage.getItem('byk-landing-draft') || '').includes('"base":"newer"'))
  expect.soft(await kept()).toBe(true)

  silent = false
  await page.evaluate(() => localStorage.removeItem('byk-landing-draft'))
  await page.reload()
  await page.waitForLoadState('networkidle')
  await style.click()
  await mail.fill('last@example.com')
  await bar.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByText('Published. The website shows these changes now.')).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Publish' })).toBeDisabled()
})

test('the start page is changed in place: texts, points, cards, buttons and sections', async ({ page }) => {
  page.on('dialog', d => d.accept())
  addPerson('designer', 'super_admin', 'platform')
  await signIn(page, 'designer')
  await page.goto(addr('/platform/website'))
  const land = page.locator('.byk-land')
  const box = (name: string) => land.getByRole('textbox', { name, exact: true })
  const change = async (at: import('@playwright/test').Locator, text: string) => {
    await at.fill(text)
    await at.blur()
  }
  await change(box('Headline, first line'), 'GOODS')
  await change(box('Footer note'), 'All rights kept')

  // a card: its text, its points, moved, coloured, copied and removed
  const cards = land.locator('.module-card')
  const all = await cards.count()
  const first = cards.first()
  await change(first.getByRole('textbox', { name: 'Card title' }), 'Renamed card')
  const points = first.locator('.module-feature')
  const count = await points.count()
  await first.getByRole('button', { name: '+ Add point' }).click()
  await expect(points).toHaveCount(count + 1)
  await change(points.last().getByRole('textbox'), '')
  await expect(points).toHaveCount(count)
  await first.getByRole('button', { name: 'Colour #22C55E' }).click()
  await expect(first).toHaveCSS('--c', '#22C55E')
  await first.getByRole('button', { name: 'Duplicate' }).click()
  await expect(cards).toHaveCount(all + 1)
  await first.getByRole('button', { name: 'Remove card' }).click()
  await first.getByRole('button', { name: 'Move later' }).click()
  await expect(cards.nth(1)).toContainText('Renamed card')
  await land.locator('.modules-grid').getByRole('button', { name: '+ Add card' }).click()
  await expect(cards.last()).toContainText('New card')

  // the small cards, and the icon of a feature
  await land.getByRole('button', { name: '+ Add', exact: true }).click()
  await expect(land.locator('.cdz-card').last()).toContainText('Item name')
  await change(land.locator('.cdz-card').last().getByRole('textbox', { name: 'Name' }), 'Free zone')
  await land.locator('.features-grid').getByRole('button', { name: '+ Add card' }).click()
  const feature = land.locator('.feature-card').last()
  await feature.getByLabel('Icon').selectOption({ index: 2 })
  await change(feature.getByRole('textbox', { name: 'Card text' }), 'Faster at the port')

  // sections: named in the menu, moved, hidden, shown and removed
  const sections = land.locator('section')
  const rail = (n: number) => sections.nth(n).getByRole('toolbar', { name: /^Section tools/ })
  await rail(0).getByLabel('In menu as').fill('What we do')
  await expect(land.locator('.nav-links')).toContainText('What we do')
  await expect(rail(0).getByRole('button', { name: 'Move section up' })).toBeDisabled()
  await rail(0).getByRole('button', { name: 'Move section down' }).click()
  await expect(sections.nth(1)).toHaveClass(/modules-section/)
  const shown = await sections.count()
  await rail(1).getByRole('button', { name: 'Hide' }).click()
  await expect(sections).toHaveCount(shown - 1)
  await expect(land.locator('.nav-links')).not.toContainText('What we do')
  await land.getByRole('button', { name: 'Show on page' }).click()
  await change(land.locator('.cta-section').getByRole('textbox', { name: 'Closing headline' }), 'Start today')
  await land.locator('.cdz-section').getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(land.locator('.cdz-section')).toHaveCount(0)

  // everything is kept in the draft of this browser, as it was typed: lines shown in capitals are not saved in capitals
  await expect.poll(() => page.evaluate(() => localStorage.getItem('byk-landing-draft') || '')).toContain('Start today')
  await page.reload()
  for (const text of ['GOODS', 'All rights kept', 'Renamed card', 'Faster at the port', 'Start today'])
    await expect.soft(land.getByText(text, { exact: true }).first()).toBeVisible()
  await expect(sections.nth(0)).toHaveClass(/modules-section/)
  await page.evaluate(() => localStorage.removeItem('byk-landing-draft'))
})

test('details of a good: nothing of one is saved under another, and typed fields stay', async ({ page }) => {
  const main = page.getByRole('main')
  const answer = (code: string, brand: string) => ({
    item: {
      item_code: code,
      description: 'Name of ' + code,
      type_code: 'RAW',
      status: 'ACTIVE',
      base_uom: 'PCS',
      brand,
    },
    ...{ customers: [], substitutes: [], packs: [], files: [], prices: [], stock: [], substitute_for: [] },
  })
  let letB = () => {}
  const slowB = new Promise<void>(r => (letB = r))
  await page.route('**/rpc/fn_itemx_get*', async r => {
    const code = r.request().postDataJSON().p_item
    if (code === 'GOOD-B') await slowB
    await r.fulfill({ json: answer(code, code === 'GOOD-A' ? 'Brand A' : 'Brand B') })
  })
  await page.route('**/rpc/fn_itemx_item_search*', r =>
    r.fulfill({ json: [{ code: 'GOOD-B', name: 'Second', type: 'RAW' }] }),
  )
  let go = false
  let asked = 0
  await page.route('**/rpc/fn_itemx_save*', async r => {
    asked++
    while (!go) await new Promise(next => setTimeout(next, 50))
    await r.fulfill({ json: answer('GOOD-A', r.request().postDataJSON().p_data.item.brand) })
  })
  await page.route('**/storage/v1/object/**', r => r.fulfill({ json: { Key: 'x', Id: 'x', path: 'x' } }))
  await page.route('**/rpc/fn_itemx_file_add*', r => r.fulfill({ json: 1 }))
  await signIn(page, 'manager')
  await page.goto(addr('/admin/goods&services/setup?item=GOOD-A'))
  const brand = main.getByLabel('BRAND', { exact: true })
  await expect(main.getByText('Name of GOOD-A')).toBeVisible()
  await expect(async () => {
    const folded = main.getByRole('button', { name: 'EXPAND' })
    // the parts of the page are there: before that, nothing is folded either
    expect(await main.getByRole('button', { name: /^(EXPAND|COLLAPSE)$/ }).count()).toBeGreaterThan(0)
    while (await folded.count()) await folded.first().click()
    await expect(brand).toBeVisible({ timeout: 500 })
  }).toPass()

  // a file is added while something is typed
  await brand.fill('Typed')
  const file = { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') }
  await main.locator('input[type=file]').first().setInputFiles(file)
  await expect(page.getByText('File added')).toBeVisible()
  await page.waitForTimeout(300)
  await expect.soft(brand).toHaveValue('Typed')

  // typed while it is being saved
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect.poll(() => asked).toBe(1)
  await brand.fill('Typed later')
  go = true
  await expect(page.getByText('Goods/service details saved')).toBeVisible()
  await expect.soft(brand).toHaveValue('Typed later')

  // another one is picked, and its answer takes a while
  await main.getByPlaceholder('Search goods/service code or name…').fill('second')
  await main.getByText('Second', { exact: true }).click()
  await page.waitForTimeout(300)
  await expect.soft(main.getByRole('button', { name: 'SAVE', exact: true })).toHaveCount(0)
  letB()
  await expect(main.getByText('Name of GOOD-B')).toBeVisible()
})

test('details of a good: every part is saved, shown again, and an unfinished line is not left out', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const code = `DET-${Date.now()}`
  const mine = `organization_uid = (select core.tenant_org(tenant_id) from public.users where username = 'manager')`
  const stored = (table: string, q: string) =>
    screenSql(`select ${q} from goods_services.${table} where ${mine} and item_code = '${code}'`)
  screenSql(`select goods_services.ensure_item_types(core.tenant_org(tenant_id)) from public.users where username = 'manager';
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
    select core.tenant_org(tenant_id), c, 'Goods ' || c, 'UNSORTED', 'PCS', 'DRAFT'
      from public.users, (values ('${code}'), ('${code}-B')) v(c) where username = 'manager'`)
  const field = (name: string) => main.getByLabel(name, { exact: true })
  const save = main.getByRole('button', { name: 'SAVE', exact: true })
  const unfold = () =>
    expect(async () => {
      const folded = main.getByRole('button', { name: 'EXPAND' })
      expect(await main.getByRole('button', { name: /^(EXPAND|COLLAPSE)$/ }).count()).toBeGreaterThan(0)
      while (await folded.count()) await folded.first().click()
      await expect(field('BRAND')).toBeVisible({ timeout: 500 })
    }).toPass()
  await signIn(page, 'manager')
  await page.goto(addr('/admin/goods&services/setup?item=') + code)
  await unfold()

  // what it is, dangerous goods, size and origin
  await field('BRAND').fill('Harbour')
  await field('MANUFACTURER PART NO.').fill('HB-1')
  await field('E-INVOICE CODE TYPE').selectOption('EGS')
  await field('E-INVOICE GOODS/SERVICE CODE').fill('eg-1')
  await expect(field('UN NUMBER')).toBeDisabled()
  await field('DANGEROUS GOODS').check()
  await field('UN NUMBER').fill('UN 1993')
  await field('DG CLASS').selectOption('3')
  await field('PACKING GROUP').selectOption('II')
  await field('LENGTH (M)').first().fill('1.2')
  await field('WIDTH (M)').first().fill('0.8')
  await field('HEIGHT (M)').first().fill('0.5')
  await field('MAX STACK').first().fill('4')
  await field('DEFAULT COUNTRY OF ORIGIN').selectOption('EG')
  await field('EXPORT CONTROL CLASS (ECCN)').fill('ear99')
  await field('DUAL-USE GOODS').check()

  // making it and keeping it on stock
  const use = main.getByLabel('USE', { exact: true })
  await use.nth(0).check()
  await field('SHELF LIFE (DAYS)').fill('365')
  await use.nth(1).check()
  await field('REORDER POINT').fill('50')
  await field('DEFAULT BIN').fill('A-01')
  await use.nth(2).check()
  await field('DEFAULT DURATION').fill('2')
  await expect(field('DURATION UNIT')).toHaveValue('HOUR')
  await field('SUBSCRIPTION (BILLED EVERY PERIOD)').check()
  await expect(field('BILLING PERIOD')).toHaveValue('MONTH')

  // a pack without its quantity is told, and nothing is saved until it is there
  const add = main.getByRole('button', { name: '+ ADD', exact: true })
  await add.nth(0).click()
  await main.getByPlaceholder('CTN').fill('ctn 1')
  await save.click()
  await expect(page.getByText('A line is not finished: fill it in or remove it')).toBeVisible()
  expect(stored('goods_services', 'brand')).toBe('')
  await main
    .getByRole('row')
    .filter({ has: page.getByPlaceholder('CTN') })
    .locator('input[type=number]')
    .first()
    .fill('12')

  // a good that can take its place
  await add.nth(2).click()
  const other = main.getByRole('row').filter({ has: page.locator('input[type=date]') })
  await other
    .locator('input')
    .first()
    .fill(code + '-B')
  await main.getByText('Goods ' + code + '-B', { exact: true }).click()
  await save.click()
  await expect(page.getByText('Goods/service details saved')).toBeVisible()
  expect(
    stored(
      'goods_services',
      "concat_ws('|', brand, einvoice_code, un_number, dg_class, packing_group, trim_scale(width_m), max_stack)",
    ),
  ).toBe('Harbour|EG-1|1993|3|II|0.8|4')
  expect(stored('goods_services_manufacture', 'shelf_life_days')).toBe('365')
  expect(stored('goods_services_trade', 'trim_scale(reorder_point) || default_bin')).toBe('50A-01')
  expect(stored('goods_services_service', 'duration_unit || billing_period')).toBe('HOURMONTH')
  expect(stored('goods_services_pack', 'pack_code || trim_scale(qty_in_base)')).toBe('CTN112')
  expect(stored('goods_services_substitute', 'substitute_code')).toBe(code + '-B')

  // shown again after the page is opened anew; what is switched off or removed is gone
  await page.reload()
  await unfold()
  await expect(field('BRAND')).toHaveValue('Harbour')
  await expect(field('UN NUMBER')).toHaveValue('1993')
  await expect(field('REORDER POINT')).toHaveValue('50')
  await field('DANGEROUS GOODS').uncheck()
  await expect(field('UN NUMBER')).toHaveValue('')
  await use.nth(1).uncheck()
  await main.getByRole('button', { name: 'REMOVE', exact: true }).first().click()
  await save.click()
  await expect(page.getByText('Goods/service details saved')).toBeVisible()
  expect(stored('goods_services', "is_hazardous || coalesce(un_number, '-')")).toBe('false-')
  expect(stored('goods_services_trade', 'count(*)') + stored('goods_services_pack', 'count(*)')).toBe('00')
  expect(stored('goods_services_manufacture', 'count(*)')).toBe('1')
})

// These use the same organization, and the first one switches its rule of two people off: one after another.
test.describe('customs with a second person', () => {
  test.describe.configure({ mode: 'default' })

  test('guarantees and claims: a guarantee, the duty paid, and a claim from draft to money received', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`)) // required boxes have a star
    const save = () => form.getByRole('button', { name: 'SAVE', exact: true }).click()
    const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `Q${Date.now() % 1000000}`
    const claims = (q: string) =>
      screenSql(`select ${q} from cst.claim c, lateral (select sum(amount) as claimed from cst.claim_line l where l.claim_id = c.id) l,
      lateral (select sum(amount) filter (where action = 'DECIDE') as approved, sum(rejected) as rejected,
        sum(amount) filter (where action = 'RECEIVE') as received from cst.claim_event e where e.claim_id = c.id) e where claim_no = '${no}'`)
    // an import with an estimate of the duty and an export, both released by customs
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'EDF', 'Export support', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'EDF')`)
    const lines = [{ hs_code: '110100', description: 'Flour', quantity: 10, uom: 'KG', customs_value: 1000 }]
    const both = {
      country_code: 'EG',
      currency: 'EGP',
      fx_rate: 1,
      status: 'RELEASED',
      released_at: '2026-12-10',
      lines,
    }
    const icd = {
      ...both,
      ...PLACES,
      decl_type: 'ICD',
      regime: 'HOME_USE',
      declaration_no: `ICD-${no}`,
      acid_no: '1234567890123456789',
    }
    const ecd = {
      ...both,
      ...PLACES,
      decl_type: 'ECD',
      regime: 'EXPORT',
      declaration_no: `ECD-${no}`,
      ucr_no: '2026000000000000019',
    }
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('EDF', true),
      public.fn_cst_declaration_save('${JSON.stringify(icd)}'), public.fn_cst_declaration_save('${JSON.stringify(ecd)}')`)
    screenSql(`
    insert into cst.reg_source (module, jurisdiction, authority, regulation, says, evidence)
    select 'EDF', 'EG', 'Fund', 'Rule ${no}', 'Only for the test', 'NONE'`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/claims'))

    // a guarantee: more than is free cannot be used, and a use is taken back with a reason
    await tab('GUARANTEES')
    await main.getByRole('button', { name: '+ NEW GUARANTEE' }).click()
    await field('GUARANTEE NUMBER').fill(no)
    await field('AMOUNT').fill('1000')
    await field('FIRST DAY').fill('2026-01-01')
    await save()
    await expect(form).toHaveCount(0)
    const row = main.locator('tr', { hasText: no }).first()
    await expect(row).toContainText('1,000.00 EGP')
    await row.getByRole('button', { name: 'USE OR RELEASE' }).click()
    await field('AMOUNT').fill('1500')
    await save()
    await expect(page.getByText('Only 1000.00 of this guarantee is free')).toBeVisible()
    await field('AMOUNT').fill('400')
    await save()
    await expect(form).toHaveCount(0)
    await expect(row).toContainText('600.00')
    await row.getByRole('button', { name: 'HISTORY' }).click()
    await main.getByRole('button', { name: 'REVERSE' }).click()
    await main.getByLabel('Reason').fill('typed twice')
    await main.getByRole('button', { name: 'REVERSE' }).click()
    // giving money of a guarantee back counts only when a second person agreed
    await expect(row).toContainText('Waits for a second person')
    await expect(row).toContainText('600.00')
    addPerson('second_guarantee', 'stakeholder_user', 'manager')
    screenSql(`insert into ops.work_role_grant (tenant_id, user_id, role_code)
        select tenant_id, id, 'CUSTOMS_MANAGER' from public.users where username = 'second_guarantee';
      select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
        from public.users where username = 'second_guarantee';
      select public.fn_rcv_guarantee_step(jsonb_build_object('id', r.id, 'action', 'APPROVE')) from cst.guarantee_request r
        join cst.guarantee g on g.id = r.guarantee_id where g.guarantee_no = '${no}' and r.status = 'PROPOSED';
      update ops.work_role_grant set ended_at = now(), ended_why = 'End of the test' where user_id = md5('second_guarantee')::uuid`)
    await page.reload()
    await tab('GUARANTEES')
    await expect(row).toContainText('1,000.00')
    await row.getByRole('button', { name: 'HISTORY' }).click()
    await expect(main.getByText('REVERSED', { exact: true })).toBeVisible()

    // the duty really paid stands beside the estimate
    await tab('PAID DUTY')
    const paid = main.locator('tr', { hasText: `ICD-${no}` })
    await paid.getByRole('button', { name: 'RECORD PAYMENT' }).click()
    await field('CUSTOMS RECEIPT').fill('R-77')
    await field('Paid duty for line 1').fill('48.50')
    await save()
    await expect(form).toHaveCount(0)
    await expect(paid).toContainText('48.50 EGP')
    await expect(paid).toContainText('R-77')

    // a claim: 8% of 900 of the 1,000 exported
    await tab('CLAIMS')
    await main.getByRole('button', { name: '+ CLAIM EXPORT SUPPORT' }).click()
    await field('CLAIM NUMBER').fill(no)
    await field('SUPPORT PROGRAMME').fill('Programme ' + no)
    await field(`Value for ECD-${no} / 1`).fill('900')
    await field(`Rate for ECD-${no} / 1`).fill('8')
    await expect(form).toContainText('72.00')
    await save()
    await expect(form).toHaveCount(0)
    expect(claims('trim_scale(claimed) || status')).toBe('72DRAFT')
    const mine = main.locator('tr', { hasText: no }).first()
    await mine.getByRole('button', { name: 'OPEN' }).click()
    const step = async (name: string, fill: Record<string, string> = {}) => {
      await main.getByRole('button', { name, exact: true }).click()
      for (const [label, value] of Object.entries(fill)) await field(label).fill(value)
      await save()
    }
    await step('Send for approval')
    await expect(mine).toContainText('Waits for approval')

    // a paper of the claim: the storage of the test keeps only the name of the file
    await page.route('**/storage/v1/object/**', r => {
      const path = decodeURIComponent(r.request().url().split('/object/documents/')[1] || '')
      if (r.request().method() === 'POST' && path)
        screenSql(
          `insert into storage.objects (bucket_id, name, metadata) values ('documents', '${path}', '{"size": 2048, "mimetype": "application/pdf"}')`,
        )
      return r.fulfill({ json: { Key: path } })
    })
    await main.getByLabel('Kind of paper').selectOption('EXPORT')
    await main
      .getByLabel('Paper of the claim')
      .setInputFiles({ name: 'export.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') })
    const paper = main.locator('tr', { hasText: 'export.pdf' }).last()
    await expect(paper).toContainText('2 KB')
    await paper.getByRole('button', { name: 'TAKE OUT' }).click()
    await paper.getByLabel('Reason').fill('wrong page')
    await paper.getByRole('button', { name: 'TAKE OUT' }).click()
    await expect(paper).toContainText('Taken out: wrong page')

    // the one who prepared it cannot approve it, unless the manager switches the rule off
    await step('Approve', { REASON: 'agreed' })
    await expect(page.getByText('Another person than the one who prepared the claim has to approve it')).toBeVisible()
    await form.getByRole('button', { name: 'CANCEL' }).click()
    await tab('OVERVIEW')
    const two = main.getByRole('switch', { name: 'Two people for every claim' })
    await two.click()
    await expect(two).not.toBeChecked()
    await tab('CLAIMS')
    await mine.getByRole('button', { name: 'OPEN' }).click()
    await step('Approve', { REASON: 'agreed' })
    await expect(mine).toContainText('Approved by us')
    // its rule has no confirmed source: it goes to the authority only with an exception that another person approved
    await step('Record that it was sent', { REFERENCE: 'S-1' })
    await expect(page.getByText(/exception/i).first()).toBeVisible()
    await form.getByRole('button', { name: 'CANCEL' }).click()
    screenSql(`with u as (select tenant_id from public.users where username = 'manager'),
      e as (insert into cst.rule_exception (tenant_id, exception_no, legal_basis, reason, valid_until, status, decided_at)
        select tenant_id, 'E${no}', 'Letter', 'Test', (now() at time zone 'Africa/Cairo')::date + 30, 'APPROVED', now() from u returning id, tenant_id)
      insert into cst.rule_exception_item (exception_id, tenant_id, about, about_id, rule, label)
        select e.id, e.tenant_id, x.about, x.about_id, x.rule, x.label from e, cst.fn_unconfirmed(e.tenant_id) x
          join cst.claim c on c.id = x.about_id where c.claim_no = '${no}'`)
    await step('Record that it was sent', { REFERENCE: 'S-1' })
    await expect(mine).toContainText('Sent')
    await step('Record the decision', { 'APPROVED AMOUNT': '60', 'REFUSED AMOUNT': '12', REFERENCE: 'L-1' })
    await expect(mine).toContainText('60.00')
    await step('Record money received', { AMOUNT: '61', REFERENCE: 'B-1' })
    await expect(page.getByText('Only 60.00 is still to be received')).toBeVisible()
    await field('AMOUNT').fill('45')
    await save()
    await expect(form).toHaveCount(0)
    expect(claims("status || trim_scale(approved) || '/' || trim_scale(rejected) || '/' || trim_scale(received)")).toBe(
      'PART_APPROVED60/12/45',
    )

    // the same export in a period of a qualified zone: nobody has said yet whether the two go together
    screenSql(`with t as (select tenant_id as id from public.users where username = 'manager'),
      f as (insert into cst.qiz_facility (tenant_id, name) select id, 'Pair ${no}' from t returning id, tenant_id),
      p as (insert into cst.qiz_period (tenant_id, facility_id, first_day, last_day, currency) select tenant_id, id, '2026-01-01', '2026-12-31', 'EGP' from f returning id, tenant_id)
    insert into cst.qiz_entry (period_id, tenant_id, kind, day, partner, document_ref, amount, currency, declaration_line_id)
      select p.id, p.tenant_id, 'EXPORT', '2026-06-01', 'Buyer', 'PAIR-${no}', 1, 'EGP', l.id from p, cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.declaration_no = 'ECD-${no}' limit 1`)
    await tab('WHAT GOES TOGETHER')
    const twice = main.locator('tr', { hasText: `ECD-${no}` })
    await expect(twice).toContainText(`PAIR-${no}`)
    await expect(twice).toContainText('Has to be checked')

    // the money of the organization, and the sources nobody confirmed
    await tab('OVERVIEW')
    await expect(main.getByText('APPROVED, NOT RECEIVED')).toBeVisible()
    await tab('LEGAL SOURCES')
    await expect(main.locator('tr', { hasText: `Rule ${no}` })).toContainText('Unverified')
    await expect(main.getByRole('button', { name: '+ NEW SOURCE' })).toHaveCount(0)
  })

  test('machinery released temporarily: the charge of the months, a payment, and the day it left', async ({ page }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const save = () => form.getByRole('button', { name: 'SAVE', exact: true }).click()
    const no = `T${Date.now() % 1000000}`
    // customs released it 5 days ago; its duty is 1,000
    const icd = {
      ...{ ...PLACES, decl_type: 'ICD', regime: 'TEMP_ADMISSION', declaration_no: no, acid_no: '1234567890123456789' },
      ...{ country_code: 'EG', currency: 'EGP', fx_rate: 1, status: 'RELEASED' },
      ...{ released_at: daysAgo(5), lodged_at: daysAgo(6) },
      lines: [{ hs_code: '110100', description: 'Press', quantity: 1, uom: 'KG', customs_value: 9000 }],
    }
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'TAD', 'Temporary admission', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'TAD');
    with s as (insert into cst.reg_source (module, jurisdiction, authority, regulation, says)
      values ('TAD', 'EG', 'Customs', 'Law ${no}', 'Only for the test') returning id)
    insert into cst.machine_rule (jurisdiction, kind, month_pct, year_pct, source_id, effective_from)
      select 'EG', 'GENERAL', 2, 20, id, '2020-01-01' from s where not exists (select 1 from cst.machine_rule)`)
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('TAD', true), public.fn_cst_declaration_save('${JSON.stringify(icd)}')`)
    screenSql(`with l as (select l.id, l.tenant_id from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.declaration_no = '${no}')
      insert into cst.declaration_tax (line_id, tenant_id, tax_type, base, amount) select id, tenant_id, 'DUTY', 9000, 1000 from l
      on conflict (line_id, tax_type) do update set amount = 1000`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/claims'))
    await main.getByRole('button', { name: 'MACHINERY', exact: true }).click()
    await main.getByRole('button', { name: '+ NEW MACHINE' }).click()
    await field('IMPORT LINE').selectOption({ label: `${no} / 1 · Press · ${daysAgo(5)} · 1 KG` })
    await save()
    await expect(page.getByText('Enter the name of the machine')).toBeVisible()
    await field('NAME').fill(`Press ${no}`)
    await save()
    await expect(form).toHaveCount(0)
    const row = main.locator('tr', { hasText: no }).first()
    await expect(row).toContainText('20.00 EGP') // one started month: 2 % of 1,000
    await row.getByRole('button', { name: 'RECORD PAYMENT' }).click()
    await expect(field('AMOUNT')).toHaveValue('20')
    await field('CUSTOMS RECEIPT').fill('R-5')
    await save()
    await expect(form).toHaveCount(0)
    await expect(row).toContainText('0.00 EGP')
    // where it stands; while it is missing it cannot leave
    const happened = async (what: string, place?: string) => {
      await main.getByRole('button', { name: 'WHERE IT IS', exact: true }).click()
      await field('WHAT HAPPENED').selectOption({ label: what })
      if (place) await field('PLACE').fill(place)
      else await field('NOTE').fill('Not at the count')
      await save()
      await expect(form).toHaveCount(0)
    }
    await row.getByRole('button', { name: 'OPEN', exact: true }).click()
    await happened('Moved', `Hall 2 ${no}`)
    await expect(row).toContainText(`Hall 2 ${no}`)
    await happened('Missing')
    await expect(row).toContainText('Missing')
    await happened('Found again', `Yard ${no}`)
    await expect(row).toContainText(`Yard ${no}`)
    const line = main.locator('tr', { hasText: `${no} / 1` }).last()
    await expect(line.getByRole('cell')).toHaveText([
      `${no} / 1`,
      '1 KG',
      '1 KG',
      '1 KG',
      '0 KG',
      '0 KG',
      '0 KG',
      '0 KG',
    ])
    await row.getByRole('button', { name: 'CLOSE', exact: true }).click()
    await row.getByRole('button', { name: 'EDIT', exact: true }).click()
    await field('HOW IT LEFT').selectOption({ label: 'Exported again' })
    await save()
    await expect(page.getByText('Enter how the machine left, the day and the declaration together')).toBeVisible()
    await field('LEFT ON').fill(daysAgo(1))
    await field('CUSTOMS DECLARATION').fill('E-7')
    await save()
    await expect(form).toHaveCount(0)
    await expect(row).toContainText('E-7')
    await row.getByRole('button', { name: 'OPEN', exact: true }).click()
    await expect(main.locator('tr', { hasText: 'R-5' }).last()).toContainText('20.00')
  })

  test('a settlement with customs: the charge for each month, a second person, assessed, paid and closed; and a fiscal year', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`)).last()
    const press = (name: string) => form.getByRole('button', { name, exact: true }).last().click()
    const no = `S${Date.now() % 1000000}`
    const icd = {
      ...{ ...PLACES, decl_type: 'ICD', regime: 'TEMP_ADMISSION', declaration_no: `${no}A` },
      ...{ acid_no: '1234567890123456789', country_code: 'EG', currency: 'EGP', fx_rate: 1, status: 'RELEASED' },
      ...{ released_at: daysAgo(70), lodged_at: daysAgo(75) },
      lines: [{ hs_code: '110100', description: 'Yarn', quantity: 100, uom: 'KG', customs_value: 20000 }],
    }
    const manager = (sql: string, who = 'manager') =>
      screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = '${who}'; ${sql}`)
    manager(`select public.fn_module_save('CST', true), public.fn_cst_declaration_save('${JSON.stringify(icd)}')`)
    screenSql(`with l as (select l.id, l.tenant_id from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.declaration_no = '${no}A')
      insert into cst.declaration_tax (line_id, tenant_id, tax_type, base, rate_pct, amount, is_estimate)
        select id, tenant_id, k, 20000, r, a, false from l, (values ('DUTY', 10, 2000), ('VAT', 14, 3080)) x (k, r, a)
      on conflict (line_id, tax_type) do update set amount = excluded.amount, rate_pct = excluded.rate_pct, is_estimate = false;
    update cst.compliance_setting set two_people = true where true`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/settlements'))

    // half of the duty has to be settled: 1,000 for three started months at 1.5 % = 45, and 14 % VAT on that = 6.30
    await main.getByRole('button', { name: '+ NEW SETTLEMENT' }).click()
    await field('NUMBER OF THIS SETTLEMENT').fill(no)
    await field('LINE OF THE IMPORT DECLARATION').selectOption({ label: `${no}A / 1 · Yarn · ${daysAgo(75)}` })
    await field('WHY IT HAS TO BE SETTLED').fill('More was used than accepted')
    await field('DUTY THAT IS DUE').fill('3000')
    await press('SAVE')
    await expect(page.getByText(/The duty of this line is 2,?000/)).toBeVisible()
    await field('DUTY THAT IS DUE').fill('1000')
    await press('SAVE')
    await expect(form).toHaveCount(0)
    const row = main.locator('tr', { hasText: no })
    await expect(row).toContainText('45.00')
    await expect(row).toContainText('6.30')
    await expect(row).toContainText('1,051.30')

    // reviewed; the person who prepared it does not approve it
    await row.getByRole('button', { name: 'SHOW' }).click()
    await press('REVIEWED')
    await press('APPROVE')
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    addPerson('second_checker', 'logistics_director', 'manager')
    const colleague = (action: string) =>
      manager(
        `select public.fn_stl_step(jsonb_build_object('id', id, 'action', '${action}')) from cst.settlement where settlement_no = '${no}'`,
        'second_checker',
      )
    colleague('APPROVE')
    const again = async () => {
      await page.reload()
      await row.getByRole('button', { name: 'SHOW' }).click()
    }
    await again()
    await press('SEND TO CUSTOMS')
    await field('NUMBER OF THE PAPER').fill('SUB-1')
    await field('NOTE').fill('Customs asked for this rate')
    await press('SAVE')
    // nobody confirmed the rule: a note does not send it, an exception that another person approved does
    await expect(page.getByText(/No official source confirms the rule behind this yet/)).toBeVisible()
    await page.reload()
    await main.getByRole('button', { name: 'EXCEPTIONS', exact: true }).click()
    await main.locator('tr', { hasText: no }).getByRole('button', { name: 'WRITE AN EXCEPTION' }).click()
    await field('NUMBER OF THIS EXCEPTION').fill(`E${no}`)
    await field('LEGAL BASIS').fill('Letter 12 of customs')
    await field('REASON').fill('Customs asked for this rate')
    await field('LAST DAY').fill(daysAgo(-10))
    await press('SAVE')
    await expect(form).toHaveCount(0)
    const exception = main.getByRole('region', { name: `E${no}` })
    await expect(exception).toContainText('You prepared this: another person has to approve it')
    manager(
      `insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path) select tenant_id, 'RULE_EXCEPTION', id, 'DECISION', 'letter.pdf', tenant_id || '/papers/' || id || '/letter.pdf' from cst.rule_exception where exception_no = 'E${no}';
      update cst.settlement set prepared_by = null where settlement_no = '${no}';
      select public.fn_exc_step(jsonb_build_object('id', id, 'action', 'APPROVE')) from cst.rule_exception where exception_no = 'E${no}'`,
      'second_checker',
    )
    await again()
    await press('SEND TO CUSTOMS')
    await expect(form.getByText(`E${no} · ${daysAgo(-10)}`).last()).toBeVisible()
    await field('NUMBER OF THE PAPER').fill('SUB-1')
    await press('SAVE')
    await expect(form.getByText('Sent to customs').first()).toBeVisible()

    // customs asks for less than was calculated: its own amounts count from now on
    await press('ASSESSMENT OF CUSTOMS')
    await field('NUMBER OF THE PAPER').fill('AS-1')
    await field('DUTY THAT IS DUE').fill('900')
    await field('ADDITIONAL MONTHLY CHARGE').fill('40')
    await field('VAT ON THE MONTHLY CHARGE').fill('5.60')
    await press('SAVE')
    await expect(form.getByText('Assessed by customs').first()).toBeVisible()
    colleague('ACCEPT')
    colleague('AUTHORISE')
    await again()
    await press('WRITE A PAYMENT DOWN')
    await field('NUMBER OF THE RECEIPT').fill(`RC-${no}`)
    await field('DUTY THAT IS DUE').fill('900')
    await field('ADDITIONAL MONTHLY CHARGE').fill('40')
    await field('VAT ON THE MONTHLY CHARGE').fill('5.60')
    await press('SAVE')
    await expect(form.getByText('Fully paid')).toBeVisible()
    await press('CLOSED BY CUSTOMS')
    await field('NUMBER OF THE PAPER').fill('CL-1')
    await press('SAVE')
    await expect(page.getByText('Add the document of the authority first')).toBeVisible()

    // a fiscal year of any days, its first month closed and opened again with a reason
    const year = 1950 + (Date.now() % 50) // the next test has the year 2001 for itself
    await page.goto(addr('/customs/yearly'))
    await main.getByRole('button', { name: '+ NEW FISCAL YEAR' }).click()
    await field('NAME OF THE YEAR').fill(no)
    await field('FIRST DAY').fill(`${year}-07-01`)
    await field('LAST DAY').fill(`${year + 1}-06-30`)
    await press('SAVE')
    await expect(form).toHaveCount(0)
    await main.getByLabel('FISCAL YEAR').selectOption({ label: no })
    const month = main.locator('tr', { hasText: `${year}-07-31` })
    await month.getByRole('button', { name: 'CLOSE', exact: true }).click()
    await expect(month).toContainText('Closed')
    await month.getByRole('button', { name: 'REOPEN' }).click()
    await month.getByLabel('Reason').fill('a lot came late')
    await month.getByRole('button', { name: 'REOPEN' }).click()
    await expect(month).toContainText('Open')
    await expect(main.getByText('a lot came late')).toBeVisible()
    await main.getByRole('button', { name: 'YEARLY REPORT', exact: true }).click()
    await main.getByRole('button', { name: 'PREPARE THE REPORT' }).click()
    await expect(page.getByText('Nothing was made in this year: write down the production first')).toBeVisible()
    await expect(main.locator('tr', { hasText: 'Fiscal year opened' })).toContainText('Done')
    await expect(main.locator('tr', { hasText: 'Approval by management' })).toContainText('Not done')
  })

  test('one production order with two imports: the share of each is written down and approved by a second person', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const no = `W${Date.now() % 1000000}`
    const icd = (part: string, month: string) => ({
      ...{ ...PLACES, decl_type: 'ICD', regime: 'TEMP_ADMISSION', declaration_no: no + part, currency: 'EGP' },
      ...{ acid_no: '1234567890123456789', country_code: 'EG', fx_rate: 1, status: 'RELEASED' },
      ...{ lodged_at: `2001-${month}-10`, released_at: `2001-${month}-12` },
      lines: [
        { hs_code: '110100', description: 'Yarn', item_code: `${no}M`, quantity: 300, uom: 'KG', customs_value: 9000 },
      ],
    })
    const asPerson = (sql: string, who = 'manager') =>
      screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = '${who}'; ${sql}`)
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'ICA', 'Industrial control', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'ICA');
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
      select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), '${no}' || x, '${no}' || x, 'UNSORTED', 'KG', 'DRAFT' from public.users, unnest('{M,P}'::text[]) x where username = 'manager'`)
    const order = `(select id from cst.making_order where order_no = '${no}')`
    const issue = (part: string, qty: number) =>
      `select public.fn_ica_move_save(jsonb_build_object('order_id', ${order}, 'kind', 'ISSUE', 'item_code', '${no}M', 'lot_no', (select z.lot_no from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id where d.declaration_no = '${no}${part}'), 'qty', ${qty}, 'moved_on', '2001-05-05'))`
    asPerson(`select public.fn_module_save('CST', true), public.fn_module_save('ICA', true),
      public.fn_cmp_site_save(null, '{"site_code": "SH1", "place": "UNL:EGZZP", "name_en": "Store of shared orders", "customs_regime": "DOMESTIC"}') is not null,
      public.fn_cst_declaration_save('${JSON.stringify(icd('A', '01'))}'), public.fn_cst_declaration_save('${JSON.stringify(icd('B', '04'))}');
    select public.fn_cmp_icd_receive(null, id, 'SH1') is not null from cst.declaration where declaration_no in ('${no}A', '${no}B');
    select public.fn_ica_order_save('{"order_no": "${no}", "item_code": "${no}P", "planned": 100, "started_on": "2001-05-01"}');
    ${issue('A', 150)}; ${issue('B', 50)};
    with n as (insert into cst.norm (tenant_id, layer, norm_no, item_code, uom, valid_from, status, document_no, document_on, approved_at)
        select tenant_id, 'ACCEPTED', '${no}', '${no}P', 'KG', '2001-01-01', 'DRAFT', '${no}', '2001-01-01', now() from public.users where username = 'manager' returning id, tenant_id)
      insert into cst.norm_line (norm_id, tenant_id, line_no, item_code, net_qty, gross_qty, uom) select id, tenant_id, 1, '${no}M', 1, 1.8, 'KG' from n;
    update cst.norm set status = 'APPROVED' where norm_no = '${no}';
    select public.fn_ica_order_step(jsonb_build_object('id', ${order}, 'action', 'FINISH', 'produced', 100, 'day', '2001-05-31'));
    select public.fn_fyr_save('{"code": "${no}", "starts_on": "2001-01-01", "ends_on": "2001-12-31"}');
    update cst.compliance_setting set two_people = true where true`)
    addPerson('second_checker', 'logistics_director', 'manager')
    await signIn(page, 'manager')
    await page.goto(addr('/customs/yearly'))
    await main.getByRole('button', { name: 'SHARED ORDERS', exact: true }).click()
    await main.getByLabel('FISCAL YEAR').selectOption({ label: no })

    // both imports are shown with what they gave, and nothing counts as too much yet
    const shared = main.getByRole('region', { name: `${no} ${no}M` })
    await expect(shared.getByText('No approved share')).toBeVisible()
    await expect(shared.locator('tr', { hasText: `${no}A / 1` })).toContainText('150')
    await shared.getByRole('button', { name: 'WRITE A SHARE DOWN' }).click()
    await form.getByLabel(/^HOW IT IS DIVIDED/).selectOption({ label: 'A quantity for each import' })
    await form.getByLabel(/^NUMBER OF THE PAPER/).fill('SH-1')
    await form.getByLabel(/^WHAT THE SHARES ARE BASED ON/).fill('Decision of the authority')
    await form.getByLabel(`${no}A / 1`).fill('130')
    await form.getByLabel(`${no}B / 1`).fill('40')
    await form.getByRole('button', { name: 'SAVE' }).click()
    await expect(page.getByText('The shares are 170 together, and 180 are accepted for this order')).toBeVisible()
    await form.getByLabel(`${no}B / 1`).fill('50')
    await form.getByRole('button', { name: 'SAVE' }).click()
    await expect(form).toHaveCount(0)
    await expect(shared.getByText('Waits for approval')).toBeVisible()

    // nobody approves the own share; the other person needs the paper
    await shared.getByRole('button', { name: 'APPROVE', exact: true }).click()
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    asPerson(
      `insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path) select tenant_id, 'ORDER_SHARE', id, 'DECISION', 'paper.pdf', tenant_id || '/papers/' || id || '/paper.pdf' from cst.order_share where order_no = '${no}';
      select public.fn_fyr_share_step(jsonb_build_object('id', id, 'action', 'APPROVE')) from cst.order_share where order_no = '${no}'`,
      'second_checker',
    )
    await page.reload()
    await main.getByRole('button', { name: 'SHARED ORDERS', exact: true }).click()
    await main.getByLabel('FISCAL YEAR').selectOption({ label: no })
    await expect(shared.locator('tr', { hasText: `${no}A / 1` })).toContainText(/150.*130.*20/)
    await expect(shared.locator('tr', { hasText: `${no}B / 1` })).toContainText(/50.*50.*0/)

    // the report of this year is made in the background: it is seen, stopped, begun again and finished
    asPerson(
      `select public.fn_fyr_report_ask(jsonb_build_object('year', id, 'background', true)) from cst.fiscal_year where code = '${no}'`,
    )
    await page.goto(addr('/customs/jobs'))
    const job = main.locator('tr', { hasText: no })
    await expect(job).toContainText('Waits for its turn')
    await job.getByRole('button', { name: 'STOP' }).click()
    await expect(job).toContainText('Stopped')
    await job.getByRole('button', { name: 'DO IT AGAIN' }).click()
    await expect(job).toContainText('Waits for its turn')
    for (let step = 0; step < 3; step++) screenSql('select cst.fn_year_work()') // begun, read, written
    await expect(job).toContainText('Done') // the page looks again by itself
    await job.getByRole('link', { name: no }).click()
    await main.getByRole('button', { name: 'YEARLY REPORT', exact: true }).click()
    await main.getByLabel('FISCAL YEAR').selectOption({ label: no })
    await expect(main.getByRole('button', { name: /^v1 · / })).toBeVisible()
  })

  test('a published list of customs offices is brought in, and is decided by another person', async ({ page }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    addPerson('office_lister', 'portal_admin', 'platform')
    await signIn(page, 'office_lister')
    await page.goto(addr('/customs/offices'))
    await main.getByRole('button', { name: '+ BRING A LIST IN' }).click()
    await form.getByLabel(/^PUBLISHED BY/).fill('Test authority')
    await form.getByLabel(/^TITLE OF THE LIST/).fill('Invented list')
    await form.getByLabel(/^PUBLISHED ON/).fill('2026-01-15')
    await form.getByLabel(/^NUMBER OF THE LETTER/).fill('T-1')
    await expect(form.getByText('Choose the filled form')).toBeVisible()
    await form.getByLabel('Filled form').setInputFiles({
      ...{ name: 'offices.csv', mimeType: 'text/csv' },
      buffer: Buffer.from('UN/LOCODE,NAME,IMPORTS FILED,DISCHARGE\nXXQQQ,Nowhere,yes,\nEGSOK,Sokhna,yes,no\n'),
    })
    await expect(form.getByText('Rows in the file:')).toBeVisible()
    await form.getByRole('button', { name: 'SAVE' }).click()
    await expect(form).toHaveCount(0)
    const list = main.locator('tr', { hasText: 'Invented list' })
    await expect(list).toContainText('Waits for approval')
    await expect(list).toContainText('Another person has to approve this')
    await list.getByRole('button', { name: 'ROWS' }).click()
    await expect(main.locator('tr', { hasText: 'XXQQQ' })).toContainText('The place is not known')
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'platform';
      select public.fn_office_list_step(jsonb_build_object('id', id, 'action', 'REFUSE', 'note', 'an invented list')) from md.office_list where title = 'Invented list'`)
    await page.reload()
    await expect(list).toContainText('Refused')
    await main.getByRole('button', { name: 'WHAT NOBODY HAS SAID YET' }).click()
    await expect(main.getByText('IMPORTS FILED').first()).toBeVisible()
  })

  test('order lines on their way are found by their filters, and every report is in one list', async ({ page }) => {
    const main = page.getByRole('main')
    await signIn(page, 'manager')
    await page.goto(addr('/reports/lines'))
    const rows = main.locator('tbody tr')
    await expect(rows.first()).toBeVisible()
    const order = ((await rows.first().locator('td').first().innerText()).split(' / ')[0] ?? '').trim()
    await main.getByLabel(/^ORDER OR GOODS/).fill(order)
    await expect(rows.first()).toContainText(order)
    await main.getByLabel(/^SHIPMENT$/).fill('no such shipment')
    await expect(main.getByText('No line fits these filters.')).toBeVisible()
    await main.getByLabel(/^SHIPMENT$/).fill('')
    await expect(rows.first()).toContainText(order)
    await rows.first().getByRole('link').first().click()
    await expect(page).toHaveURL(/\/shipments\//)

    await page.goto(addr('/reports/list'))
    await expect(main.locator('tbody tr')).toHaveCount(51)
    await main.locator('tbody').getByRole('link', { name: 'Duty paid' }).click()
    await expect(page).toHaveURL(/\/guarantees&claims/)
  })

  test('a landed cost adjustment: the cost before and after, a second person, Finance and the entry in the books', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`)).last()
    const press = (name: string) => form.getByRole('button', { name, exact: true }).last().click()
    const no = `J${Date.now() % 1000000}`
    const icd = {
      ...{ ...PLACES, decl_type: 'ICD', regime: 'HOME_USE', declaration_no: no, acid_no: '1234567890123456789' },
      ...{ country_code: 'EG', currency: 'EGP', fx_rate: 1, status: 'RELEASED' },
      ...{ released_at: daysAgo(10), lodged_at: daysAgo(11) },
      lines: [
        { hs_code: '110100', description: 'Yarn', item_code: no, quantity: 100, uom: 'KG', customs_value: 20000 },
      ],
    }
    const asPerson = (sql: string, who = 'manager') =>
      screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = '${who}'; ${sql}`)
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'LCM', 'Landed cost', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'LCM');
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
      select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), '${no}', '${no}', 'UNSORTED', 'KG', 'DRAFT' from public.users where username = 'manager'`)
    asPerson(`select public.fn_module_save('CST', true), public.fn_module_save('LCM', true),
      public.fn_cmp_site_save(null, '{"site_code": "LA1", "place": "UNL:EGZZP", "name_en": "Adjusted store", "customs_regime": "DOMESTIC"}') is not null,
      public.fn_cst_declaration_save('${JSON.stringify(icd)}');
    select public.fn_cmp_icd_receive(null, (select id from cst.declaration where declaration_no = '${no}'), 'LA1') is not null;
    select public.fn_obl_treatment_save('{"component": "DUTY", "regime": "HOME_USE", "accounting": "COST_OF_GOODS", "recovery": "NO", "basis": "Accounting policy", "account": "1310", "valid_from": "2020-01-01"}')
      where not exists (select 1 from cst.obligation_treatment where component = 'DUTY' and regime = 'HOME_USE')`)
    addPerson('second_checker', 'logistics_director', 'manager')
    await signIn(page, 'manager')
    await page.goto(addr('/customs/cost-adjustments'))

    // a rate for settlements in another currency: written down by one person, approved by another
    await main.getByRole('button', { name: 'EXCHANGE RATES', exact: true }).click()
    await main.getByRole('button', { name: '+ NEW RATE' }).click()
    await field('ONE UNIT OF').fill('USD')
    await field('IS THIS MUCH').fill('50')
    await field('OF THIS CURRENCY').fill('XTS')
    await field('DAY OF THE RATE').fill(daysAgo(1))
    await field('WHERE THE RATE COMES FROM').fill(`Bank ${no}`)
    await press('SAVE')
    const rate = main.locator('tr', { hasText: `Bank ${no}` })
    await expect(rate).toContainText('1 USD = 50 XTS')
    await rate.getByRole('button', { name: 'APPROVE' }).click()
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    asPerson(
      `select public.fn_fx_rate_step(id, 'APPROVE') from cst.fx_rate where source = 'Bank ${no}'`,
      'second_checker',
    )
    await page.reload()
    await main.getByRole('button', { name: 'EXCHANGE RATES', exact: true }).click()
    await expect(rate).toContainText('Approved')
    await main.getByRole('button', { name: 'ADJUSTMENTS', exact: true }).click()

    // customs asks for 1,000 more; without a reason nothing is stored
    await main.getByRole('button', { name: '+ NEW ADJUSTMENT' }).click()
    await field('NUMBER OF THIS ADJUSTMENT').fill(no)
    await field('LINE OF THE IMPORT DECLARATION').selectOption({ label: `${no} / 1 · Yarn · ${daysAgo(11)}` })
    await field('CAUSE').selectOption({ label: 'Additional duty' })
    await field('NUMBER OF THE PAPER').fill('AS-9')
    await field('DUTY').fill('1000')
    await field('REASON').fill('Another HS code')
    await press('SAVE')
    await expect(form).toHaveCount(0)
    const row = main.locator('tr', { hasText: no })
    await expect(row).toContainText('1,000.00')
    await expect(row).toContainText('Draft')

    // the person who prepared it does not approve it
    await row.getByRole('button', { name: 'SHOW' }).click()
    await press('REVIEWED')
    await press('APPROVE')
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    asPerson(
      `select public.fn_lca_step(jsonb_build_object('id', id, 'action', 'APPROVED')) from cst.cost_adjustment where adjustment_no = '${no}'`,
      'second_checker',
    )
    await page.reload()
    await row.getByRole('button', { name: 'SHOW' }).click()
    await expect(form.getByText('Approved, Finance not informed yet').first()).toBeVisible()
    const step = async (button: string, box: string, reference: string, state: string) => {
      await press(button)
      await field(box).fill(reference)
      await press('SAVE')
      await expect(form.getByText(state, { exact: true }).first()).toBeVisible()
    }
    await step('FINANCE INFORMED', 'NUMBER OF THE LETTER OR MESSAGE', 'M-1', 'Finance informed')
    await step('CONFIRMED BY FINANCE', 'NUMBER OF THE LETTER OR MESSAGE', 'M-2', 'Confirmed by Finance')
    await step(
      'TREATMENT APPROVED BY FINANCE',
      ...(['NUMBER OF THE LETTER OR MESSAGE', 'M-3', 'Treatment approved by Finance'] as const),
    )
    await step('WRITTEN IN THE BOOKS', 'NUMBER OF THE ENTRY IN THE BOOKS', `JV-${no}`, 'Written in the books')
    await expect(form.getByRole('button', { name: 'CHANGE', exact: true })).toHaveCount(0)
    await form.getByRole('button', { name: 'CLOSE', exact: true }).last().click()

    // the books show the same total on another account: that is not the same entry
    const today = daysAgo(0)
    const entry = (name: string, account: string) =>
      `${name},${today},${account},1000,,EGP\n${name},${today},2100,,1000,EGP`
    await main.getByRole('button', { name: 'BOOKS', exact: true }).click()
    await main.getByLabel('File of the accounting program').setInputFiles({
      ...{ name: 'books.csv', mimeType: 'text/csv' },
      buffer: Buffer.from(
        `ENTRY,DAY,ACCOUNT,DEBIT,CREDIT,CURRENCY\n${entry(`JV-${no}`, '9999')}\n${entry(`JW-${no}`, '1310')}`,
      ),
    })
    await expect(main.locator('tr', { hasText: `JW-${no}` })).toBeVisible()
    await main.getByRole('button', { name: 'ADJUSTMENTS', exact: true }).click()
    await row.getByRole('button', { name: 'SHOW' }).click()
    await expect(form.locator('tr', { hasText: 'Account 1310' })).toContainText('No')
    await press('CHECKED AGAINST THE BOOKS')
    await press('SAVE')
    await expect(page.getByText(/shows 0(\.00)? on account 1310, but this adjustment needs 1000/)).toBeVisible()
    await press('CANCEL')
    await press('ANOTHER ENTRY IN THE BOOKS')
    await field('NUMBER OF THE ENTRY IN THE BOOKS').fill(`JW-${no}`)
    await field('NOTE').fill('Wrong account')
    await press('SAVE')
    await expect(form.locator('tr', { hasText: 'Account 1310' })).toContainText('Yes')
    await press('CHECKED AGAINST THE BOOKS')
    await press('SAVE')
    await expect(form.getByText('Checked against the books', { exact: true }).first()).toBeVisible()
    await form.getByRole('button', { name: 'CLOSE', exact: true }).last().click()

    // what counts stands in the sums, and in the report for Finance
    await main.getByRole('button', { name: 'SUMS', exact: true }).click()
    await expect(main.locator('tr', { hasText: no }).first()).toContainText('1,000.00')
    const file = page.waitForEvent('download')
    await main.getByRole('button', { name: 'EXCEL IN ENGLISH' }).click()
    expect((await file).suggestedFilename()).toMatch(/landed-cost-adjustments.*\.xlsx$/)
  })

  test('material trace and control tower: a lot by its customs regime, and what is open by its own kind', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const no = `T${Date.now() % 1000000}`
    const icd = (number: string, regime: string) => ({
      ...{ ...PLACES, decl_type: 'ICD', regime, declaration_no: number, acid_no: '1234567890123456789' },
      ...{ country_code: 'EG', currency: 'EGP', fx_rate: 1, status: 'RELEASED' },
      ...{ released_at: daysAgo(4), lodged_at: daysAgo(6) },
      lines: [{ hs_code: '110100', description: 'Yarn', item_code: no, quantity: 50, uom: 'KG', customs_value: 9000 }],
    })
    screenSql(`insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
      select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), '${no}', '${no}', 'UNSORTED', 'KG', 'DRAFT' from public.users where username = 'manager';
    select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false) from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('IDA', true),
      public.fn_cmp_site_save(null, '{"site_code": "TR1", "place": "UNL:EGZZP", "name_en": "Traced store", "customs_regime": "DOMESTIC"}') is not null,
      public.fn_cst_declaration_save('${JSON.stringify(icd(`${no}H`, 'HOME_USE'))}'), public.fn_cst_declaration_save('${JSON.stringify(icd(`${no}D`, 'DRAWBACK'))}');
    select public.fn_cmp_icd_receive(null, id, 'TR1') is not null from cst.declaration where declaration_no in ('${no}H', '${no}D')`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/trace'))
    await main.getByLabel('Material, lot or declaration').fill(`${no}H`)
    await main.getByRole('button', { name: 'SEARCH', exact: true }).click()
    const lots = main.locator('tbody tr')
    await expect(lots).toHaveCount(1)
    await expect(lots).toContainText('Permanent Import / Final Release')
    await lots.getByRole('button', { name: 'SHOW' }).click()
    for (const word of ['Import declaration', 'Released by customs', 'Received in the store', 'Port of filing'])
      await expect(form.getByText(word, { exact: true }).first()).toBeVisible()
    await form.getByRole('button', { name: 'CLOSE', exact: true }).last().click()

    // the same material under two regimes: two balances
    await main.getByLabel('Material, lot or declaration').fill(no)
    await main.getByRole('button', { name: 'SEARCH', exact: true }).click()
    await main.getByRole('button', { name: 'BALANCE BY CUSTOMS REGIME', exact: true }).click()
    await expect(main.locator('tbody tr', { hasText: no })).toHaveCount(2)

    await page.goto(addr('/customs/control-tower'))
    await main.getByRole('button', { name: 'OPEN AMOUNTS', exact: true }).click()
    await expect(main.getByText('CUSTOMS OBLIGATIONS').first()).toBeVisible()
    await main.getByRole('button', { name: 'PORTS', exact: true }).click()
    await expect(main.getByText('PORTS OF FILING')).toBeVisible()
    await main.getByRole('button', { name: 'WITHOUT APPROVAL', exact: true }).click()
    await expect(main.locator('tbody tr', { hasText: `${no}D / 1` })).toContainText(
      'Import without an import approval (IDA)',
    )
    const file = page.waitForEvent('download')
    await main.getByRole('button', { name: 'EXCEL IN ENGLISH' }).click()
    expect((await file).suggestedFilename()).toBe('control-tower-en.xlsx')
  })

  test('customs obligations: a payment counts after a second person, and a machine is released for the local market', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const save = () => form.getByRole('button', { name: 'SAVE', exact: true }).click()
    const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `O${Date.now() % 1000000}`
    const icd = (number: string, regime: string, description: string) => ({
      ...{ ...PLACES, decl_type: 'ICD', regime, declaration_no: number, acid_no: '1234567890123456789' },
      ...{ country_code: 'EG', currency: 'EGP', fx_rate: 1, status: 'RELEASED' },
      ...{ released_at: daysAgo(5), lodged_at: daysAgo(6) },
      lines: [{ hs_code: '110100', description, quantity: 1, uom: 'KG', customs_value: 9000 }],
    })
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'TMP', 'Temporary import', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'TMP')`)
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('TMP', true),
      public.fn_cst_declaration_save('${JSON.stringify(icd(`${no}A`, 'TEMP_IMPORT', 'Press'))}'),
      public.fn_cst_declaration_save('${JSON.stringify(icd(`${no}B`, 'HOME_USE', 'Press stays'))}')`)
    screenSql(`with l as (select l.id, l.tenant_id, d.regime from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.declaration_no in ('${no}A', '${no}B'))
      insert into cst.declaration_tax (line_id, tenant_id, tax_type, base, amount, is_estimate, paid_amount)
        select id, tenant_id, k, 9000, 1000, false, case regime when 'HOME_USE' then 900 end from l, unnest('{DUTY,VAT}'::text[]) k
      on conflict (line_id, tax_type) do update set amount = 1000, is_estimate = false, paid_amount = excluded.paid_amount;
    update cst.compliance_setting set two_people = true where true;
    insert into cst.machine_stay (tenant_id, declaration_line_id, name, kind)
      select l.tenant_id, l.id, 'Press ${no}', 'GENERAL' from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.declaration_no = '${no}A'`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/obligations'))

    // 1,000 duty and 1,000 VAT, 900 of each paid. The rest of the duty is paid: it counts once somebody else approved it
    const line = main.locator('tr', { hasText: `${no}B / 1` }).first()
    await expect(line).toContainText('200.00')
    await line.getByRole('button', { name: 'OPEN', exact: true }).click()
    await main.locator('tr', { hasText: 'Customs duty' }).last().getByRole('button', { name: 'WRITE DOWN' }).click()
    await field('AMOUNT').fill('100')
    await save()
    await expect(page.getByText('Enter the number of the receipt or the decision')).toBeVisible()
    await field('RECEIPT OR DECISION').fill(`REC-${no}`)
    await save()
    await expect(form).toHaveCount(0)
    await expect(line).toContainText('200.00')
    await tab('CHANGES')
    const change = main.locator('tr', { hasText: `REC-${no}` })
    await change.getByRole('button', { name: 'APPROVE' }).click()
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    // a colleague approves it: a row of the ledger is never changed by hand
    addPerson('second_checker', 'logistics_director', 'manager')
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'second_checker';
    select public.fn_obl_move_step(jsonb_build_object('action', 'APPROVE', 'id', id)) from cst.obligation_move where reference = 'REC-${no}'`)
    await page.reload()
    await tab('CHANGES')
    await expect(change.getByRole('button', { name: 'REVERSE' })).toBeVisible()
    await tab('WHAT IS OWED')
    await expect(line).toContainText('100.00')

    // the machine stays for good: approval with its paper, then the new declaration with its duty and a credit
    await tab('RELEASES FOR THE LOCAL MARKET')
    await main.getByRole('button', { name: '+ NEW RELEASE' }).click()
    await field('NUMBER OF THIS RELEASE').fill(no)
    await field('LOT OR MACHINE').selectOption({ label: `Press ${no} · ${no}A` })
    await expect(form.getByLabel(/^QUANTITY/)).toHaveCount(0)
    await field('NUMBER OF THE APPROVAL').fill('A-1')
    await field('DAY OF THE APPROVAL').fill(daysAgo(4))
    await field('NEW DECLARATION FOR HOME USE').selectOption({ label: `${no}B / 1 · Press stays · 1 KG · RELEASED` })
    await field('DUTY PAID BEFORE THAT COUNTS').fill('20')
    await field('WHAT THIS CREDIT STANDS ON').fill('Law')
    await save()
    await expect(form).toHaveCount(0)
    screenSql(`insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path)
      select tenant_id, 'REGIME_MOVE', id, 'DECISION', 'paper.pdf', tenant_id || '/papers/' || id || '/paper.pdf' from cst.regime_move where move_no = '${no}';
    update cst.regime_move set prepared_by = null where move_no = '${no}'`)
    await page.reload()
    await tab('RELEASES FOR THE LOCAL MARKET')
    await main.locator('tr', { hasText: no }).first().getByRole('button', { name: 'SHOW' }).click()
    await form.getByRole('button', { name: 'APPROVE' }).click()
    await form.getByRole('button', { name: 'RELEASE THE GOODS' }).click()
    await expect(page.getByText('The duty is 1000.00: 900.00 paid and 20.00 credit do not cover it')).toBeVisible()
    await form.getByRole('button', { name: 'CHANGE', exact: true }).click()
    await field('DUTY PAID BEFORE THAT COUNTS').fill('100')
    await save()
    await expect(form).toHaveCount(0)
    await main.locator('tr', { hasText: no }).first().getByRole('button', { name: 'SHOW' }).click()
    await form.getByRole('button', { name: 'RELEASE THE GOODS' }).click()
    await expect(form.getByRole('button', { name: 'REVERSE' })).toBeVisible()
    expect(screenSql(`select left_how || ' ' || left_ref from cst.machine_stay where name = 'Press ${no}'`)).toBe(
      `FINAL_RELEASE ${no}B`,
    )
  })

  test('duty back: goods that left again unchanged are recorded, and one button claims all that is proven', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const save = () => form.getByRole('button', { name: 'SAVE', exact: true }).click()
    const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `N${Date.now() % 1000000}`
    // 100 kg came in 20 days ago, 1,000 EGP of duty were paid; 40 kg of the same goods left 2 days ago
    const line = { item_code: no, hs_code: '110100', uom: 'KG', customs_value: 1000, origin_country: 'EG' }
    const both = { country_code: 'EG', currency: 'EGP', fx_rate: 1, status: 'RELEASED' }
    const icd = {
      ...{
        ...both,
        ...PLACES,
        decl_type: 'ICD',
        regime: 'DRAWBACK',
        declaration_no: no,
        acid_no: '1234567890123456789',
      },
      ...{ released_at: daysAgo(20), lodged_at: daysAgo(21), lines: [{ ...line, quantity: 100 }] },
    }
    const ecd = {
      ...{
        ...both,
        ...PLACES,
        decl_type: 'ECD',
        regime: 'EXPORT',
        declaration_no: `X${no}`,
        ucr_no: '2026000000000000019',
      },
      ...{ released_at: daysAgo(2), lines: [{ ...line, quantity: 40 }] },
    }
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'DRW', 'Drawback', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'DRW')`)
    screenSql(`insert into goods_services.entitlement_scheme (scheme_code, kind, name_ar, refund_pct, period_months, return_months, effective_from)
      select 'EG-DRW', 'DRAWBACK', 'رد الرسوم', 100, 18, 12, '2020-01-01' where not exists (select 1 from goods_services.entitlement_scheme where scheme_code = 'EG-DRW');
      update goods_services.entitlement_scheme set max_extension_months = 12 where scheme_code = 'EG-DRW'`)
    screenSql(`insert into cst.refused_goods_rule (country_code, refund_pct, return_months, effective_from, basis)
      select 'EG', 100, 12, '2020-01-01', 'Test' where not exists (select 1 from cst.refused_goods_rule where country_code = 'EG')`)
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
      select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), '${no}', 'Material', 'UNSORTED', 'KG', 'DRAFT' from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('DRW', true),
      public.fn_cmp_site_save(null, '{"site_code": "DR1", "place": "UNL:EGZZP", "name_en": "Store"}') is not null,
      public.fn_cst_declaration_save('${JSON.stringify(icd)}'), public.fn_cst_declaration_save('${JSON.stringify(ecd)}');
    select public.fn_cmp_icd_receive(null, (select id from cst.declaration where declaration_no = '${no}'), 'DR1') is not null;
    select public.fn_rcv_payment_save(jsonb_build_object('declaration_id', d.id, 'paid_on', '${daysAgo(20)}', 'payment_ref', 'R-1',
      'lines', jsonb_build_array(jsonb_build_object('line_id', l.id, 'amount', 1000)))) from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.declaration_no = '${no}'`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/claims'))

    await tab('EXPORTED AGAIN')
    await main.getByRole('button', { name: '+ GOODS EXPORTED AGAIN' }).click()
    await field('LOT').selectOption({ label: `${no} · ${no}/1 · 100 KG` })
    await expect(field('QUANTITY')).toHaveValue('100')
    await field('EXPORT LINE').selectOption({ label: `X${no} / 1 · 40 KG` })
    await field('WHY THE DUTY COMES BACK').selectOption({ label: 'No local equivalent' })
    await field('CHECKED BY CUSTOMS ON').fill(daysAgo(3))
    await field('REPORT OF THE CUSTOMS COMMITTEE').fill('CHECK-1')
    await save()
    await expect(page.getByText(/carries 40, but 100/)).toBeVisible()
    await field('QUANTITY').fill('40')
    await save()
    await expect(form).toHaveCount(0)
    const row = main.locator('tr', { hasText: `${no}/1` })
    await expect(row).toContainText('Duty can be claimed')

    // 40 of 100 kg: 400 of the 1,000 come back
    await tab('CLAIMS')
    await main.getByRole('button', { name: '+ CLAIM DUTY BACK' }).click()
    await field('CLAIM NUMBER').fill(no)
    await form.getByRole('button', { name: 'CLAIM ALL THAT IS PROVEN' }).click()
    await expect(field(`Amount for ${no} / 1 · ${no}`)).toHaveValue('400')
    await save()
    await expect(form).toHaveCount(0)
    const claim = main.locator('tr', { hasText: no }).first()
    await expect(claim).toContainText('Draft')
    await claim.getByRole('button', { name: 'OPEN' }).click()
    const [paper] = await Promise.all([
      page.waitForEvent('popup'),
      main.getByRole('button', { name: 'PRINT', exact: true }).click(),
    ])
    await expect(paper.locator('body')).toContainText('400.00')
    await expect(paper.locator('body')).toContainText(no)
    await paper.close()

    // what the claim stands on is not taken back
    await tab('EXPORTED AGAIN')
    await row.getByRole('button', { name: 'TAKE BACK' }).click()
    await row.getByLabel('Reason').fill('wrong lot')
    await row.getByRole('button', { name: 'TAKE BACK' }).click()
    await expect(page.getByText(/would ask for/)).toBeVisible()
    await expect(row).toContainText('Duty can be claimed')

    // the period of the lot gets longer only with the decree
    await tab('EXTRA MONTHS')
    await main.getByRole('button', { name: '+ EXTRA MONTHS' }).click()
    await field('LOT').selectOption(JSON.stringify([no, `${no}/1`]))
    await field('MONTHS').fill('3')
    await save()
    await expect(page.getByText(/decree of the Minister of Finance/).last()).toBeVisible()
    await field('DECREE OF THE MINISTER OF FINANCE').fill('Decree 9')
    await field('DAY OF THE PAPER').fill(daysAgo(2))
    await save()
    await expect(form).toHaveCount(0)
    await expect(main.locator('tr', { hasText: `${no}/1` })).toContainText('Decree 9')
  })

  test('support programmes: a portal admin enters the rates, and a claim takes only those', async ({ page }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const save = () => form.getByRole('button', { name: 'SAVE', exact: true }).click()
    const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `P${Date.now() % 1000000}`
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'EDF', 'Export support', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'EDF')`)
    screenSql(`insert into cst.reg_source (module, jurisdiction, authority, regulation, says)
      values ('EDF', 'EG', 'Fund', 'Paper ${no}', 'Only for the test')`)
    const ecd = {
      ...{
        ...PLACES,
        decl_type: 'ECD',
        regime: 'EXPORT',
        declaration_no: no,
        ucr_no: '2026000000000000019',
        country_code: 'EG',
      },
      ...{ currency: 'EGP', fx_rate: 1, status: 'RELEASED', released_at: '2026-12-10' },
      lines: [{ hs_code: '110100', description: 'Flour', quantity: 10, uom: 'KG', customs_value: 1000 }],
    }
    const asManager = `select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';`
    screenSql(`${asManager} select public.fn_module_save('CST', true), public.fn_module_save('EDF', true),
      public.fn_cst_declaration_save('${JSON.stringify(ecd)}')`)
    await signIn(page, 'platform')
    await page.goto(addr('/customs/claims'))
    await tab('SUPPORT PROGRAMMES')
    await main.getByRole('button', { name: '+ NEW PROGRAMME' }).click()
    await field('SUPPORT PROGRAMME').fill(no)
    await field('LEGAL SOURCE').selectOption({ label: `Paper ${no}` })
    await field('EXPORTS RELEASED FROM').fill('2026-12-01')
    await field('LIMIT PER ORGANIZATION').fill('40')
    await field('Sector').fill('Flour')
    await field('HS code starts with').fill('11')
    await save()
    await expect(page.getByText('Rate 1: enter a rate above 0 and up to 100')).toBeVisible()
    await field('Rate %').fill('5')
    await form.getByRole('button', { name: '+ RATE' }).click()
    await field('Sector').last().fill('Steel')
    await field('HS code starts with').last().fill('72')
    await field('Rate %').last().fill('8')
    await save()
    await expect(form).toHaveCount(0)
    const row = main.locator('tr', { hasText: no })
    await expect(row).toContainText('Flour (HS 11): 5 %')
    await expect(row).toContainText('Not confirmed')

    // the manager finds the rate of flour, not the one of steel, and the limit holds
    await page.context().clearCookies()
    await signIn(page, 'manager')
    await page.goto(addr('/customs/claims'))
    await tab('SUPPORT PROGRAMMES')
    await expect(row).toContainText('40.00 EGP')
    await expect(row.getByRole('button', { name: 'EDIT', exact: true })).toHaveCount(0)
    await tab('CLAIMS')
    await main.getByRole('button', { name: '+ CLAIM EXPORT SUPPORT' }).click()
    await field('CLAIM NUMBER').fill(no)
    await field('SUPPORT PROGRAMME').fill(no.toLowerCase())
    await field(`Value for ${no} / 1`).fill('900')
    await expect(field(`Rate for ${no} / 1`).locator('option')).toHaveText(['Choose', '5 % · Flour'])
    await expect(form).toContainText('45.00')
    await save()
    await expect(
      page.getByText(`Claims ${no} would ask for 45.00, but the limit of the programme is 40.00`),
    ).toBeVisible()
    await field(`Value for ${no} / 1`).fill('800')
    await save()
    await expect(form).toHaveCount(0)
    // the list is read again after the window closes
    await expect(main.getByText(no).first()).toBeVisible()
    const file = page.waitForEvent('download')
    await main.getByRole('button', { name: 'DOWNLOAD' }).first().click()
    const lines = readFileSync(await (await file).path(), 'utf8').split('\r\n')
    expect(lines.find(l => l.startsWith(no))).toContain(`,${no},`)
    expect(lines.find(l => l.startsWith(no))).toContain(',40,')
  })

  test('qualified zones: a period is met only with evidence, each rule by itself, and closed by a second person', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const press = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `Q${Date.now() % 1000000}`
    const save = async () => {
      await form.getByRole('button', { name: 'SAVE', exact: true }).click()
      await expect(form).toHaveCount(0)
    }
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'QIZ', 'Qualified zones', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'QIZ')`)
    // an invented share: 10 % of the exports, from a source that nobody has confirmed
    screenSql(`with s as (insert into cst.reg_source (module, jurisdiction, authority, regulation, says)
      values ('QIZ', 'EG', 'Zone', 'Law ${no}', 'Only for the test') returning id)
    insert into cst.qiz_rule (rule_code, counts, min_pct, source_id, effective_from) select 'TEST_SHARE', '{ISRAEL}', 10, id, '2020-01-01' from s on conflict do nothing`)
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('QIZ', true)`)
    screenSql(`update cst.compliance_setting set two_people = true where true`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/qiz'))
    await press('FACTORIES AND ADDRESSES')
    await press('+ NEW FACTORY')
    await field('NAME').fill(`Mill ${no}`)
    await field('QUALIFICATION NUMBER').fill('Q-1')
    await field('VALID FROM').fill(daysAgo(500))
    await save()
    await expect(main.locator('tr', { hasText: `Mill ${no}` })).toContainText('Qualified')
    await press('+ NEW ADDRESS')
    await field('FACTORY').selectOption({ label: `Mill ${no}` })
    await field('ADDRESS').fill(`Plot ${no}`)
    await field('NUMBER OF THE APPROVAL').fill('AP-1')
    await field('APPROVED ON').fill(daysAgo(400))
    await save()
    await expect(main.locator('tr', { hasText: `Plot ${no}` })).toContainText('AP-1')
    await press('PERIODS')
    await press('+ NEW PERIOD')
    await field('FACTORY').selectOption({ label: `Mill ${no}` })
    await field('FIRST DAY').fill(daysAgo(90))
    await field('LAST DAY').fill(daysAgo(2))
    await save()
    await main
      .locator('tr', { hasText: daysAgo(90) })
      .getByRole('button', { name: 'SHOW' })
      .click()

    // 1,000 exported and 100 bought is exactly 10 %; without evidence it does not count
    await press('+ EXPORT')
    await field('BUYER').fill('Buyer')
    await field('INVOICE').fill(`X-${no}`)
    await field('DAY').fill(daysAgo(20))
    await field('AMOUNT').fill('1000')
    await save()
    const rule = main.locator('tr', { hasText: 'TEST SHARE' })
    await expect(rule).toContainText('-100.00')
    await expect(rule).toContainText('Not met')
    await press('+ CONTENT')
    await field('WHICH CONTENT').selectOption({ label: 'Israeli content' })
    await field('SUPPLIER').fill('Supplier')
    await field('INVOICE').fill(`I-${no}`)
    await field('DAY').fill(daysAgo(30))
    await field('AMOUNT').fill('5000')
    await field('CURRENCY').fill('EGP')
    await field('EXCHANGE RATE').fill('0.02')
    await save()
    await expect(rule).toContainText('Evidence is missing')
    const bought = main.locator('tr', { hasText: `I-${no}` })
    await expect(bought).toContainText('No evidence')
    await bought.getByRole('button', { name: 'EDIT', exact: true }).click()
    await field('EVIDENCE').fill('EV-1')
    await save()
    await expect(rule).toContainText('Met, rule not confirmed')
    await expect(rule).toContainText('10 %')
    await expect(bought).toContainText('Counts')
    const sold = main.locator('tr', { hasText: `X-${no}` })
    await expect(sold).toContainText('Transport document')

    // it was made at the approved address, and one list names what is still missing
    await expect(sold).toContainText('Approved production address')
    await sold.getByRole('button', { name: 'EDIT', exact: true }).click()
    await field('MADE AT').selectOption({ label: `Plot ${no}` })
    await save()
    await expect(sold).not.toContainText('Approved production address')
    await main.getByRole('button', { name: /^EXCEPTIONS/ }).click()
    await expect(sold).toContainText('Product in the list of eligible products')
    expect((await new AxeBuilder({ page }).withTags(RULES).analyze()).violations).toEqual([])
    await sold.getByRole('button', { name: 'SHOW' }).click()

    const file = page.waitForEvent('download')
    await press('DOWNLOAD')
    expect((await file).suggestedFilename()).toContain('qualified-zone-')
    await press('CLOSE PERIOD')
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    screenSql(
      `update cst.qiz_period p set prepared_by = null from cst.qiz_facility f where f.id = p.facility_id and f.name = 'Mill ${no}'`,
    )
    await press('CLOSE PERIOD')
    await expect(main.getByRole('button', { name: 'OPEN AGAIN' })).toBeVisible()
    await expect(main.getByRole('button', { name: '+ EXPORT' })).toHaveCount(0)
  })

  test('industrial control: a standard, an order of the factory, and where the material went', async ({ page }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const press = (name: string) => form.getByRole('button', { name, exact: true }).click()
    const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `K${Date.now() % 1000000}`
    const pick = async (name: string, code: string) => {
      await field(name).fill(code)
      await form.getByText(`${code} · Test goods`).click()
    }
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'ICA', 'Industrial control', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'ICA')`)
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
      select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), c, 'Test goods', 'UNSORTED', 'KG', 'DRAFT' from public.users, unnest('{${no}P,${no}M}'::text[]) c where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('ICA', true)`)
    screenSql(`update cst.compliance_setting set two_people = true where true`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/ica'))

    // the standard: 1 kg net and 5 % lost for each product; the one who wrote it cannot approve it
    await main.getByRole('button', { name: '+ NEW STANDARD' }).click()
    await pick('PRODUCT', `${no}P`)
    await field('NUMBER').fill(no)
    await field('VALID FROM').fill('2026-01-01')
    await pick('MATERIAL', `${no}M`)
    await field('QUANTITY').fill('1')
    await field('THE LOSS IS').selectOption({ label: 'Share of the net quantity' })
    await press('+ ADD LOSS')
    await field('Kind of loss').selectOption({ label: 'Machine set-up' })
    await field('Loss in percent').fill('5')
    await expect(form.getByText('1.05')).toBeVisible()
    await press('SAVE')
    await expect(form).toHaveCount(0)
    const row = main.locator('tr', { hasText: no }).first()
    await row.getByRole('button', { name: 'SHOW' }).click()
    await press('VIEW CALCULATION')
    await expect(form).toContainText('1.05')
    await press('APPROVE')
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    screenSql(`update cst.norm set prepared_by = null where norm_no = '${no}'`)
    await press('APPROVE')
    await expect(form.getByRole('button', { name: 'MAKE A SUBMISSION' })).toBeVisible()
    // the submission is a record of its own: the standard stays as it is
    await press('MAKE A SUBMISSION')
    await expect(form).toContainText(`Made from ${no}, version 1`)
    await press('CANCEL')

    // the order: 110 came in, 6 went to scrap, 1 of it was a mistake that is taken back
    await tab('PRODUCTION')
    await main.getByRole('button', { name: '+ NEW ORDER' }).click()
    await field('ORDER NUMBER').fill(no)
    await pick('PRODUCT', `${no}P`)
    await field('PLANNED QUANTITY').fill('100')
    await press('SAVE')
    await expect(form).toHaveCount(0)
    await main.locator('tr', { hasText: no }).first().getByRole('button', { name: 'SHOW' }).click()
    await expect(form.getByText('ADD A MOVEMENT')).toBeVisible()
    const move = async (what: string, qty: string, loss?: string) => {
      await field('WHAT HAPPENED').selectOption({ label: what })
      await pick('MATERIAL', `${no}M`)
      await field('QUANTITY').fill(qty)
      if (loss) await field('KIND OF LOSS').selectOption({ label: loss })
      await press('ADD MOVEMENT')
      await expect(field('QUANTITY')).toHaveValue('')
    }
    await move('Material into work', '110')
    await move('Recoverable scrap', '6', 'Machine set-up')
    await move('Recoverable scrap', '1', 'Machine set-up')
    const wrong = form.locator('tr', { hasText: 'Recoverable scrap' }).filter({ hasText: /(^|\D)1 KG/ })
    await wrong.getByRole('button', { name: 'TAKE BACK' }).click()
    await form.getByLabel('Reason', { exact: true }).fill('Weighed twice')
    await wrong.getByRole('button', { name: 'TAKE BACK' }).click()
    await expect(form.getByText('Taken back:')).toBeVisible()
    await field('MADE \\(KG\\)').fill('100')
    await press('FINISH THE ORDER')
    await expect(form.getByRole('button', { name: 'OPEN AGAIN' })).toBeVisible()
    await press('CLOSE')

    // 110 were used for 100 products, 5 more than the standard; no figures of the authority yet
    await tab('COMPARISON')
    const compared = main.locator('tr', { hasText: `${no}M` })
    await expect(compared.getByRole('cell', { name: '105', exact: true })).toBeVisible()
    await expect(compared.getByRole('cell', { name: '5', exact: true })).toBeVisible()
    await expect(compared).toContainText('No figures accepted by the authority')
    await tab('MASS BALANCE')
    const balance = main.locator('tr', { hasText: `${no}M` })
    await expect(balance).toContainText('110')
    const file = page.waitForEvent('download')
    await main.getByRole('button', { name: 'DOWNLOAD' }).click()
    expect((await file).suggestedFilename()).toContain('mass-balance-')
  })

  test('industrial development: a register, shared capacity, an import approval in use, and local content', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const press = (name: string) => form.getByRole('button', { name, exact: true }).click()
    const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `D${Date.now() % 1000000}`
    const row = (text: string) => main.locator('tr', { hasText: text }).first()
    const show = (text: string) => row(text).getByRole('button', { name: 'SHOW' }).click()
    const saved = async () => {
      await press('SAVE')
      await expect(form).toHaveCount(0)
    }
    const pick = async (name: string, code: string, nth = 0) => {
      await field(name).nth(nth).fill(code)
      await form.getByText(`${code} · Test goods`).click()
    }
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'IDA', 'Industrial development', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'IDA')`)
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
      select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), c, 'Test goods', 'UNSORTED', 'KG', 'DRAFT' from public.users, unnest('{${no}P,${no}Q,${no}M}'::text[]) c where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('IDA', true)`)
    screenSql(`update cst.compliance_setting set two_people = true where true`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/ida'))

    // the industrial register: the one who wrote it down cannot approve it
    await main.getByRole('button', { name: '+ NEW DOCUMENT' }).click()
    await field('NUMBER').fill(no)
    await field('ISSUED ON').fill('2026-01-01')
    await field('VALID FROM').fill('2026-01-01')
    await field('VALID TO').fill('2030-12-31')
    await saved()
    await show(no)
    await press('APPROVE')
    await expect(page.getByText('Add the document of the authority first')).toBeVisible()
    const paper = (about: string, table: string, number: string) =>
      screenSql(`insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path)
        select tenant_id, '${about}', id, 'DECISION', 'paper.pdf', tenant_id || '/papers/' || id || '/paper.pdf' from cst.${table} where ${number} = '${no}'`)
    paper('IDA_LICENCE', 'ida_licence', 'licence_no')
    await press('APPROVE')
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    screenSql(`update cst.ida_licence set prepared_by = null where licence_no = '${no}'`)
    await press('APPROVE')
    await expect(form.getByRole('button', { name: 'RENEWAL' })).toBeVisible()
    await press('CLOSE')

    // two products on one line: 1,000 or 500 a year. 400 planned of the first leave 300 of the second.
    await tab('PRODUCTS AND LINES')
    for (const c of ['P', 'Q']) {
      await main.getByRole('button', { name: '+ NEW PRODUCT' }).click()
      await field('NUMBER IN THE REGISTER').fill(`${no}${c}`)
      await field('NAME IN THE REGISTER').fill(`Product ${c}`)
      await field('UNIT').fill('KG')
      await press('+ ADD GOODS')
      await pick('GOODS', `${no}${c}`)
      await saved()
    }
    await main.getByRole('button', { name: '+ NEW LINE' }).click()
    await field('NUMBER').fill(no)
    await field('NAME').fill('Line one')
    await saved()
    await tab('CAPACITY')
    const capacity = async (kind: string, product: string, qty: string) => {
      await main.getByRole('button', { name: '+ SET CAPACITY' }).click()
      await field('KIND OF CAPACITY').selectOption({ label: kind })
      await field('REGISTERED PRODUCT').selectOption({ label: `${no}${product} · Product ${product} (KG)` })
      await field('PRODUCTION LINE').selectOption({ label: `${no} · Line one` })
      await field('QUANTITY FOR A YEAR').fill(qty)
      await field('DOCUMENT THAT STATES IT').fill('Test sheet')
      await saved()
    }
    await capacity('Practical', 'P', '1000')
    await capacity('Practical', 'Q', '500')
    await capacity('Planned', 'P', '400')
    const second = main.locator('tr', { hasText: `${no} · Line one` }).filter({ hasText: 'Product Q' })
    await expect(second).toContainText('Shared')
    await expect(second.getByRole('cell', { name: '300', exact: true })).toBeVisible()

    // an approval of the authority over 100 kg: 60 are reserved, 50 more are refused
    await tab('IMPORTATION REQUIREMENTS')
    await main.getByRole('button', { name: '+ APPROVAL OF THE AUTHORITY' }).click()
    await field('NUMBER').fill(no)
    await field('DOCUMENT NUMBER').fill(`${no}-A`)
    await field('DOCUMENT DATE').fill('2026-01-01')
    await press('+ ADD MATERIAL')
    await pick('MATERIAL', `${no}M`)
    await field('QUANTITY ON THE PAPER').fill('100')
    await saved()
    paper('IDA_NEED', 'ida_need', 'need_no')
    screenSql(`update cst.ida_need set prepared_by = null where need_no = '${no}'`)
    await show(no)
    await press('APPROVE')
    await expect(form.getByRole('button', { name: 'NEW VERSION', exact: true })).toBeVisible()
    await press('CLOSE')
    await tab('APPROVALS IN USE')
    const reserve = async (qty: string) => {
      await row(`${no}M`).getByRole('button', { name: 'RESERVE' }).click()
      await field('QUANTITY').fill(qty)
      await field('PURCHASE ORDER OR REFERENCE').fill(`${no}-PO`)
      await press('SAVE')
    }
    await reserve('60')
    await expect(form).toHaveCount(0)
    await expect(row(`${no}M`)).toContainText('40 KG')
    await reserve('50')
    await expect(page.getByText(/Only 40 of .* is still free in this approval/)).toBeVisible()
    await press('CANCEL')

    // local content: 600 made in Egypt, 400 made abroad and bought from a supplier in Egypt
    await tab('LOCAL CONTENT')
    await main.getByRole('button', { name: '+ NEW CALCULATION' }).click()
    await field('NUMBER').fill(no)
    await pick('PRODUCT', `${no}P`)
    await press('+ ADD LINE')
    const part = async (n: number, name: string, value: string, country: string, share: string) => {
      await field('NAME').nth(n).fill(name)
      await field('VALUE').nth(n).fill(value)
      await field('MADE IN \\(COUNTRY CODE\\)').nth(n).fill(country)
      await field('EGYPTIAN SHARE IN PERCENT').nth(n).fill(share)
      await field('SUPPLIER').nth(n).fill('Test supplier')
      await field('The supplier is in Egypt').nth(n).check()
      await field('PAPER THAT PROVES IT').nth(n).fill('Test paper')
    }
    await part(0, 'Local part', '600', 'EG', '100')
    await part(1, 'Foreign part', '400', 'CN', '100')
    await press('SAVE')
    await expect(page.getByText(/only what was made in Egypt is local/)).toBeVisible()
    await field('EGYPTIAN SHARE IN PERCENT').nth(1).fill('0')
    await saved()
    await expect(row(`${no}P`)).toContainText('60 %')
    await show(`${no}P`)
    await expect(form).toContainText('Bought here, not made here')
    await press('VIEW CALCULATION')
    await expect(form).toContainText('600')
  })

  test('free and economic zones: a period is counted and closed, and a certificate keeps its values apart', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const save = () => form.getByRole('button', { name: 'SAVE', exact: true }).click()
    const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `Z${Date.now() % 1000000}`
    // 100 kg for 1,000 EGP came into the economic zone 40 days ago, with a duty of 10 %. Only this test uses the zone.
    const icd = {
      ...{
        ...PLACES,
        decl_type: 'ICD',
        regime: 'FREE_ZONE',
        declaration_no: no,
        acid_no: '1234567890123456789',
        country_code: 'EG',
      },
      ...{ currency: 'EGP', fx_rate: 1, status: 'RELEASED', released_at: daysAgo(40), lodged_at: daysAgo(41) },
      lines: [
        { item_code: no, hs_code: '110100', quantity: 100, uom: 'KG', customs_value: 1000, origin_country: 'EG' },
      ],
    }
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'EZN', 'Economic zone', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'EZN')`)
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
      select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), '${no}', 'Zone material', 'UNSORTED', 'KG', 'DRAFT' from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('EZN', true),
      public.fn_cmp_site_save(null, '{"site_code": "EZ1", "place": "UNL:EGZZP", "name_en": "Zone factory", "customs_regime": "ECONOMIC_ZONE"}') is not null,
      public.fn_cst_declaration_save('${JSON.stringify(icd)}');
    select public.fn_cmp_icd_receive(null, (select id from cst.declaration where declaration_no = '${no}'), 'EZ1') is not null`)
    screenSql(`update cst.declaration_tax set rate_pct = 10 where tax_type = 'DUTY' and line_id in
      (select l.id from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.declaration_no = '${no}');
    with s as (insert into cst.reg_source (module, jurisdiction, authority, regulation, says)
      values ('EZN', 'EG', 'Zone', 'Law ${no}', 'Only for the test') returning id)
    insert into cst.ez_valuation_rule (regime, jurisdiction, basis, source_id, effective_from)
      select 'ECONOMIC_ZONE', 'EG', 'FOREIGN_PARTS', id, '2020-01-01' from s on conflict do nothing`)
    screenSql(`update cst.compliance_setting set two_people = true where true`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/economic-zones'))

    // the period: 98 of 100 are found, which needs a reason, and another person closes it
    await main.getByRole('button', { name: '+ NEW PERIOD' }).click()
    await field('FIRST DAY').fill(daysAgo(60))
    await field('LAST DAY').fill(daysAgo(30))
    await save()
    await expect(form).toHaveCount(0)
    const period = main.locator('tr', { hasText: daysAgo(60) })
    await expect(period).toContainText('OPEN')
    await period.getByRole('button', { name: 'COUNT' }).click()
    const lot = form.locator('tr', { hasText: `${no}/1` })
    await expect(lot).toContainText('100')
    await field(`Counted in lot ${no}/1`).fill('98')
    await expect(lot).toContainText('-2')
    await expect(form.getByRole('button', { name: 'CLOSE PERIOD' })).toBeDisabled()
    await save()
    await expect(form).toHaveCount(0)
    await period.getByRole('button', { name: 'COUNT' }).click()
    await form.getByRole('button', { name: 'CLOSE PERIOD' }).click()
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    screenSql(`update cst.ez_period set prepared_by = null where last_day = '${daysAgo(30)}'`)
    await form.getByRole('button', { name: 'CLOSE PERIOD' }).click()
    await expect(page.getByText(`Lot ${no}/1: enter the reason of the difference`)).toBeVisible()
    await field(`Reason for lot ${no}/1`).fill('Weighing')
    await save()
    await expect(form).toHaveCount(0)
    screenSql(`update cst.ez_period set prepared_by = null where last_day = '${daysAgo(30)}'`)
    await period.getByRole('button', { name: 'COUNT' }).click()
    await field('REFERENCE').fill('L-9')
    await form.getByRole('button', { name: 'CLOSE PERIOD' }).click()
    await expect(form).toHaveCount(0)
    await expect(period).toContainText('CLOSED')
    await expect(period).toContainText('L-9')
    // the closed period can be read and taken along, and opened again only with a reason
    await period.getByRole('button', { name: 'SHOW' }).click()
    await expect(lot).toContainText('Weighing')
    const file = page.waitForEvent('download')
    await form.getByRole('button', { name: 'DOWNLOAD' }).click()
    expect((await file).suggestedFilename()).toContain('custody-economic_zone')
    await form.getByRole('button', { name: 'OPEN AGAIN' }).click()
    await form.getByLabel('Reason', { exact: true }).fill('A paper came late')
    await form.getByRole('button', { name: 'OPEN AGAIN' }).click()
    await expect(form).toHaveCount(0)
    await expect(period).toContainText('OPEN')

    // the goods wait for a licence; one that names other goods is not enough
    await tab('LICENCES')
    const goods = main.locator('tr', { hasText: `${no}/1` })
    await expect(goods).toContainText('No licence holds today')
    await main.getByRole('button', { name: '+ NEW LICENCE' }).click()
    await field('LICENCE NUMBER').fill(`L-${no}`)
    await field('NAME OF THE ZONE').fill('Test zone')
    await field('APPROVED ACTIVITY').fill('Milling')
    await save()
    await expect(page.getByText('Enter from which day the licence holds')).toBeVisible()
    await field('VALID FROM').fill(daysAgo(300))
    await field('VALID TO').fill(daysAgo(-20))
    await field('ADD GOODS').fill(no)
    await form.getByText(`${no} · Zone material`).click()
    await expect(form.getByRole('button', { name: `${no} ×` })).toBeVisible()
    await save()
    await expect(form).toHaveCount(0)
    await expect(goods).toHaveCount(0)
    await expect(main.locator('tr', { hasText: `L-${no}` })).toContainText('Ends soon')

    // the certificate: 20 kg of the import are worth 200; costs and price stay outside the value for customs
    await tab('COMPONENT CERTIFICATES')
    await main.getByRole('button', { name: '+ NEW CERTIFICATE' }).click()
    await field('CERTIFICATE NUMBER').fill(no)
    await field('PRODUCT').fill(no)
    await form.getByText(`${no} · Zone material`).click()
    await field('QUANTITY').fill('10')
    await field('MANUFACTURING COST').fill('50')
    await field('OPERATING COST').fill('30')
    await field('SELLING PRICE').fill('900')
    await form.getByRole('button', { name: '+ FOREIGN PART' }).click()
    await form.locator('tr', { hasText: 'Foreign' }).getByRole('combobox').selectOption(`${no}|${no}/1`)
    await form.locator('tr', { hasText: 'Foreign' }).getByLabel('Quantity of the part').fill('20')
    await expect(form.locator('tr', { hasText: 'Foreign' })).toContainText('200')
    await form.getByRole('button', { name: '+ LOCAL PART' }).click()
    await form.getByLabel('Local part', { exact: true }).fill('Box')
    await form.getByLabel('Quantity of the part').last().fill('10')
    await form.getByLabel('Value of the part').fill('40')
    await form.getByRole('button', { name: '+ TAX' }).click()
    await form.getByLabel('Tax', { exact: true }).selectOption('VAT')
    await form.getByLabel('Worked out on').selectOption('WITH_DUTY')
    await form.getByLabel('Rate of the tax').fill('5')
    await save()
    await expect(page.getByText('Tax 1: enter the law or paper that gives the rate')).toBeVisible()
    await form.getByLabel('Law or paper of the rate').fill('Only for the test')
    await save()
    await expect(form).toHaveCount(0)
    const mine = main.locator('tr', { hasText: no })
    await expect(mine).toContainText('580') // margin: 900 less 200, 40, 50 and 30
    await expect(mine).toContainText('20 EGP')

    // the approval shows the rule, asks why a law that nobody confirmed is enough, and customs lets the parts go
    screenSql(`update cst.ez_certificate set prepared_by = null where certificate_no = '${no}'`)
    await mine.getByRole('button', { name: 'APPROVE' }).click()
    await expect(form).toContainText('Value of the foreign parts')
    await expect(form).toContainText('11 EGP') // 5 % of 200 and a duty of 20
    await expect(form).toContainText('31 EGP')
    await save()
    await expect(page.getByText('The legal source of the valuation rule is not confirmed')).toBeVisible()
    await field('REASON').fill('Letter of the zone')
    await save()
    await expect(mine).toContainText('APPROVED')
    await mine.getByRole('button', { name: 'RELEASE FROM CUSTODY' }).click()
    await field('CUSTOMS DECLARATION').fill('46-7')
    await save()
    await expect(page.getByText(/No official source confirms the rule behind this yet/)).toBeVisible()
    screenSql(`with c as (select c.id, c.tenant_id, c.rule_id from cst.ez_certificate c where c.certificate_no = '${no}'),
      e as (insert into cst.rule_exception (tenant_id, exception_no, legal_basis, reason, valid_until, status, decided_at)
        select tenant_id, 'E${no}', 'Letter', 'Only for the test', (now() at time zone 'Africa/Cairo')::date + 5, 'APPROVED', now() from c returning id, tenant_id)
    insert into cst.rule_exception_item (exception_id, tenant_id, about, about_id, rule, label)
      select e.id, e.tenant_id, 'CERTIFICATE', c.id, 'value ' || c.rule_id, '${no}' from e, c`)
    await save()
    await expect(mine).toContainText('46-7')
    const left = () =>
      screenSql(`select trim_scale(balance_qty) from goods_services.custody_balance where lot_no = '${no}/1'`)
    expect(left()).toBe('80')
    await mine.getByRole('button', { name: 'SEND BACK' }).click()
    await field('REASON').fill('Wrong product')
    await save()
    await expect(mine).toContainText('DRAFT')
    expect(left()).toBe('100')

    // an entry permit for 500, and 30 that go to a workshop and come back in two parts: the book of customs says 100 all the time
    await tab('ENTRY PERMITS')
    await main.getByRole('button', { name: '+ NEW ENTRY PERMIT' }).click()
    await field('PERMIT NUMBER').fill(`EP-${no}`)
    await field('ZONE AUTHORITY').fill('Test zone')
    await field('ISSUED ON').fill(daysAgo(3))
    await field('LAST DAY').fill(daysAgo(-60))
    await field('GOODS').fill(no)
    await form.getByText(`${no} · Zone material`).click()
    await field('QUANTITY').fill('500')
    await save()
    await expect(form).toHaveCount(0)
    await expect(main.locator('tr', { hasText: `EP-${no}` })).toContainText('0 / 500 KG')
    await tab('GOODS OUTSIDE')
    await main.getByRole('button', { name: '+ GOODS LEAVE' }).click()
    await field('GOODS').fill(no)
    await form.getByText(`${no} · Zone material`).click()
    await field('LOT').selectOption(`${no}/1`)
    await field('QUANTITY').fill('30')
    await field('WHY').selectOption('REPAIR')
    await field('WHO HAS THE GOODS').fill('Workshop')
    await field('BACK BY').fill(daysAgo(-10))
    await field('NUMBER OF THE PAPER').fill(`OUT-${no}`)
    await save()
    await expect(form).toHaveCount(0)
    const outside = main.locator('tr', { hasText: `OUT-${no}` })
    await expect(outside).toContainText('OUTSIDE')
    await outside.getByRole('button', { name: 'SHOW' }).click()
    for (const part of ['10', '20']) {
      await main.getByLabel(/^QUANTITY/).fill(part)
      await main.getByLabel(/^NUMBER OF THE PAPER/).fill(`BACK-${part}`)
      await main.getByRole('button', { name: 'SAVE', exact: true }).click()
      await expect(main.getByText(`BACK-${part}`)).toBeVisible()
    }
    await expect(outside).toContainText('CLOSED')
    expect(left()).toBe('100')
    expect((await new AxeBuilder({ page }).withTags(RULES).analyze()).violations).toEqual([])

    // an order takes 60 into work, 10 of it becomes scrap, and 45 pieces are made: the book of customs stays at 100
    screenSql(`insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), 'P${no}', 'Zone product', 'UNSORTED', 'KG', 'DRAFT' from public.users where username = 'manager'`)
    await tab('PRODUCTION')
    const place = main.locator('tr', { hasText: new RegExp(`(?<!B)${no}/1`) })
    await expect(place).toContainText(/100\s*100\s*0\s*0\s*0/)
    await main.getByRole('button', { name: '+ NEW ORDER' }).click()
    await field('ORDER NUMBER').fill(`B${no}`)
    await field('PRODUCT').fill(`P${no}`)
    await form.getByText(`P${no} · Zone product`).click()
    await field('PLANNED QUANTITY').fill('50')
    await field('FIRST DAY').fill(daysAgo(2))
    await save()
    await expect(form).toHaveCount(0)
    const batch = main.locator('tr', { hasText: `B${no}` })
    await batch.getByRole('button', { name: 'SHOW' }).click()
    const move = async (what: string, n: string) => {
      await field('WHAT HAPPENED').selectOption({ label: what })
      await field('GOODS').selectOption(`${no}|${no}/1`)
      await field('QUANTITY').fill(n)
      await form.getByRole('button', { name: 'ADD MOVEMENT' }).click()
    }
    await move('Taken into work', '101')
    await expect(page.getByText(`Only 100 of ${no}/1 can be taken`)).toBeVisible()
    await move('Taken into work', '60')
    const moves = form.locator('tr', { hasText: `${no}/1` })
    await expect(moves).toHaveCount(1)
    await move('Scrap', '7')
    await expect(moves).toHaveCount(2)
    // a wrong movement is taken back with its reason, and both rows stay
    await moves.first().getByRole('button', { name: 'TAKE BACK' }).click()
    await form.getByLabel('Reason', { exact: true }).fill('It was 10')
    await form.getByRole('button', { name: 'TAKE BACK' }).first().click()
    await expect(moves).toHaveCount(3)
    await expect(moves.first()).toContainText('TAKEN BACK')
    await move('Scrap', '10')
    await expect(moves).toHaveCount(4)
    // 20 pieces are ready first: their share of the material goes with them, the rest stays in work
    await field('QUANTITY IN THIS PART').fill('20')
    await expect(form.getByLabel(`${no} · ${no}/1 · 50 KG`)).toHaveValue('20')
    await form.getByRole('button', { name: 'DELIVER PART' }).click()
    await expect(form).toContainText('Delivered in parts: 20')
    await field('QUANTITY MADE').fill('25')
    await form.getByRole('button', { name: 'FINISH ORDER' }).click()
    await expect(form.getByRole('button', { name: 'ADD MOVEMENT' })).toHaveCount(0)
    await form.getByRole('button', { name: 'CLOSE', exact: true }).click()
    await expect(batch).toHaveCount(2)
    await expect(batch.filter({ hasText: 'FINISHED' })).toHaveCount(2)
    await expect(place).toContainText(/100\s*40\s*0\s*50\s*10/)
    await expect(main.locator('tr', { hasText: 'Zone product' }).last()).toContainText('45')
    expect(left()).toBe('100')

    // the certificate of that order starts with the parts that are in the product
    await batch
      .filter({ hasNotText: `B${no}/1` })
      .getByRole('button', { name: 'SHOW' })
      .click()
    await form.getByRole('button', { name: 'NEW CERTIFICATE' }).click()
    await expect(field('PRODUCTION ORDER')).toHaveValue(`B${no}`)
    await expect(field('QUANTITY')).toHaveValue('25')
    await expect(form.locator('tr', { hasText: 'Foreign' }).getByLabel('Quantity of the part')).toHaveValue('30')
    await expect(form.locator('tr', { hasText: 'Foreign' })).toContainText('300')
    await form.getByRole('button', { name: 'CANCEL', exact: true }).click()

    // local material comes in with its paper
    await main.getByRole('button', { name: '+ IN OR OUT' }).click()
    await field('GOODS').fill(no)
    await form.getByText(`${no} · Zone material`).click()
    await field('QUANTITY').fill('8')
    await save()
    await expect(page.getByText('Enter the number of the paper')).toBeVisible()
    await field('NUMBER OF THE PAPER').fill(`INV-${no}`)
    await save()
    await expect(main.locator('tr', { hasText: `INV-${no}` })).toContainText('Local material came in')

    // the rules are read by a manager and changed by a portal admin
    await tab('VALUATION RULES')
    await expect(main.getByText('Not confirmed').first()).toBeVisible()
    await expect(main.getByRole('button', { name: '+ NEW RULE' })).toHaveCount(0)
  })

  test('proof of origin: the same goods meet one agreement and fail another, and a proof is confirmed by a second person', async ({
    page,
  }) => {
    const main = page.getByRole('main')
    const form = page.getByRole('dialog')
    const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
    const save = () => form.getByRole('button', { name: 'SAVE', exact: true }).click()
    const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
    const no = `O${Date.now() % 1000000}`
    // 100 kg for 5,000 EGP from Germany go into goods worth 10,000 EGP. The two agreements and their limits are invented.
    const icd = {
      ...{
        ...PLACES,
        decl_type: 'ICD',
        regime: 'HOME_USE',
        declaration_no: no,
        acid_no: '1234567890123456789',
        country_code: 'EG',
      },
      ...{ currency: 'EGP', fx_rate: 1, status: 'RELEASED', released_at: dayIn(-10), lodged_at: dayIn(-11) },
      lines: [
        { item_code: no, hs_code: '110100', quantity: 100, uom: 'KG', customs_value: 5000, origin_country: 'DE' },
      ],
    }
    const recipe = {
      ...{ item_code: `${no}-OUT`, effective_from: dayIn(-400) },
      lines: [{ component_code: no, qty: 1 }],
    }
    screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'COO', 'Origin', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'COO');
    insert into md.cnt (row_key, tenant_id, cnt_code, cnt_name, active)
      select 'DE', c.tenant_id, 'DE', 'Germany', true from md.cnt c where c.cnt_code = 'EG' and not exists (select 1 from md.cnt x where x.cnt_code = 'DE');
    insert into goods_services.origin_scheme (scheme_code, name_ar, name_en, value_basis, input_valuation)
      values ('${no}-WIDE', 'Wide', 'Wide', 'EX_WORKS', 'CUSTOMS_VALUE'), ('${no}-TIGHT', 'Tight', 'Tight', 'EX_WORKS', 'CUSTOMS_VALUE');
    insert into goods_services.origin_group_country (scheme_code, group_code, country_code, effective_from)
      values ('${no}-WIDE', 'PARTIES', 'EG', '2020-01-01'), ('${no}-TIGHT', 'PARTIES', 'EG', '2020-01-01');
    insert into goods_services.origin_rule (scheme_code, rule_code, group_code, measure, pct, provisional, effective_from)
      values ('${no}-WIDE', 'FOREIGN', 'NON_ORIGINATING', 'MAX_PCT', 60, false, '2020-01-01'),
        ('${no}-TIGHT', 'FOREIGN', 'NON_ORIGINATING', 'MAX_PCT', 20, false, '2020-01-01')`)
    screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'manager';
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
      select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, is_manufacturable)
      select core.tenant_org(tenant_id), c, c, 'UNSORTED', 'KG', 'DRAFT', c like '%-OUT' from public.users, unnest(array['${no}', '${no}-OUT']) c where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('COO', true),
      public.fn_cmp_site_save(null, '{"site_code": "OR1", "place": "UNL:EGZZP", "name_en": "Origin store", "customs_regime": "DOMESTIC"}') is not null,
      public.fn_cst_declaration_save('${JSON.stringify(icd)}');
    select public.fn_cmp_icd_receive(null, (select id from cst.declaration where declaration_no = '${no}'), 'OR1') is not null;
    select public.fn_recipe_save(tenant_id, '${JSON.stringify(recipe)}') from public.users where username = 'manager';
    select public.fn_recipe_status(u.tenant_id, r.recipe_id, 'APPROVE') is not null from public.users u, goods_services.recipe r
      where u.username = 'manager' and r.item_code = '${no}-OUT';
    select public.fn_export_consumption_build(null, '${no}-OUT', 100, '{}', (now() at time zone 'Africa/Cairo')::date, '{}', null, null, null, true, '{"${no}": ["${no}/1"]}') is not null`)
    screenSql(`update cst.compliance_setting set two_people = true where true`)
    await signIn(page, 'manager')
    await page.goto(addr('/customs/origin'))

    // one product, two agreements
    await tab('COMPARE AGREEMENTS')
    const exported = await main
      .getByLabel('EXPORT')
      .locator('option', { hasText: `${no}-OUT` })
      .getAttribute('value')
    await main.getByLabel('EXPORT').selectOption(exported)
    await main.getByLabel('EX-WORKS VALUE').fill('10000')
    await main.getByRole('button', { name: 'COMPARE', exact: true }).click()
    await expect(main.locator('tr', { hasText: `${no}-WIDE` })).toContainText('Rule met')
    await expect(main.locator('tr', { hasText: `${no}-TIGHT` })).toContainText(/Rule not met.*50 %.*at most.*20 %/)
    // the check on paper: which goods, every agreement with its reasons, and no buttons
    await page.context().addInitScript(() => void (window.print = () => {}))
    const [paper] = await Promise.all([
      page.waitForEvent('popup'),
      main.getByRole('button', { name: 'PRINT', exact: true }).click(),
    ])
    await expect(paper.getByRole('heading', { name: 'Check of origin under every agreement' })).toBeVisible()
    await expect(paper.locator('tr', { hasText: `${no}-TIGHT` }).last()).toContainText(/Rule not met.*50 %/)
    await expect(paper.locator('tr', { hasText: `${no}-OUT` }).last()).toContainText('10000')
    await expect(paper.locator('.doc button')).toHaveCount(0)
    await paper.close()
    // another value takes the old answer away
    await main.getByLabel('EX-WORKS VALUE').fill('6000')
    await expect(main.locator('tr', { hasText: `${no}-WIDE` })).toHaveCount(0)

    // the rules behind it: a manager reads them, a portal admin keeps them
    await tab('AGREEMENT RULES')
    await main.getByLabel('AGREEMENT').selectOption(`${no}-TIGHT`)
    await expect(main.locator('tr', { hasText: 'FOREIGN' })).toContainText(/All goods.*at most.*20 %/)
    await expect(main.getByRole('button', { name: 'EDIT' })).toHaveCount(0)

    // a proof for the export, which another person confirms
    await tab('PROOFS')
    await main.getByRole('button', { name: '+ NEW PROOF' }).click()
    await field('PROOF NUMBER').fill(`EUR-${no}`)
    await field('TRADE AGREEMENT').selectOption(`${no}-WIDE`)
    await field('COUNTRY OF ORIGIN').fill('eg')
    await field('LAST DAY').fill(dayIn(20))
    await save()
    await expect(page.getByText('Add at least one line of goods')).toBeVisible()
    await form.getByRole('button', { name: '+ LINE OF GOODS' }).click()
    await form.locator('tbody select').selectOption(exported)
    await field('Quantity on the proof').fill('100')
    await field('Ex-works value').fill('10000')
    await save()
    await expect(form).toHaveCount(0)
    const row = main.locator('tr', { hasText: `EUR-${no}` })
    await expect(row).toContainText('Under review')
    await row.getByRole('button', { name: 'CONFIRM' }).click()
    await save()
    await expect(page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
    screenSql(`update cst.origin_proof set prepared_by = null where proof_no = 'EUR-${no}'`)
    await save()
    await expect(form).toHaveCount(0)
    await expect(row).toContainText('Rule met')
    await expect(main.locator('div', { hasText: /^These proofs end within 30 days/ })).toContainText(`EUR-${no}`)

    // what the app cannot see is asked: a question that is not clear yet gives a condition
    await row.getByRole('button', { name: 'QUESTIONS 0/4' }).click()
    await form.getByLabel('ANSWER').first().selectOption({ label: 'Not clear yet' })
    await form.getByLabel('REASON').first().fill('The farm letter is asked for')
    await form.getByRole('button', { name: 'SAVE ANSWER' }).first().click()
    await expect(form).toContainText('The farm letter is asked for ·')
    await form.getByRole('button', { name: 'CLOSE' }).click()
    await expect(row).toContainText('Met with a condition')

    // what was suspended says so, and the received goods show that nobody has proven them yet
    await row.getByRole('button', { name: 'SUSPEND' }).click()
    await field('REASON').fill('Asked by customs')
    await save()
    await expect(row).toContainText('Suspended')
    await tab('RECEIVED GOODS')
    await expect(main.locator('tr', { hasText: `${no}/1` })).toContainText('No proof')
  })

  test('a work role opens its pages, prepares a release, and a second person approves it', async ({
    page,
    browser,
  }) => {
    screenSql(`update cst.compliance_setting set two_people = true where true`)
    addPerson('wr_specialist', 'stakeholder_user', 'warehouse')
    const colleague = await (await browser.newContext()).newPage()
    await signIn(colleague, 'wr_specialist')
    await colleague.goto(addr('/customs/claims'))
    await expect(colleague.getByText(/people whose work role opens it/)).toBeVisible()

    await signIn(page, 'manager')
    await page.goto(addr('/approvals'))
    await page.getByRole('button', { name: 'WORK ROLES' }).click()
    await page.getByRole('button', { name: '+ GIVE A ROLE' }).click()
    const form = page.getByRole('dialog')
    await form.getByLabel(/^PERSON/).selectOption({ label: 'wr_specialist' })
    await form.getByLabel(/^WORK ROLE/).selectOption({ label: 'Customs specialist' })
    await form.getByLabel(/^NOTE/).fill('Imports')
    await form.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(form).toHaveCount(0)
    await expect(rowOf(page, 'wr_specialist')).toContainText('Counts now')
    const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
    expect(violations.map(v => [v.id, v.nodes[0]?.html])).toEqual([])

    // the person prepares: a guarantee, its use, and a release that waits
    await colleague.goto(addr('/customs/claims'))
    await expect(colleague.getByRole('note')).toContainText('You prepare here')
    await colleague.getByRole('button', { name: 'GUARANTEES', exact: true }).click()
    await colleague.getByRole('button', { name: '+ NEW GUARANTEE' }).click()
    const window = colleague.getByRole('dialog')
    await window.getByLabel(/^GUARANTEE NUMBER/).fill('WR-LG')
    await window.getByLabel(/^GIVEN BY/).fill('Screen Bank')
    await window.getByLabel(/^AMOUNT/).fill('1000')
    await window.getByLabel(/^FIRST DAY/).fill('2026-01-01')
    await window.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(window).toHaveCount(0)
    const mine = rowOf(colleague, 'WR-LG')
    const move = async (kind: string, amount: string) => {
      await mine.getByRole('button', { name: 'USE OR RELEASE' }).click()
      await window.getByLabel(/^WHAT/).selectOption({ label: kind })
      await window.getByLabel(/^AMOUNT/).fill(amount)
      await window.getByLabel(/^REFERENCE/).fill('WR-1')
      await window.getByRole('button', { name: 'SAVE', exact: true }).click()
      await expect(window).toHaveCount(0)
    }
    await move('Use for a declaration', '400')
    await move('Released by customs', '150')
    await expect(mine).toContainText('Waits for a second person')

    await page.goto(addr('/approvals'))
    const waits = rowOf(page, 'WR-LG')
    await expect(waits).toContainText('Change of a guarantee')
    await waits.getByRole('button', { name: 'APPROVE', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(waits).toHaveCount(0)
    await colleague.reload()
    await colleague.getByRole('button', { name: 'GUARANTEES', exact: true }).click()
    await expect(mine).not.toContainText('Waits for a second person')
    expect(
      screenSql(`select status from cst.guarantee_request r join cst.guarantee g on g.id = r.guarantee_id
      where g.guarantee_no = 'WR-LG'`),
    ).toBe('APPROVED')

    // taken away, everything is closed again
    await page.getByRole('button', { name: 'WORK ROLES' }).click()
    const given = rowOf(page, 'wr_specialist')
    await given.getByRole('button', { name: 'TAKE AWAY' }).click()
    await given.getByLabel('Reason').fill('Other work')
    await given.getByRole('button', { name: 'TAKE AWAY' }).click()
    await expect(given).toContainText('Other work')
    await colleague.reload()
    await expect(colleague.getByText(/people whose work role opens it/)).toBeVisible()
  })
})

test('landed cost: a freight invoice is divided over the goods, and each container counts its own days', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
  const save = async () => {
    await form.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(form).toHaveCount(0)
  }
  const tab = (name: string) => main.getByRole('button', { name, exact: true }).first().click()
  const no = `L${Date.now() % 1000000}`
  const line = { item_code: no, hs_code: '110100', quantity: 10, uom: 'KG', origin_country: 'EG' }
  // three goods worth 60, 30 and 10 % of 50,000 EGP
  const icd = {
    ...{
      ...PLACES,
      decl_type: 'ICD',
      regime: 'HOME_USE',
      declaration_no: no,
      acid_no: '1234567890123456789',
      country_code: 'EG',
    },
    ...{ currency: 'EGP', fx_rate: 1, status: 'RELEASED', released_at: dayIn(-10), lodged_at: dayIn(-11) },
    lines: [30000, 15000, 5000].map(customs_value => ({ ...line, customs_value })),
  }
  screenSql(`insert into public.modules (code, name, direction, scope, family)
    select 'LCM', 'Landed cost', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'LCM');
  select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
    from public.users where username = 'manager';
  insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
    select core.tenant_org(tenant_id), 'UNSORTED', 'Unsorted', 'Unsorted', 'RAW' from public.users where username = 'manager' on conflict do nothing;
  insert into md.uom (row_key, uom_code, tenant_id, active) values ('LMS', 'LMS', 'a1000000-0000-0000-0000-000000000001', true) on conflict do nothing;
  insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
    select core.tenant_org(tenant_id), '${no}', '${no}', 'UNSORTED', 'KG', 'DRAFT' from public.users where username = 'manager';
  select public.fn_module_save('CST', true), public.fn_module_save('LCM', true),
    public.fn_cmp_site_save(null, '{"site_code": "LC1", "place": "UNL:EGZZP", "name_en": "Landed store", "customs_regime": "DOMESTIC"}') is not null,
    public.fn_cst_declaration_save('${JSON.stringify(icd)}');
  select public.fn_cmp_icd_receive(null, (select id from cst.declaration where declaration_no = '${no}'), 'LC1') is not null;
  select public.fn_contract_save(null, '{"party_kind": "FFWD", "party_name": "Carrier", "contract_no": "C-${no}", "valid_from": "2026-01-01", "currency": "EGP"}');
  insert into public.shipments (tenant_id, module_id, template_id, reference)
    select s.tenant_id, s.module_id, s.template_id, 'SHIP-${no}' from public.shipments s join public.modules m on m.id = s.module_id
      join public.users u on u.tenant_id = s.tenant_id and u.username = 'manager'
      where m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL' limit 1`)
  await signIn(page, 'manager')
  await page.goto(addr('/customs/landed-cost'))

  // a kind of cost, and a cost that is divided by the value of the goods
  await tab('KINDS OF COST')
  await main.getByRole('button', { name: '+ NEW KIND' }).click()
  await field('CODE').fill(`F${no}`)
  await field('NAME').fill('Freight')
  await save()
  // its service is made with it and stands in Goods & Services
  await expect(main.locator('tr', { hasText: `F${no}` })).toContainText(`SRV-F${no} · Freight`)
  await tab('CONSIGNMENTS')
  await main.locator('tr', { hasText: no }).getByRole('button', { name: 'OPEN' }).click()
  await main.getByRole('button', { name: '+ ADD COST' }).click()
  await field('KIND OF COST').selectOption(`F${no}`)
  await field('AMOUNT').fill('100000')
  await field('INVOICE').fill('INV-1')
  await save()
  for (const [lot, share] of [
    ['/1', '60,000.00'],
    ['/2', '30,000.00'],
    ['/3', '10,000.00'],
  ])
    await expect(main.locator('tr', { hasText: no + lot })).toContainText(share)
  // a file with the parts of every lot
  const download = page.waitForEvent('download')
  await main.getByRole('button', { name: 'DOWNLOAD CSV' }).click()
  expect(await (await download).createReadStream().then(async s => (await s.toArray()).join(''))).toContain('60000')
  // taken back, it counts no more and stays in the list
  const entered = main.locator('tr', { hasText: 'INV-1' })
  await entered.getByRole('button', { name: 'TAKE BACK' }).click()
  await entered.getByLabel('Reason').fill('Wrong invoice')
  await entered.getByRole('button', { name: 'TAKE BACK' }).click()
  await expect(entered).toContainText('Taken back')
  await expect(main.getByText('60,000.00')).toHaveCount(0)

  // two containers: 5 free days, 100 a day, back on day 8 and on day 12
  await tab('CONTAINER DAYS')
  await main.getByLabel('SHIPMENT').selectOption({ label: `SHIP-${no}` })
  for (const [box, back] of [
    ['MSCU1001008', 8],
    ['MSCU1002004', 12],
  ] as const) {
    await main.getByRole('button', { name: '+ CONTAINER' }).click()
    await field('CONTAINER NUMBER').fill(box)
    await field('ARRIVED ON').fill(dayIn(-20))
    await field('RETURNED ON').fill(dayIn(-20 + back))
    await field('FREE DAYS').fill('5')
    await field('PRICE PER DAY').fill('100')
    await field('CURRENCY').fill('EGP')
    await save()
  }
  await expect(main.locator('tr', { hasText: 'MSCU1001008' })).toContainText('300.00 EGP')
  await expect(main.locator('tr', { hasText: 'MSCU1002004' })).toContainText('700.00 EGP')
  await expect(main.getByText('1,000.00 EGP')).toBeVisible()

  // the days become a cost of the consignment
  await main.getByLabel(/^KIND OF COST/).selectOption(`F${no}`)
  await main.getByLabel(no, { exact: true }).check()
  await main.getByRole('button', { name: 'ADD AS COST' }).click()
  await expect(main.getByText('In the landed cost:')).toBeVisible()

  // a price of a contract for each container, for goods that say in which container they came
  await tab('PRICES OF CONTRACTS')
  await main.getByRole('button', { name: '+ NEW PRICE' }).click()
  await field('CONTRACT').selectOption({ label: `Carrier C-${no} · EGP` })
  await field('KIND OF COST').selectOption(`F${no}`)
  await field('PRICE FOR').selectOption('CONTAINER')
  await field('PRICE').fill('700')
  await save()
  await tab('CONSIGNMENTS')
  if (await main.getByRole('button', { name: 'ALL CONSIGNMENTS' }).count())
    await main.getByRole('button', { name: 'ALL CONSIGNMENTS' }).click()
  await main.locator('tr', { hasText: no }).getByRole('button', { name: 'OPEN' }).click()
  const offer = main.locator('tr', { hasText: `C-${no}` })
  await expect(offer).toContainText('A part is missing')
  for (const lot of ['/1', '/2', '/3']) {
    await main
      .locator('tr', { hasText: no + lot })
      .getByRole('button', { name: 'PACKING' })
      .click()
    await field('PALLETS').fill('2')
    await form.getByRole('button', { name: '+ CONTAINER' }).click()
    await field('CONTAINER NUMBER').fill('MSCU1001008')
    await field('SIZE').selectOption('40')
    await save()
  }
  await expect(offer).toContainText('700.00 EGP')

  // the report: 1,000 of the container days on 50,000 of goods
  await tab('REPORTS')
  // it starts on 1 January, and in January the goods came in the year before
  await main.getByLabel(/^FROM/).fill(dayIn(-30))
  await main.getByLabel('GROUP BY').selectOption('consignment')
  await main.getByRole('button', { name: 'SHOW', exact: true }).click()
  const row = main.locator('tr', { hasText: no }).first()
  await expect(row).toContainText('1,000.00')
  await expect(row).toContainText('2.00')
})

test('what goes together: a portal admin gives an answer in law only with its source', async ({ page }) => {
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  const field = (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`))
  const law = `Pair ${Date.now() % 1000000}`
  screenSql(
    `insert into cst.reg_source (module, jurisdiction, authority, regulation, says) values ('EZN', 'EG', 'Zone', '${law}', 'Only for the test')`,
  )
  await signIn(page, 'platform')
  await page.goto(addr('/customs/claims'))
  await main.getByRole('button', { name: 'WHAT GOES TOGETHER', exact: true }).click()
  const pair = main.locator('tr', { hasText: 'Economic zone + Free zone' })
  await expect(pair).toContainText('Has to be checked')
  await pair.getByRole('button', { name: 'EDIT', exact: true }).click()
  await field('ANSWER').selectOption({ label: 'Go together' })
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('Choose the legal source of the answer')).toBeVisible()
  await field('LEGAL SOURCE').selectOption({ label: law })
  await field('REASON').fill('Read for the test')
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(pair).toContainText(law)
  await expect(pair).toContainText('Not confirmed')
})

test('reports: temporary admission between two days, on the screen, as a file and on paper', async ({ page }) => {
  const main = page.getByRole('main')
  const no = `TAD-${Date.now() % 1000000}`
  const icd = {
    ...{ country_code: 'EG', currency: 'EGP', fx_rate: 1, status: 'RELEASED', released_at: dayIn(-10) },
    ...{ ...PLACES, decl_type: 'ICD', regime: 'TEMP_ADMISSION', declaration_no: no, acid_no: '1234567890123456789' },
    lines: [{ item_code: no, hs_code: '110100', description: 'Flour', quantity: 40, uom: 'KG', customs_value: 1000 }],
  }
  screenSql(`insert into public.modules (code, name, direction, scope, family)
      select 'TAD', 'Temporary admission', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'TAD');
    select goods_services.ensure_item_types(core.tenant_org(tenant_id)) from public.users where username = 'manager';
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
      select core.tenant_org(tenant_id), '${no}', 'Flour', 'UNSORTED', 'KG', 'DRAFT' from public.users where username = 'manager';
    insert into goods_services.site (organization_uid, site_code, name_ar, customs_regime)
      select core.tenant_org(tenant_id), '${no}', 'Factory', 'TEMPORARY_ADMISSION' from public.users where username = 'manager';
    select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false) from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('TAD', true), public.fn_cst_declaration_save('${JSON.stringify(icd)}');
    select public.fn_cmp_icd_receive(null, (select id from cst.declaration where declaration_no = '${no}'), '${no}') is not null`)
  await signIn(page, 'manager')
  await page.goto(addr('/customs/claims'))
  // the open balance of the import line, before any export
  await main.getByRole('button', { name: 'TEMPORARY ADMISSION', exact: true }).click()
  await expect(main.locator('tr', { hasText: `${no} / 1` })).toContainText('40')
  await main.getByRole('button', { name: 'GOODS GO OUT' }).click()
  await expect(page.getByRole('dialog', { name: 'GOODS GO TO A SUBCONTRACTOR' })).toContainText('BACK BY')
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])
  await main.getByRole('button', { name: 'CANCEL', exact: true }).click()
  await main.getByRole('button', { name: 'REPORTS', exact: true }).click()
  await main.getByLabel('FROM').fill(dayIn(-100))
  await main.getByRole('button', { name: 'SHOW', exact: true }).click()
  const row = main.locator('tr', { hasText: `${no}/1` })
  await expect(row).toContainText('1,000.00')
  await expect(row).toContainText('40')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    main.getByRole('button', { name: 'DOWNLOAD', exact: true }).first().click(),
  ])
  expect(file.suggestedFilename()).toMatch(/^temporary-admission-.*csv$/)
  await page.context().addInitScript(() => void (window.print = () => {}))
  const [paper] = await Promise.all([
    page.waitForEvent('popup'),
    main.getByRole('button', { name: 'PRINT', exact: true }).first().click(),
  ])
  await expect(paper.getByRole('heading', { name: 'Temporary admission: goods, duty and guarantees' })).toBeVisible()
  await expect(paper.locator('tr', { hasText: `${no}/1` }).last()).toContainText('1,000.00')
})

test('temporary exports: goods abroad keep the proof that they are the same goods', async ({ page }) => {
  const main = page.getByRole('main')
  screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false) from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('EXT', true), public.fn_module_save('REX', true), public.fn_module_save('RIM', true);
    insert into public.modules (code, name, direction, scope) values ('FOU', 'Foreign Outbound', 'OUTBOUND', 'FOREIGN') on conflict (code) do nothing;
    insert into public.shipments (id, tenant_id, template_id, module_id, reference, incoterm, status)
      select '00000000-0000-4000-8000-0000000028a1', u.tenant_id, t.id('template'), m.id, 'XR-SCREEN', 'FOB', 'IN_PROGRESS' from public.users u, public.modules m where u.username = 'manager' and m.code::text = 'FOU' on conflict do nothing;
    insert into cst.customs_file (tenant_id, shipment_id) select s.tenant_id, s.id from public.shipments s where s.reference = 'XR-SCREEN' on conflict do nothing;
    update cst.customs_file f set from_place = 'MAINLAND', to_place = 'OVERSEAS', use_code = 'REPAIR', route = 'EX03', purpose = 'EP05', verdict = 'ALLOWED' from public.shipments s where s.id = f.shipment_id and s.reference = 'XR-SCREEN'`)
  await signIn(page, 'manager')
  await page.goto(addr('/customs/temporary-exports'))
  await main.getByRole('button', { name: /XR-SCREEN/ }).click()
  await main.getByRole('button', { name: '+ PROOF OF THE SAME GOODS', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'PROOF OF THE SAME GOODS' })
  await form.getByLabel('HOW THE GOODS ARE RECOGNISED').selectOption('SERIAL_NUMBERS')
  await form.getByLabel('NUMBER OF THE PAPER').fill('INSP-7')
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(main.getByRole('cell', { name: 'INSP-7' })).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])
  for (const [address, title] of [
    ['/customs/exports', 'PERMANENT EXPORTS'],
    ['/customs/re-exports', 'RE-EXPORTS'],
    ['/customs/re-imports', 'RE-IMPORTS'],
  ]) {
    await page.goto(addr(address))
    await expect(main.getByRole('heading', { name: title })).toBeVisible()
    await expect(main.getByText('CUSTOMS FILES', { exact: true })).toBeVisible()
  }
})

test('bonded warehouses: a warehouse with its licence, and a count that waits for its signed list', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const name = `Store ${Date.now() % 1000000}`
  screenSql(`select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false) from public.users where username = 'manager';
    select public.fn_module_save('CST', true), public.fn_module_save('BWH', true), public.fn_module_save('TRN', true)`)
  await signIn(page, 'manager')
  await page.goto(addr('/customs/warehouses'))
  await main.getByRole('button', { name: 'WAREHOUSES', exact: true }).click()
  await main.getByRole('button', { name: '+ WAREHOUSE', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'CUSTOMS BONDED WAREHOUSE' })
  await form.getByLabel('NAME').fill(name)
  await form.getByLabel('NUMBER OF THE LICENCE').fill('BL-1')
  await form.getByLabel('LICENCE ENDS ON').fill(dayIn(90))
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(main.getByRole('button', { name: new RegExp(name) })).toContainText('Public warehouse')
  // a count without the signed list stays open and says why
  await main.getByRole('button', { name: 'COUNTS', exact: true }).click()
  await main.getByRole('button', { name: '+ COUNT', exact: true }).click()
  const start = page.getByRole('dialog', { name: 'NEW COUNT' })
  await start.getByLabel('WAREHOUSE').selectOption({ label: name })
  await start.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(start).toHaveCount(0)
  await expect(main.getByText('Open count').first()).toBeVisible()
  const count = main.locator('section', { hasText: name })
  await count.getByRole('button', { name: 'ENTER WHAT WAS FOUND' }).click()
  await page.getByRole('button', { name: 'CLOSE THE COUNT', exact: true }).click()
  await expect(page.getByText('Add the signed list of the count first')).toBeVisible()
  await page.goto(addr('/customs/transit'))
  await expect(main.getByText('No transit here.')).toBeVisible()
})

test('last days: the manager chooses the days, gets one message and opens the page from it', async ({ page }) => {
  const main = page.getByRole('main')
  const no = `LAST-${Date.now() % 1000000}`
  screenSql(`insert into cst.zone_licence (tenant_id, licence_no, regime, zone_name, activity, valid_from, valid_to)
    select tenant_id, '${no}', 'FREE_ZONE', 'Zone ${no}', 'Milling', (now() at time zone 'Africa/Cairo')::date - 5, (now() at time zone 'Africa/Cairo')::date + 12 from public.users where username = 'manager'`)
  await signIn(page, 'manager')
  await page.goto(addr('/customs/claims'))
  const row = main.locator('tr', { hasText: no })
  await expect(row).toContainText('Licence of a free zone ends')
  const days = main.getByLabel('SEND A MESSAGE THIS MANY DAYS BEFORE')
  await days.fill('soon')
  await expect(main.getByText('Enter days from 0 to 365')).toBeVisible()
  await expect(main.getByRole('button', { name: 'SAVE', exact: true })).toBeDisabled()
  await days.fill('2 14')
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(days).toHaveValue('14, 2')

  // what the daily job does, twice: the second time there is nothing new
  const tell = `select cst.fn_last_days_tell(tenant_id) from public.users where username = 'manager'`
  expect(Number(screenSql(tell))).toBeGreaterThan(0)
  expect(Number(screenSql(tell))).toBe(0)
  await page.goto(addr('/portal'))
  await main.getByText(/^NOTIFICATIONS · /).click()
  const note = main.getByText(`${no} · Zone ${no}`)
  await expect(note).toHaveCount(1)
  await expect(main.getByText('Last days at customs').first()).toBeVisible()
  await main
    .locator(`a[href="${addr('/customs/claims')}"]`)
    .first()
    .click()
  await expect(page).toHaveURL(/\/guarantees&claims/)
  await expect(row).toContainText(screenSql('select current_date')) // the job has no person, so it writes the day of the server
})

test('guarantees and claims: an answer that fails is told and can be asked again', async ({ page }) => {
  await signIn(page, 'manager')
  let ok = false
  await page.route('**/rpc/fn_rcv_home*', r => (ok ? r.continue() : r.fulfill({ status: 500, json: { message: 'x' } })))
  await page.goto(addr('/customs/claims'))
  const main = page.getByRole('main')
  await expect(main.getByRole('alert')).toBeVisible()
  ok = true
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(main.getByText('DEADLINES', { exact: true })).toBeVisible()
})

test('a list: search, order, a saved view that comes back, and the file of what was found', async ({ page }) => {
  const main = page.getByRole('main')
  const no = `V${Date.now() % 1000000}`
  screenSql(`insert into cst.reg_source (module, jurisdiction, authority, regulation, says)
    select 'CST', 'EG', 'Customs', '${no} paper ' || n, 'Only for the test' from generate_series(1, 7) n`)
  await signIn(page, 'manager')
  await page.goto(addr('/customs/claims'))
  await main.getByRole('button', { name: 'LEGAL SOURCES', exact: true }).click()
  // the page has a second list, of the evidence that is missing
  const list = main
    .locator('div')
    .filter({ has: page.getByLabel('Search this list') })
    .filter({ has: page.getByRole('button', { name: 'LAW AND ARTICLE' }) })
    .last()
  const box = list.getByLabel('Search this list')
  const rows = list.locator('tbody:visible')
  await box.fill(no.toLowerCase())
  await expect(rows).toHaveCount(7)
  await list.getByRole('button', { name: 'LAW AND ARTICLE' }).click()
  await list.getByRole('button', { name: 'LAW AND ARTICLE' }).click()
  await expect(rows.first()).toContainText(`${no} paper 7`)
  await list.getByRole('button', { name: 'VIEWS', exact: true }).click()
  await list.getByLabel('Name of the view').fill(no)
  await list.getByRole('button', { name: 'SAVE VIEW' }).click()
  await expect(list.getByRole('button', { name: no })).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])
  // on another day the view gives the same rows in the same order
  await page.reload()
  await main.getByRole('button', { name: 'LEGAL SOURCES', exact: true }).click()
  await list.getByRole('button', { name: 'VIEWS', exact: true }).click()
  await list.getByRole('button', { name: no }).click()
  await expect(rows).toHaveCount(7)
  await expect(rows.first()).toContainText(`${no} paper 7`)
  const file = page.waitForEvent('download')
  await list.getByRole('button', { name: 'DOWNLOAD LIST' }).click()
  const lines = readFileSync(await (await file).path(), 'utf8').split('\r\n')
  expect(lines).toHaveLength(8)
  expect(lines[1]).toContain(`${no} paper 7`)
})

test('custody: a lot, a release, and an export that is saved once and as it was previewed', async ({ page }) => {
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  const field = (name: string) => form.getByLabel(name)
  const site = `Z${Date.now() % 100000}`
  const stored = (q: string) => screenSql(`select ${q} from goods_services.lot where site_code = '${site}'`)
  screenSql(`select goods_services.ensure_item_types(core.tenant_org(tenant_id)) from public.users where username = 'manager';
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
    select core.tenant_org(tenant_id), x, 'Goods of ' || x, 'UNSORTED', 'PCS', 'DRAFT'
      from public.users, (values ('CUST-IN'), ('CUST-OUT')) v(x) where username = 'manager' on conflict do nothing`)
  await signIn(page, 'manager')
  await page.goto(addr('/customs/custody'))

  // a site and a lot
  await main.getByRole('button', { name: '+ NEW SITE' }).click()
  await field('SITE CODE').fill(site)
  await field('NAME').fill('Test site')
  await choosePlace(form)
  await form.getByRole('button', { name: 'SAVE' }).click()
  await expect(form).toHaveCount(0)
  await main.getByRole('button', { name: '+ NEW IMPORTED LOT' }).click()
  await form.getByPlaceholder('Code or name').fill('CUST-IN')
  await form.getByText('CUST-IN ·').click()
  await field('LOT NO').fill(site + '-1')
  await form.locator('select', { hasText: site }).selectOption(site)
  await field('QUANTITY').fill('10')
  await field('ORIGIN COUNTRY').fill('cn')
  await field('CUSTOMS RELEASE DATE').fill('2026-12-01')
  await form.getByRole('button', { name: 'SAVE' }).click()
  await expect(form).toHaveCount(0)
  expect(stored('round(sum(qty))')).toBe('10')

  await main.getByRole('button', { name: 'EXPAND' }).click()

  // a release window is closed while it saves: the next window stays open
  let let1 = () => {}
  const slow = new Promise<void>(r => (let1 = r))
  await page.route('**/rpc/fn_cmp_release_save*', async r => {
    await slow
    await r.continue()
  })
  const lot = main.locator('tr', { hasText: site + '-1' }).first()
  await lot.getByRole('button', { name: 'RELEASE' }).click()
  await field('QUANTITY').fill('4')
  await form.getByRole('button', { name: 'SAVE' }).click()
  await form.getByRole('button', { name: 'CANCEL' }).click()
  await lot.getByRole('button', { name: 'RELEASE' }).click()
  await field('NOTE').fill('second')
  let1()
  await expect(lot).toContainText('6')
  await page.waitForTimeout(300)
  await expect.soft(form).toHaveCount(1)
  if (await form.count()) await form.getByRole('button', { name: 'CANCEL' }).click()

  // the import declarations: no answer is told and can be asked again
  let icd = false
  await page.route('**/rpc/fn_cmp_icd_home*', r =>
    icd ? r.fulfill({ json: { icds: [] } }) : r.fulfill({ status: 500, json: { message: 'x' } }),
  )
  await main.getByRole('button', { name: 'IMPORT DECLARATIONS (ICD)' }).click()
  await expect.soft(main.getByRole('alert')).toBeVisible()
  await expect.soft(main.getByText('LOADING…')).toHaveCount(0)
  icd = true
  if (await main.getByRole('alert').count()) {
    await main.getByRole('button', { name: 'TRY AGAIN' }).click()
    await expect(main.getByText('NO IMPORT DECLARATIONS YET')).toBeVisible()
  }

  // an export: what is saved is what the preview shows, and only once
  const built: { p_qty: number; p_commit: boolean }[] = []
  await page.route('**/rpc/fn_export_consumption_build*', async r => {
    const p = r.request().postDataJSON()
    built.push(p)
    await r.fulfill({
      json: { item_code: p.p_item, qty: p.p_qty, uom: 'PCS', recipe_id: 1, committed: p.p_commit, consumption_id: 7 },
    })
  })
  page.on('dialog', d => d.accept())
  await main.getByRole('button', { name: 'EXPORT CONSUMPTION' }).click()
  await main.getByPlaceholder('Code or name').fill('CUST-OUT')
  await main.getByText('CUST-OUT ·').click()
  const amount = main.getByLabel('QUANTITY')
  const save = main.getByRole('button', { name: 'SAVE', exact: true })
  await amount.fill('5')
  await main.getByRole('button', { name: 'PREVIEW' }).click()
  await expect(save).toBeEnabled()
  await amount.fill('50')
  await expect.soft(save).toBeDisabled()
  await main.getByRole('button', { name: 'PREVIEW' }).click()
  await expect(main.getByText('TOTALS PER INPUT')).toBeVisible()
  await save.click()
  await expect(main.getByText('SAVED AS #7')).toBeVisible()
  await expect.soft(save).toBeDisabled()
  expect(built.filter(b => b.p_commit).map(b => b.p_qty)).toEqual([50])

  // other text instead of the goods that were picked: nothing is worked out for the ones before
  await main.getByPlaceholder('Code or name').fill('other goods')
  const before = built.length
  await main.getByRole('button', { name: 'PREVIEW' }).click()
  await page.waitForTimeout(300)
  expect.soft(built.length).toBe(before)
  await expect.soft(main.getByPlaceholder('Code or name')).toHaveValue('other goods')

  // the page stays when an answer fails to come
  await page.route('**/rpc/fn_cmp_home*', r => r.fulfill({ status: 500, json: { message: 'x' } }))
  await main.getByPlaceholder('Code or name').fill('CUST-OUT')
  await main.getByText('CUST-OUT ·').click()
  await main.getByRole('button', { name: 'PREVIEW' }).click()
  await save.click()
  await expect.soft(main.getByRole('alert')).toBeVisible()
  await expect.soft(main.getByRole('button', { name: 'LOSS RULES' })).toBeVisible()

  // origin of goods
  if (await main.getByRole('button', { name: 'ORIGIN', exact: true }).count()) {
    await main.getByRole('button', { name: 'ORIGIN', exact: true }).click()
    await expect(main.getByText('AGREEMENTS AND RULES')).toBeVisible()
    await main.getByRole('button', { name: 'PER SAVED EXPORT' }).click()
    await expect(main.getByRole('button', { name: 'SAVE RESULT' })).toBeDisabled()
  }
})

/** What does not fit: the page itself, and a table that is wider than the screen */
const tooWide = () => {
  const wide = innerWidth + 1
  const tables = [...document.querySelectorAll('.byk-main table')].filter(t => t.getBoundingClientRect().width > wide)
  return { page: document.documentElement.scrollWidth > wide, tables: tables.length }
}
for (const [who, paths] of Object.entries(SCREENS))
  test(`on a phone every page fits the screen: ${who}`, async ({ page }) => {
    test.setTimeout(paths.length * 15_000 + 30_000)
    await page.setViewportSize({ width: 390, height: 844 })
    if (who !== 'visitor') await signIn(page, who)
    for (const path of paths.filter(p => p !== '/my-map')) {
      await page.goto(addr(path))
      await expect(page.locator('h1, h2, main, form').first(), path).toBeVisible()
      await page.waitForTimeout(400)
      await expect.poll(() => page.evaluate(tooWide), path).toEqual({ page: false, tables: 0 })
    }
  })

test('on a phone each order is a card with the name of each column, on a wide screen a table', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, 'manager')
  await page.goto(addr('/orders/purchase'))
  const table = page.getByRole('main').locator('table').first()
  await expect(table).toHaveClass(/byk-cards/)
  const cell = table.locator('tbody td[data-label]').nth(1)
  await expect(cell).toHaveAttribute('data-label', /./)
  await expect(cell).toHaveCSS('display', 'block')
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(cell).toHaveCSS('display', 'table-cell')
})

test('the foot of the side menu is one row of icons on a wide screen too, each with its name', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/profile'))
  await openBlock(page, 'person')
  const foot = page.locator('.byk-foot')
  const icons = [
    ...['Add Google as a way to sign in', 'Add LinkedIn as a way to sign in', /^Switch to/, 'Language'],
    ...['Act on behalf of an external organization', 'Sign out'],
  ]
  const rows = new Set<number>()
  for (const name of icons) {
    const icon = foot.getByTitle(name)
    await expect(icon).toBeVisible()
    const at = (await icon.boundingBox())!
    rows.add(Math.round((at.y + at.height / 2) / 10))
  }
  expect(rows.size).toBe(1)
  for (const word of ['ACT AS', 'SIGN OUT']) await expect(foot.getByText(word)).toBeHidden()
  await page.getByRole('link', { name: 'MY PROFILE' }).last().click()
  await expect(page).toHaveURL(/\/my-profile$/)
})

test('left and right follow the language: the menu and its button, on a phone and on a wide screen', async ({
  browser,
}) => {
  for (const lang of ['ar', 'en']) {
    const rtl = lang === 'ar'
    for (const width of [390, 1300]) {
      const context = await browser.newContext({ viewport: { width, height: 844 } })
      await context.addCookies([{ name: 'byk_lang', value: lang, domain: 'localhost', path: '/' }])
      const page = await context.newPage()
      await signIn(page, 'manager')
      await page.goto(addr('/profile'))
      await expect(page.locator('html')).toHaveAttribute('dir', rtl ? 'rtl' : 'ltr')
      const side = page.locator('#byk-side')
      if (width === 390) {
        const button = page.locator('header.byk-topbar button').first()
        const at = (await button.boundingBox())!
        expect(at.x + at.width / 2 > width / 2).toBe(rtl)
        await expect(side).not.toBeInViewport()
        await button.click()
      }
      // the menu lies against the edge where reading starts
      await expect
        .poll(async () => {
          const box = (await side.boundingBox())!
          return Math.round(rtl ? width - box.x - box.width : box.x)
        })
        .toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await context.close()
    }
  }
})

test('side menu: the modules and the signed-in person are one line each until they are opened, and stay as they were left', async ({
  page,
}) => {
  await signIn(page, 'manager')
  await page.goto(addr('/profile'))
  const side = page.locator('#byk-side')
  const [modules, person] = [side.locator('.byk-side-block').first(), side.locator('.byk-side-block').last()]
  const badges = side.locator('[data-byk-mb="h"]').filter({ hasText: 'LOGISTICS MODULES' })
  const signOut = side.getByTitle('Sign out')
  await expect(modules).toHaveText('Modules')
  await expect(modules).toHaveAttribute('aria-expanded', 'false')
  await expect(person).toHaveAttribute('aria-expanded', 'false')
  await expect(badges.filter({ visible: true })).toHaveCount(0)
  await expect(signOut).toHaveCount(0)
  // one line each
  for (const head of [modules, person]) expect((await head.boundingBox())!.height).toBeLessThan(40)
  // with the keyboard, each by itself
  await modules.focus()
  await page.keyboard.press('Enter')
  await expect(badges.filter({ visible: true })).toHaveCount(1)
  await expect(signOut).toHaveCount(0)
  await person.focus()
  await page.keyboard.press('Enter')
  await expect(signOut).toBeVisible()
  await expect(side.locator('.byk-foot-role')).toBeVisible()
  await modules.click()
  await expect(badges.filter({ visible: true })).toHaveCount(0)
  await page.reload()
  await expect(signOut).toBeVisible()
  await expect(modules).toHaveAttribute('aria-expanded', 'false')
  await person.click()
  await expect(signOut).toHaveCount(0)
})

test('side menu: LOG beside LOGISTICS MODULES opens SHIPMENTS, CST beside CUSTOMS MODULES opens CUSTOMS', async ({
  page,
}) => {
  await signIn(page, 'manager')
  await page.goto(addr('/profile'))
  const side = page.locator('#byk-side')
  const badge = (title: string, code: string) =>
    side.locator('[data-byk-mb="h"]').filter({ hasText: title }).getByRole('link', { name: code, exact: true })
  await openBlock(page, 'modules')
  await badge('LOGISTICS MODULES', 'LOG').click()
  await expect(page).toHaveURL(/\/shipments$/)
  await badge('CUSTOMS MODULES', 'CST').click()
  await expect(page).toHaveURL(/\/customs$/)
})

test('side menu: the titles of the modules are bold on one line, the badge of each group at the end of it, in every language', async ({
  page,
}) => {
  // one module of each group is on, whatever the tests beside this one switch
  await page.route('**/rpc/fn_modules_get*', async r => {
    const answer = await r.fetch()
    const modules = ['CST', 'QIZ', 'LCM'].map(code => ({ code, name: code, enabled: true }))
    await r.fulfill({ response: answer, json: { ...(await answer.json()), modules, off: [] } })
  })
  await signIn(page, 'manager')
  await page.goto(addr('/profile'))
  await openBlock(page, 'modules') // remembered, so it is open in each language
  const lines = page.locator('#byk-side [data-byk-mb="h"]')
  for (const lang of ['en', 'ar', 'tr', 'fr', 'es', 'zh-CN', 'de', 'hi', 'pt', 'ja', 'ru', 'ko']) {
    await page.context().addCookies([{ name: 'byk_lang', value: lang, domain: 'localhost', path: '/' }])
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(lines.locator('[data-byk-mb="b"]')).toHaveCount(4) // all but LOG come when the modules are read
    const look = () =>
      lines.evaluateAll(all =>
        all.map(line => {
          const [title, badge] = [...line.children].map(x => x.getBoundingClientRect())
          const row = line.getBoundingClientRect()
          const rtl = getComputedStyle(line).direction === 'rtl'
          return {
            translated:
              document.documentElement.lang === 'en' ||
              !/(LOGISTICS|CUSTOMS|COMPLIANCE|FINANCE) MODULES/i.test(line.textContent || ''),
            bold: getComputedStyle(line.children[0]).fontWeight,
            rtl,
            fits: line.children[0].scrollWidth <= line.children[0].clientWidth && title.height < 24,
            apart: rtl ? badge.right <= title.left : title.right <= badge.left,
            fromTheEnd: Math.round(rtl ? badge.left - row.left : row.right - badge.right),
          }
        }),
      )
    const right = { translated: true, bold: '700', rtl: lang === 'ar', fits: true, apart: true, fromTheEnd: 0 }
    await expect.poll(look, { message: lang }).toEqual([right, right, right, right])
  }
})

test('side menu: opened groups are remembered, and on a phone the keyboard goes in and out with it', async ({
  page,
}) => {
  await signIn(page, 'manager')
  await page.goto(addr('/profile'))
  const side = page.locator('#byk-side')
  const group = side.locator('nav button[aria-expanded]').first()
  await expect(group).toBeVisible()
  const was = await group.getAttribute('aria-expanded')
  const now = was === 'true' ? 'false' : 'true'
  await group.click()
  await expect(group).toHaveAttribute('aria-expanded', now)
  await page.reload()
  await expect.soft(group).toHaveAttribute('aria-expanded', now)

  // the pin
  await side.locator('.byk-side-pin').click()
  await page.mouse.move(900, 400)
  await expect(group).toHaveCount(0)
  await side.hover()
  await expect(group).toBeVisible()
  await side.locator('.byk-side-pin').click()

  await page.setViewportSize({ width: 390, height: 800 })
  const opener = page.getByRole('button', { name: 'Open menu' })
  await expect(opener).toBeVisible()
  const inside = () => page.evaluate(() => !!document.activeElement?.closest('#byk-side'))
  // closed: Tab does not go into the menu that is out of sight
  await opener.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  let went = false
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    went = went || (await inside())
  }
  expect.soft(went).toBe(false)
  await opener.click()
  await expect.soft(page.getByRole('button', { name: 'Close menu' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect.soft(opener).toBeFocused()
  await opener.click()
  await side.getByRole('link', { name: 'MY MAP' }).click()
  await page.waitForURL('**' + addr('/my-map') + '**')
})

test('Master Data: a new key keeps the row, only the chosen list is shown, and no answer is told', async ({ page }) => {
  addPerson('lister', 'super_admin', 'platform')
  for (const c of ['TSTONE', 'TSTTWO'])
    screenSql(`insert into public.mdx_tables (code, title, grp, kind, cols, key_cols, source, access, tenant_id)
      select '${c}', 'List ${c}', 'Custom', 'Lookup', '[{"n":"CODE","t":"text","req":true},{"n":"NAME","t":"text"}]', '{CODE}',
             'custom', '{"lm":"O","int":"R","ext":"N"}', tenant_id from public.users where username = 'manager'`)
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const code = drawer.getByLabel('CODE*', { exact: true })
  const keys = () =>
    screenSql(`select coalesce(string_agg(r.row_key || '=' || coalesce(r.data ->> 'NAME', ''), ' ' order by r.row_key), '')
      from public.mdx_rows r join public.mdx_tables t on t.id = r.table_id where t.code = 'TSTONE'`)
  await signIn(page, 'lister')
  await page.goto(addr('/admin/master-data?t=TSTONE'))
  await expect(main.getByText('NO ROWS YET')).toBeVisible()
  for (const k of ['A1', 'B1']) {
    await main.getByRole('button', { name: '+ ROW' }).click()
    await code.fill(k)
    await drawer.getByLabel('NAME', { exact: true }).fill('Name ' + k)
    await drawer.getByRole('button', { name: 'SAVE' }).click()
    await expect(drawer).toHaveCount(0)
  }
  expect(keys()).toBe('A1=Name A1 B1=Name B1')
  const row = (k: string) => main.locator('tbody tr', { hasText: 'Name ' + k })

  // the key of another row is refused
  await row('A1').click()
  await code.fill('B1')
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await expect.soft(page.getByText('B1 already exists')).toBeVisible()
  expect.soft(keys()).toBe('A1=Name A1 B1=Name B1')
  if (await drawer.count()) await drawer.getByRole('button', { name: 'CANCEL' }).click()

  // a new key, and the database does not take it: the row is still there
  const refuse = (r: Route) =>
    ['PATCH', 'POST'].includes(r.request().method())
      ? r.fulfill({ status: 400, json: { message: 'Not taken' } })
      : r.fallback()
  await page.route('**/rpc/mdx_upsert_row*', refuse)
  await page.route('**/rest/v1/mdx_rows*', refuse)
  const before = keys()
  await main.locator('tbody tr').last().click()
  await code.fill('C1')
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await expect(page.getByText('Not taken')).toBeVisible()
  expect.soft(keys()).toBe(before)
  await page.unroute('**/rpc/mdx_upsert_row*')
  await page.unroute('**/rest/v1/mdx_rows*')
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await expect(drawer).toHaveCount(0)
  expect.soft(keys()).toContain('C1=Name B1')
  expect.soft(keys()).not.toContain('B1=')

  // another list is chosen while the rows of this one are on their way
  const c1 = main.locator('tbody tr', { hasText: 'C1' })
  let free = () => {}
  const slow = new Promise<void>(r => (free = r))
  let fail = false
  const two = screenSql(`select id from public.mdx_tables where code = 'TSTTWO'`)
  await page.route('**/rpc/mdx_page_by*', async r => {
    if (fail) return r.fulfill({ status: 500, json: { message: 'x' } })
    if (r.request().postDataJSON().p_table === two) await slow
    await r.continue()
  })
  await main.getByText('ORGANIZATION · CUSTOM', { exact: true }).click()
  await main.getByRole('button', { name: /^TSTTWO/ }).click()
  await expect(main.getByText('List TSTTWO').nth(1)).toBeVisible()
  await expect.soft(c1).toHaveCount(0)
  await main.getByRole('button', { name: /^TSTONE/ }).click()
  await expect(c1).toBeVisible()
  free()
  await page.waitForTimeout(500)
  await expect.soft(c1).toHaveCount(1)

  fail = true
  await main.getByPlaceholder('Search rows…').fill('zzz')
  await expect.soft(main.getByRole('alert')).toBeVisible()
  await expect.soft(main.getByText('NO ROWS MATCH')).toHaveCount(0)
  fail = false
  if (await main.getByRole('alert').count()) {
    await main.getByRole('button', { name: 'TRY AGAIN' }).click()
    await expect(main.getByText('NO ROWS MATCH')).toBeVisible()
  }
  page.on('dialog', d => d.accept())
  await main.getByPlaceholder('Search rows…').fill('')
  await c1.click()
  await drawer.getByRole('button', { name: 'DELETE' }).click()
  await expect(drawer).toHaveCount(0)
  expect(keys()).not.toContain('C1')
})

test('every table: a click on a header sorts up and down, the line between headers sets the width, and the letters get larger', async ({
  page,
}) => {
  addPerson('table_sorter', 'logistics_director', 'manager')
  screenSql(`select t.as_person('manager');
    select public.fn_save_orders('PO', jsonb_agg(jsonb_build_object('order_no', o, 'order_date', d, 'stakeholder_id', t.id('DELTA'),
      'currency', 'USD', 'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'SORT', 'description_en', 'Sorted',
      'uom', 'KG', 'qty', q, 'unit_price', 1)))))
      from (values ('SORT-B', '2026-12-09', 900), ('SORT-A', '2026-11-30', 12000), ('SORT-C', '2026-12-10', 75)) x (o, d, q)`)
  await signIn(page, 'table_sorter')
  await page.goto(addr('/orders/purchase'))
  const main = page.getByRole('main')
  const head = (name: string) => main.getByRole('columnheader', { name, exact: true })
  /** The orders from top to bottom, as they are seen */
  const orders = () =>
    main.locator('tbody tr').evaluateAll(rows =>
      rows
        .map(r => ({ no: /SORT-[ABC]/.exec((r as HTMLElement).innerText)?.[0], top: r.getBoundingClientRect().top }))
        .filter(r => r.no)
        .sort((a, b) => a.top - b.top)
        .map(r => r.no?.slice(-1))
        .join(''),
    )
  await expect(head('TOTAL')).toHaveAttribute('aria-sort', 'none')
  await head('TOTAL').click()
  await expect.poll(orders).toBe('CBA') // 75, 900, 12,000
  await head('TOTAL').click()
  await expect(head('TOTAL')).toHaveAttribute('aria-sort', 'descending')
  await expect.poll(orders).toBe('ABC')
  await head('DATE').press('Enter')
  await expect.poll(orders).toBe('ABC') // November before December

  // by hand, from just past the line: narrower, then wider; the rows keep their order
  const width = async () => Math.round((await head('DATE').boundingBox())!.width)
  const drag = async (by: number) => {
    const box = (await head('DATE').boundingBox())!
    await page.mouse.move(box.x + box.width + 4, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width + 4 + by, box.y + 8, { steps: 5 })
    await page.mouse.up()
  }
  const was = await width()
  await drag(-30)
  await expect.poll(width).toBeLessThan(was - 20)
  await drag(120)
  await expect.poll(width).toBeGreaterThan(was + 70)
  await expect(head('DATE')).toHaveAttribute('aria-sort', 'ascending') // a drag is no click
  await expect.poll(orders).toBe('ABC')

  await head('DATE').hover()
  await page.getByRole('button', { name: /COLUMNS/ }).click()
  await expect(page.getByRole('checkbox', { name: 'Show ACTIONS' })).toBeVisible()
  const cell = main.locator('tbody tr').first().locator('td').nth(1)
  const size = () => cell.evaluate(c => parseFloat(getComputedStyle(c).fontSize))
  const before = await size()
  await page.getByRole('button', { name: 'Larger letters' }).click()
  await page.getByRole('button', { name: 'Larger letters' }).click()
  await expect.poll(size).toBe(before + 2)
  await page.getByRole('button', { name: 'DONE' }).click()

  // the table is found again as it was left
  await expect
    .poll(() =>
      screenSql(`select count(*) from public.ui_table_layouts l join public.users u on u.id = l.user_id
        where u.username = 'table_sorter' and pref -> 'sort' ->> 'col' = 'DATE' and pref ? 'size' and pref ? 'widths'`),
    )
    .toBe('1')
  await page.reload()
  await expect(head('DATE')).toHaveAttribute('aria-sort', 'ascending')
  await expect.poll(size).toBe(before + 2)

  // taken back: the table and the number in the settings are as before
  await head('DATE').hover()
  await page.getByRole('button', { name: /COLUMNS/ }).click()
  const shown = page.getByRole('group', { name: 'FONT SIZE' })
  await expect(shown).toContainText(String(before + 2))
  await page.getByRole('button', { name: 'RESET TABLE' }).click()
  await expect.poll(size).toBe(before)
  await expect(shown).toContainText(String(before))
})

test('table columns: a choice follows its person only, stays reset, and a refused save is tried again', async ({
  page,
}) => {
  addPerson('column_one', 'super_admin', 'platform')
  addPerson('column_two', 'super_admin', 'platform')
  const stored = (who: string) =>
    screenSql(`select count(*) from public.ui_table_layouts l join public.users u on u.id = l.user_id
      where u.username = '${who}' and l.pref ? 'hidden'`)
  const chooser = page.getByRole('button', { name: /COLUMNS/ })
  const table = page.locator('.byk-main table[data-tk]').first()
  const second = table.locator('thead th').nth(1)
  const show = async () => {
    await expect(async () => {
      await page.mouse.move(5, 5)
      await table.locator('thead th').first().hover()
      await expect(chooser).toBeVisible({ timeout: 500 })
    }).toPass()
    await chooser.click()
  }
  const open = async (who: string) => {
    await signIn(page, who)
    await page.goto(addr('/admin/change-log'))
    await expect(table).toBeVisible()
    await page.waitForLoadState('networkidle')
  }
  const saves = '**/rest/v1/ui_table_layouts*'

  // the account does not take the first change: it is kept, and brought there at the next visit
  await open('column_one')
  await page.route(saves, r => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: {} }) : r.fallback()))
  await show()
  await page.getByRole('checkbox', { name: /^Show/ }).nth(1).uncheck()
  await expect(second).toBeHidden()
  await page.waitForTimeout(1000)
  await page.unroute(saves)
  await page.reload()
  await expect.poll(() => stored('column_one')).toBe('1')
  await expect(second).toBeHidden()

  // moved and widened columns
  await show()
  await page
    .getByRole('button', { name: /^Move .* right$/ })
    .first()
    .click()
  await expect(table).toHaveCSS('display', 'block')
  await page.getByRole('button', { name: 'DONE' }).click()

  // the same with the mouse on the header: a column is made wider at its edge, and dragged to another place
  const heads = table.locator('thead th:visible')
  const edge = (await heads.first().boundingBox())!
  await page.mouse.move(edge.x + edge.width - 3, edge.y + 8)
  await page.mouse.down()
  await page.mouse.move(edge.x + edge.width + 57, edge.y + 8, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await heads.first().boundingBox())!.width - edge.width)).toBeGreaterThan(40)
  /** The names in the order they are seen: the page moves columns, not the cells behind them */
  const names = () =>
    heads.evaluateAll(all =>
      all
        .map(h => ({ name: (h as HTMLElement).innerText, left: h.getBoundingClientRect().left }))
        .sort((a, b) => a.left - b.left)
        .map(h => h.name),
    )
  const was = await names()
  await heads
    .nth(1)
    .dragTo(heads.nth(2), { targetPosition: { x: (await heads.nth(2).boundingBox())!.width - 12, y: 8 } })
  await expect.poll(names).toEqual([was[0], was[2], was[1], ...was.slice(3)])

  // everybody was taken back to the default: the copy in this browser does not bring the old layout back
  await expect
    .poll(() =>
      screenSql(`select pref ? 'order' from public.ui_table_layouts l
    join public.users u on u.id = l.user_id where u.username = 'column_one' and pref ? 'hidden'`),
    )
    .toBe('t')
  // the last change goes to the account a moment later; one that is not there yet is brought there at the next visit
  await expect
    .poll(() => page.evaluate(() => Object.values(localStorage).some(kept => kept.includes('"unsaved":{}'))))
    .toBe(true)
  screenSql(`delete from public.ui_table_layouts where pref ? 'hidden'`)
  await page.reload()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1000)
  expect.soft(stored('column_one')).toBe('0')
  await expect.soft(second).toBeVisible()

  // another person in the same browser
  await show()
  if (await second.isVisible()) await page.getByRole('checkbox', { name: /^Show/ }).nth(1).uncheck()
  await expect.poll(() => stored('column_one')).toBe('1')
  await page.context().clearCookies()
  await open('column_two')
  await page.waitForTimeout(1000)
  expect.soft(stored('column_two')).toBe('0')
  await expect.soft(second).toBeVisible()
})

test('two-step sign-in is turned on and off, and not known is not the same as off', async ({ page }) => {
  addPerson('two_step', 'stakeholder_user', 'manager')
  await signIn(page, 'two_step')
  let on = false
  let refuse = true
  let user = {}
  await page.route('**/auth/v1/user', async r => {
    if (refuse) return r.fulfill({ status: 500, json: { code: 500, msg: 'No answer now' } })
    const person = await (await r.fetch()).json()
    const factor = { id: 'f1', factor_type: 'totp', status: 'verified', created_at: '', updated_at: '' }
    user = { ...person, factors: on ? [factor] : [] }
    return r.fulfill({ json: user })
  })
  await page.route('**/auth/v1/factors', r =>
    r.fulfill({
      json: { id: 'f1', type: 'totp', totp: { qr_code: '<svg/>', secret: 'ABCD2345', uri: 'otpauth://x' } },
    }),
  )
  await page.route('**/auth/v1/factors/f1/challenge', r =>
    r.fulfill({ json: { id: 'c1', type: 'totp', expires_at: 1 } }),
  )
  await page.route('**/auth/v1/factors/f1/verify', r => {
    if (r.request().postDataJSON().code !== '123456') return r.fulfill({ status: 422, json: { msg: 'Invalid code' } })
    on = true
    const access_token = r.request().headers().authorization.replace('Bearer ', '')
    return r.fulfill({
      json: { access_token, token_type: 'bearer', expires_in: 7200, refresh_token: 'two_step', user },
    })
  })
  await page.route('**/auth/v1/factors/f1', r => {
    on = false
    return r.fulfill({ json: { id: 'f1' } })
  })
  const main = page.getByRole('main')
  await page.goto(addr('/security'))
  const again = main.getByRole('button', { name: 'TRY AGAIN' })
  await expect(again).toBeVisible()
  await expect(main.getByText('Two-step sign-in is off for your account.')).toHaveCount(0)
  refuse = false
  await again.click()
  await expect(main.getByText('Two-step sign-in is off for your account.')).toBeVisible()

  await main.getByRole('button', { name: 'TURN ON' }).click()
  await expect(main.getByText('ABCD2345')).toBeVisible()
  await main.getByRole('button', { name: 'CANCEL' }).click()
  await main.getByRole('button', { name: 'TURN ON' }).click()
  const code = main.locator('input[autocomplete="one-time-code"]')
  await code.fill('111 111')
  await main.getByRole('button', { name: 'VERIFY' }).click()
  await expect(main.getByText('That code did not work. Try again with the newest code.')).toBeVisible()
  await expect(code).toHaveValue('')
  await code.fill('123 456')
  await main.getByRole('button', { name: 'VERIFY' }).click()
  await expect(main.getByText('Two-step sign-in is on for your account.')).toBeVisible()

  await main.getByRole('button', { name: 'TURN OFF' }).click()
  await main.getByRole('button', { name: 'CANCEL' }).click()
  await main.getByRole('button', { name: 'TURN OFF' }).click()
  await main.getByRole('button', { name: 'YES, TURN OFF' }).click()
  await expect(main.getByText('Two-step sign-in is off for your account.')).toBeVisible()
})

test('a session that was ended elsewhere says why on the sign-in page, and a script at the keys is reported', async ({
  page,
}) => {
  addPerson('ended_one', 'stakeholder_user', 'manager')
  await signIn(page, 'ended_one')
  // the server says stop at the next look
  await page.route('**/rpc/fn_session_touch', r => r.fulfill({ json: { ok: false, reason: 'admin' } }))
  await page.goto(addr('/settings'))
  await page.waitForURL('**' + addr('/login') + '**')
  await expect(page.getByText('An administrator signed you out of all sessions. Sign in again.')).toBeVisible()
  await page.unroute('**/rpc/fn_session_touch')

  // the sign-in is gone while a page is open (ended in another tab): the page does not stay there without its data
  await signIn(page, 'ended_one')
  await page.goto(addr('/profile'))
  await expect(page.getByRole('main').getByLabel('FULL NAME')).toHaveValue('ended_one')
  await page.context().clearCookies()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForURL('**' + addr('/login') + '**')
  await expect(page.getByText('Your session has ended. Sign in again.')).toBeVisible()

  // a browser that says it is driven by a program
  await page.context().clearCookies()
  await signIn(page, 'ended_one')
  await page.route('**/rpc/fn_session_policy', r => r.fulfill({ json: { bot_check: true } }))
  const told = page.waitForRequest('**/rpc/fn_session_flag_bot')
  await page.route('**/rpc/fn_session_flag_bot', r => r.fulfill({ json: { ok: false } }))
  await page.goto(addr('/settings'))
  expect((await told).postDataJSON().p_signal).toMatch(/webdriver|HeadlessChrome/)
  await page.waitForURL('**' + addr('/login') + '**')
  await expect(page.getByText(/automated \(non-human\) use of your account was detected/)).toBeVisible()

  // one that does not say so: clicks and typing without a hand on the mouse or the keys
  await page.context().clearCookies()
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
    Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140' })
    for (const name of ['__playwright__binding__', '__pwInitScripts']) Reflect.deleteProperty(window, name)
  })
  await signIn(page, 'ended_one')
  const signals: string[] = []
  await page.route('**/rpc/fn_session_flag_bot', r => {
    signals.push(r.request().postDataJSON().p_signal)
    return r.fulfill({ json: { ok: true } })
  })
  const policy = page.waitForResponse('**/rpc/fn_session_policy')
  await page.goto(addr('/settings'))
  await policy
  await page.waitForTimeout(1700)
  const heading = page.getByText('MY ACCOUNT SETTINGS', { exact: true }).last()
  await heading.evaluate((el: HTMLElement) => {
    el.click()
    el.click()
  })
  await expect.poll(() => signals).toContain('clicks injected by a script')
})

test('settings: a ready theme, a theme of my own, and a colour that is none', async ({ page }) => {
  addPerson('painter', 'stakeholder_user', 'manager')
  await signIn(page, 'painter')
  await page.goto(addr('/settings?open=appearance'))
  const card = page.locator('[data-byk-ap]')
  const html = page.locator('html')
  const press = (name: string) => card.getByRole('button', { name, exact: true }).click()
  /** A choice opens the page again in its new look: the next press waits until that is done */
  const choose = async (name: string) => {
    const opened = page.waitForEvent('load')
    await press(name)
    await opened
    await page.waitForLoadState('networkidle')
  }
  await choose('DAYLIGHT')
  await expect(html).toHaveAttribute('data-theme', 'light')

  // shown while choosing, gone with CANCEL
  await press('+ BUILD MY OWN')
  await card.getByRole('button', { name: 'DARK', exact: true }).click()
  await press('CANCEL')
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(card.getByText('BUILD MY OWN THEME')).toHaveCount(0)

  await press('+ BUILD MY OWN')
  await card.getByLabel('THEME NAME').fill('Nile blue')
  await card.locator('select').selectOption({ label: 'VOID DARK' })
  const first = card.locator('label input[maxlength="7"]').first()
  await first.fill('#12')
  await press('SAVE AND USE')
  await expect(card.getByText('Each colour must be written as #RRGGBB')).toBeVisible()
  await first.fill('#102030')
  await choose('SAVE AND USE')
  await expect(card.getByText('✓ NILE BLUE')).toBeVisible()
  await expect(html).toHaveAttribute('data-theme', 'dark')

  await press('EDIT')
  await card.getByLabel('THEME NAME').fill('Nile green')
  await choose('SAVE AND USE')
  await expect(card.getByText('✓ NILE GREEN')).toBeVisible()
  // text size and font; then the own theme is deleted, which is asked twice
  // the page opens again so quickly that the way to the account can be cut off: the page then sends the choice once more
  const kept = (what: string) =>
    screenSql(`select pref->>'${what}' from public.ui_table_layouts l join public.users u on u.id = l.user_id
      where u.username = 'painter' and table_key = '_appearance'`)
  await page.route('**/rest/v1/ui_table_layouts*', r => (r.request().method() === 'POST' ? r.abort() : r.fallback()), {
    times: 1,
  })
  await choose('LARGE')
  await expect.poll(() => kept('size')).toBe('112')
  await press('DELETE')
  await choose('SURE?')
  await expect(card.getByText('NILE GREEN')).toHaveCount(0)
  await expect(card.getByText('VOID DARK (DEFAULT)')).toBeVisible()
  await choose('RESET TO DEFAULT')
  await expect.poll(() => kept('theme')).toBe('void')
})

test('container tracking: a typing mistake is stopped, a refusal is told, and the journey is shown', async ({
  page,
}) => {
  addPerson('tracker', 'portal_admin', 'platform')
  await signIn(page, 'tracker')
  await page.goto(addr('/container-tracking'))
  const main = page.getByRole('main')
  const track = main.getByRole('button', { name: 'TRACK', exact: true })
  const number = main.getByPlaceholder('ABCU1234560')
  await number.fill('abcu 1234567')
  await track.click()
  await expect(page.getByText('This is not a container number.')).toBeVisible()
  await page.route('**/api/route/container', r => r.fulfill({ status: 502, json: { error: 'No line knows it' } }), {
    times: 1,
  })
  await number.fill('abcu 123456-0')
  await track.click()
  await expect(page.getByText('No line knows it')).toBeVisible()
  const [from, to] = [
    { name: 'Shanghai', code: 'CNSHA', country: 'CN', timezone: 'Asia/Shanghai' },
    { name: 'Alexandria', code: 'EGALY', country: 'EG', timezone: null },
  ]
  const stop = { arrival: null, arrived: false, departure: null, departed: false }
  const event = { code: null, place: null, time: null, actual: false, mode: null, vessel: null, voyage: null }
  await page.route('**/api/route/container', r => {
    expect(r.request().postDataJSON()).toEqual({ container: 'ABCU1234560', line: 'MSCU' })
    return r.fulfill({
      json: {
        ...{ container: 'ABCU1234560', line: 'MSC', equipment: '45G1', delivered: false, miles_to_go: 3100.4 },
        stops: [
          { ...stop, role: 'PORT OF LOADING', place: from, departure: '2026-12-10T20:00:00Z', departed: true },
          { ...stop, role: 'PORT OF DISCHARGE', place: to, arrival: '2027-01-08T06:00:00Z' },
        ],
        events: [
          {
            ...event,
            code: 'LOAD',
            name: 'x',
            place: from,
            time: '2026-12-10T08:00:00Z',
            actual: true,
            vessel: 'EVER ONE',
          },
          { ...event, name: 'Cargo received' },
        ],
        position: { lat: 12.5, lon: 70.25, estimated: true, seen_at: '2026-12-25T10:00:00Z' },
      },
    })
  })
  await main.getByPlaceholder('MSCU, or leave it empty').fill('mscu')
  await track.click()
  const box = main.getByRole('region', { name: 'ABCU1234560' })
  // each time is the time at its own place
  await expect(box.getByText('Dec 11, 2026, 04:00')).toBeVisible()
  await expect(box.getByText('Jan 8, 2027, 06:00 UTC')).toBeVisible()
  await expect(box.getByRole('row', { name: /Loaded.*EVER ONE.*CONFIRMED/ })).toBeVisible()
  await expect(box.getByRole('row', { name: /Cargo received.*EXPECTED/ })).toBeVisible()
  await expect(box.getByText('3,100 nautical miles to go')).toBeVisible()
  await expect(box.getByRole('link', { name: '12.500, 70.250' })).toHaveAttribute('href', /openstreetmap/)
})

test('truck route: places are searched, a shipment fills in its own places only, and a refusal is told', async ({
  page,
}) => {
  let refuse = true
  await page.route('**/rpc/fn_truck_shipments', r =>
    refuse
      ? r.fulfill({ status: 500, json: { message: 'No shipments now' } })
      : r.fulfill({
          json: [
            { id: 'a', reference: 'TR-1', module_code: 'LIN', from_code: 'EGALY', to_code: 'EGCAI' },
            { id: 'b', reference: 'TR-2', module_code: 'LOU', from_code: null, to_code: 'EGSUZ' },
          ],
        }),
  )
  // the places are kept and searched in the browser
  await page.route('**/rpc/fn_cache_ports', r =>
    r.fulfill({ json: [['EGPSD', 'Port Said', 'EG', 'Egypt', true, false, false]] }),
  )
  await signIn(page, 'manager')
  await page.goto(addr('/truck-route'))
  const main = page.getByRole('main')
  await expect(main.getByText('No shipments now')).toBeVisible()
  refuse = false
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  const from = main.getByPlaceholder('EGALY or 30.04,31.23')
  const to = main.getByPlaceholder('EGCAI or 31.20,29.91')
  const calculate = main.getByRole('button', { name: 'CALCULATE ROUTE' })
  await calculate.click()
  await expect(page.getByText('Pick a FROM and a TO place')).toBeVisible()
  const shipment = main.locator('select').first()
  await shipment.selectOption('a')
  await expect(from).toHaveValue('EGALY')
  await shipment.selectOption('b')
  await expect(from).toHaveValue('')
  await expect(to).toHaveValue('EGSUZ')
  await from.fill('egpsd')
  await expect(page.locator('#byk-tr-ports option')).toHaveText('EGPSD · Port Said')

  await page.route('**/api/route/truck', r => r.fulfill({ status: 502, json: { error: 'No road found' } }), {
    times: 1,
  })
  await calculate.click()
  await expect(page.getByText('No road found')).toBeVisible()
  await page.route('**/api/route/truck', r => {
    expect(r.request().postDataJSON()).toMatchObject({ from: 'EGPSD', to: 'EGSUZ', weight_t: '40', hazmat: false })
    const road = { has_toll: true, has_highway: true, has_ferry: false }
    return r.fulfill({
      json: { km: 1170, minutes: 135, ...road, from: { code: 'EGPSD', name: 'Port Said' }, to: null },
    })
  })
  await calculate.click()
  await expect(main.getByText('1,170 km')).toBeVisible()
  await expect(main.getByText('2 h 15 min')).toBeVisible()
  await expect(main.getByText('TOLL ROAD')).toBeVisible()
  await expect(main.getByText('FERRY')).toHaveCount(0)
})

test('a tool of a shipment: what is missing is told, rules give the verdict, and the AI fills them in', async ({
  page,
}) => {
  const fields = `[{"key":"box","label":"Box number","type":"TEXT","required":true},{"key":"kg","label":"Weight","type":"NUMBER"},
    {"key":"kind","label":"Kind","type":"DROPDOWN","options":["Dry","Cold"]},{"key":"ok","label":"Sealed","type":"YES_NO"},
    {"key":"day","label":"Day","type":"DATE"},{"key":"why","label":"Remarks","type":"LONG_TEXT"}]`
  screenSql(`insert into public.system_tools (code, name, kind, fields, checks, instructions) values
    ('BOX_CHECK', 'Box check', 'CHECKLIST', '${fields}', '[{"category":"Seal","rule":"Seal is whole"},{"category":"Floor","rule":"Floor is dry"}]', 'Look at the box'),
    ('BOX_AI', 'Box by AI', 'AI', '[]', '[{"category":"Seal","rule":"Seal is whole"}]', 'Look at the box')`)
  const id = screenSql(`select s.id from public.shipments s join public.users u on u.tenant_id = s.tenant_id
    where u.username = 'manager' and s.reference <> 'SHARE-1' order by s.id limit 1`)
  await signIn(page, 'manager')
  await page.goto(addr(`/shipments/${id}/tool/BOX_CHECK`))
  const main = page.getByRole('main')
  const unfold = (name: string) => main.getByText(name, { exact: true }).click()
  await unfold('DETAILS')
  await unfold('RULES')
  const save = main.getByRole('button', { name: 'SAVE', exact: true })
  await save.click()
  await expect(page.getByText('Fill in: Box number')).toBeVisible()
  await main.getByLabel(/^BOX NUMBER/).fill('MSCU1')
  await main.getByLabel('WEIGHT').fill('12')
  await main.getByLabel('KIND').selectOption('Cold')
  await main.getByLabel('SEALED').selectOption('YES')
  await main.getByLabel('REMARKS').fill('None')
  const rule = main.locator('select').filter({ has: page.locator('option', { hasText: 'Not applicable' }) })
  await rule.first().selectOption('PASS')
  await expect(main.getByText('REVIEW', { exact: true })).toBeVisible()
  await rule.last().selectOption('FAIL')
  await expect(main.getByText('FAIL', { exact: true })).toBeVisible()
  await main.getByPlaceholder('Note (optional)').last().fill('Wet')
  await save.click()
  await expect(page.getByText('✓ Saved', { exact: true })).toBeVisible()
  await page.reload()
  await unfold('RULES')
  await expect(main.getByText(/^Last saved/)).toBeVisible()
  await expect(main.getByPlaceholder('Note (optional)').last()).toHaveValue('Wet')

  await page.route('**/api/tools/ai', r => r.fulfill({ json: { ok: false, error: 'The AI is busy' } }), { times: 1 })
  await page.goto(addr(`/shipments/${id}/tool/BOX_AI`))
  const ask = main.getByRole('button', { name: /CHECK WITH AI/ })
  await ask.click()
  await expect(page.getByText('The AI is busy')).toBeVisible()
  const checks = [{ category: 'Seal', rule: 'Seal is whole', result: 'PASS', note: 'Looks fine' }]
  await page.route('**/api/tools/ai', r =>
    r.fulfill({ json: { ok: true, result: { checks, summary: 'All good here', verdict: 'PASS' } } }),
  )
  await ask.click()
  await unfold('RULES (CHECKED BY THE AI)')
  await unfold('AI SUMMARY')
  await expect(main.getByText('All good here')).toBeVisible()
  await expect(main.getByText('Looks fine')).toBeVisible()
  await expect(page.getByText('✓ Saved', { exact: true })).toBeVisible()
})

test('act as: only the organizations of the chosen kind are offered, and a refused STOP is told', async ({ page }) => {
  addPerson('act_for', 'super_admin', 'platform')
  await signIn(page, 'act_for')
  await page.goto(addr('/shipments'))
  const party = (n: number, name: string) => ({
    json: [{ organization_id: `00000000-0000-4000-8000-00000000000${n}`, prt_code: `P${n}`, name, country: 'EG' }],
  })
  let vendors = 0
  let answerLate = () => {}
  const late = new Promise<void>(done => (answerLate = done))
  await page.route('**/rest/v1/rpc/fn_act_as_parties_for_v2', async r => {
    if (r.request().postDataJSON().p_type === 'CUS') {
      await late
      return r.fulfill(party(1, 'LATE CUSTOMER'))
    }
    return vendors++ ? r.fulfill(party(2, 'QUICK VENDOR')) : r.fulfill({ status: 500, json: { message: 'down' } })
  })
  await openBlock(page, 'person')
  await page
    .getByRole('button', { name: /^ACT AS/ })
    .first()
    .click()
  await expect(page.getByLabel('Portal Customer')).toHaveValue(/.+/)
  const asked = page.waitForRequest(r => r.url().includes('fn_act_as_parties_for_v2'))
  await page.getByRole('button', { name: 'CUSTOMER', exact: true }).click()
  await asked
  await expect.soft(page.getByText('No customers found.')).toBeHidden({ timeout: 500 })
  await page.getByRole('button', { name: 'VENDOR', exact: true }).click()
  // no answer: said, and asked again
  await expect.soft(page.getByText('No vendors found.')).toBeHidden()
  const again = page.getByRole('button', { name: 'TRY AGAIN' })
  await expect.soft(again).toBeVisible()
  if (await again.isVisible()) await again.click()
  else await page.getByPlaceholder('Search vendor name or code').fill('q')
  await expect(page.getByText('QUICK VENDOR')).toBeVisible()
  const answered = page.waitForResponse(async r => (await r.text()).includes('LATE CUSTOMER'))
  answerLate()
  await answered
  await page.waitForTimeout(300)
  await expect.soft(page.getByText('LATE CUSTOMER')).toBeHidden()
  await expect.soft(page.getByText('QUICK VENDOR')).toBeVisible()

  // for a Portal Customer, and back
  await page.getByRole('button', { name: 'ACT AS ITS LOGISTICS MANAGER' }).click()
  const bar = page.locator('.byk-actbar')
  await expect(bar).toContainText('ACTING AS LOGISTICS MANAGER')
  await expect(page).toHaveURL(/company=/)
  // My MAP that fills the window leaves STOP in reach
  await page.goto(addr('/my-map/full'))
  await expect(page.locator('.byk-mapwrap')).toBeVisible()
  await bar.getByRole('button', { name: 'STOP' }).click({ trial: true })
  await page.route('**/rest/v1/rpc/fn_act_as_manager_stop', r => r.fulfill({ status: 500, json: { message: 'down' } }))
  await bar.getByRole('button', { name: 'STOP' }).click()
  await expect.soft(bar.getByRole('alert')).toBeVisible()
  await page.unroute('**/rest/v1/rpc/fn_act_as_manager_stop')
  await bar.getByRole('button', { name: 'STOP' }).click()
  await expect(bar).toBeHidden()
})

test('the Portal Super Admin works as Portal Admin: refused, started, on every page, back with STOP', async ({
  page,
}) => {
  addPerson('super_as_admin', 'super_admin', 'platform')
  await signIn(page, 'super_as_admin')
  await page.goto(addr('/platform/icons'))
  const start = page.getByRole('button', { name: 'ACT AS PORTAL ADMIN' })
  const role = page.locator('.byk-foot-role').first()
  await openBlock(page, 'person')
  const open = () =>
    page
      .getByRole('button', { name: /^ACT AS/ })
      .first()
      .click()
  await expect(role).toHaveText(/SUPER ADMIN/i)
  await open()
  await page.route('**/rpc/fn_act_as_admin_start', r => r.fulfill({ status: 500, json: { message: 'Not now' } }), {
    times: 1,
  })
  await start.click()
  await expect(page.getByText('Not now')).toBeVisible()
  await start.click()
  const bar = page.locator('.byk-actbar')
  await expect(bar).toContainText('ACTING AS PORTAL ADMIN')
  await expect(role).toHaveText(/PORTAL ADMIN/i)
  await expect(role).not.toHaveText(/SUPER/i)
  await page.goto(addr('/platform/icons'))
  await expect(page.getByText('The icon library is only for the Portal Super Admin.')).toBeVisible()
  // the window does not offer it twice, and a Portal Customer can still be chosen
  await open()
  await expect(page.getByRole('button', { name: 'ACT AS ITS LOGISTICS MANAGER' })).toBeVisible()
  await expect(start).toHaveCount(0)
  await page.getByRole('button', { name: 'CLOSE', exact: true }).click()
  await bar.getByRole('button', { name: 'STOP' }).click()
  await expect(bar).toBeHidden()
  await expect(role).toHaveText(/SUPER ADMIN/i)
})

test('STOP goes back one step: from a vendor to the Logistics Manager who chose it, then to the Super Admin', async ({
  page,
}) => {
  addPerson('super_steps', 'super_admin', 'platform')
  const customer = screenSql(`select tenant_id from public.users where username = 'manager'`)
  await signIn(page, 'super_steps')
  const bar = page.locator('.byk-actbar')
  const vendors = page.getByRole('dialog').getByRole('button', { name: 'AS EXTERNAL ADMIN' })
  await openBlock(page, 'person')
  await page
    .getByRole('button', { name: /^ACT AS/ })
    .first()
    .click()
  await page.getByLabel('Portal Customer').selectOption(customer)
  await page.getByRole('button', { name: 'ACT AS ITS LOGISTICS MANAGER' }).click()
  await expect(bar).toContainText('ACTING AS LOGISTICS MANAGER')
  // as one vendor, back to the manager, and then as a vendor again: the manager chooses
  for (const _ of ['one', 'the next']) {
    await bar.getByRole('button', { name: 'ACT AS EXTERNAL ORGANIZATION' }).click()
    await page.getByRole('button', { name: 'VENDOR', exact: true }).click()
    await vendors.first().click()
    await expect(bar).toContainText('ACTING AS EXTERNAL ADMIN')
    await bar.getByRole('button', { name: 'STOP · BACK TO LOGISTICS MANAGER' }).click()
    await expect(bar).toContainText('ACTING AS LOGISTICS MANAGER')
  }
  await bar.getByRole('button', { name: 'STOP', exact: true }).click()
  await expect(bar).toBeHidden()
  await expect(page.locator('.byk-foot-role').first()).toHaveText(/SUPER ADMIN/i)
})

test('an external organization asks to become a Portal Customer: refused, asked again, opened for the upgrade', async ({
  browser,
}) => {
  addPerson('ext_admin', 'stakeholder_admin', 'manager')
  addPerson('approver', 'super_admin', 'platform')
  const org = `(select organization_id from core.organizations where legal_name_en = 'Fresh Vendor')`
  screenSql(
    `set session_replication_role = replica; update public.users set tenant_id = ${org} where username = 'ext_admin'`,
  )
  const [asks, decides] = [await browser.newPage(), await browser.newPage()]
  await signIn(asks, 'ext_admin')
  const open = asks.getByRole('button', { name: 'UPGRADE TO PORTAL CUSTOMER' })
  const drawer = asks.getByRole('dialog', { name: 'UPGRADE TO PORTAL CUSTOMER' })
  const send = drawer.getByRole('button', { name: 'SEND REQUEST' })
  await openBlock(asks, 'person')
  await open.click()
  await drawer.getByRole('button', { name: 'CANCEL' }).click()
  await open.click()
  await drawer.getByPlaceholder('Message to ByKONSOL (optional)').fill('We grow')
  await asks.route('**/rpc/fn_upgrade_request', r => r.fulfill({ status: 500, json: { message: 'Not now' } }), {
    times: 1,
  })
  await send.click()
  await expect(drawer.getByText('Not now')).toBeVisible()
  await expect(drawer.getByPlaceholder('Message to ByKONSOL (optional)')).toHaveValue('We grow')
  await send.click()
  await expect(asks.getByRole('button', { name: 'UPGRADE REQUESTED' })).toBeVisible()

  await signIn(decides, 'approver')
  const list = async () => {
    await decides.goto(addr('/platform/organizations'))
    await expect(decides.getByText('UPGRADE REQUESTS · 1')).toBeVisible()
  }
  await list()
  await expect(decides.getByText('“We grow”')).toBeVisible()
  await decides.getByRole('button', { name: 'REJECT', exact: true }).first().click()
  await expect(decides.getByText('Request rejected')).toBeVisible()
  await expect(decides.getByText('“We grow”')).toHaveCount(0)

  // told at the next visit, and asked once more
  await asks.reload()
  await open.click()
  await expect(drawer.getByText('Your last request was not approved')).toBeVisible()
  await drawer.getByPlaceholder('Message to ByKONSOL (optional)').fill('We grew')
  await send.click()
  await expect(asks.getByRole('button', { name: 'UPGRADE REQUESTED' })).toBeVisible()
  await list()
  // APPROVE opens the guided window with the request; other tests need this organization as it is, so the upgrade is not made
  await decides.getByRole('button', { name: 'APPROVE', exact: true }).first().click()
  const guided = decides.getByRole('dialog', { name: 'UPGRADE TO PORTAL CUSTOMER' })
  await expect(guided.getByText('Its External Admin asked for this upgrade.')).toBeVisible()
  await expect(guided.getByText('“We grew”')).toBeVisible()
  await expect(guided.getByText(/^Fresh Vendor keeps its ID/)).toBeVisible()
  await decides.route('**/rpc/fn_make_portal_company', r => r.fulfill({ status: 500, json: { message: 'Not now' } }))
  await guided.getByRole('button', { name: 'MAKE PORTAL CUSTOMER' }).click()
  await expect(decides.getByText('Not now')).toBeVisible()
  await expect(guided.getByRole('button', { name: 'MAKE PORTAL CUSTOMER' })).toBeEnabled()
})

test('tasks done on behalf of an external organization: started, completed, decided, and a refusal is told', async ({
  page,
}) => {
  addPerson('on_behalf', 'super_admin', 'platform')
  const step = (n: number, more: object) => ({
    ...{ ss_id: `s${n}`, shipment_id: 'x', reference: `BEHALF-${n}`, description: null, step_name: `Task ${n}` },
    ...{ phase_name: null, status: 'PENDING', due_at: '2026-12-24T10:00:00Z', kind: null, party_named: true, ...more },
  })
  let steps = [step(1, {}), step(2, { kind: 'APPROVAL' }), step(3, { kind: 'DECISION', party_named: false })]
  let refuse = true
  const sent: object[] = []
  await signIn(page, 'on_behalf')
  await page.route('**/rpc/fn_act_as_current', r =>
    r.fulfill({
      json: {
        types: ['VND'],
        active: true,
        party_type: 'VND',
        name: 'Fresh Vendor',
        prt_code: 'V1',
        organization_id: 'x',
      },
    }),
  )
  await page.route('**/rpc/fn_act_as_steps', r =>
    refuse ? r.fulfill({ status: 500, json: { message: 'No tasks now' } }) : r.fulfill({ json: steps }),
  )
  await page.route('**/rpc/fn_act_as_set_step', r => {
    const asked = r.request().postDataJSON()
    sent.push([asked.p_ss, asked.p_status, asked.p_outcome])
    if (asked.p_ss === 's3') return r.fulfill({ status: 400, json: { message: 'Not your step' } })
    steps = steps.flatMap(s =>
      s.ss_id !== asked.p_ss ? [s] : asked.p_status === 'COMPLETED' ? [] : [{ ...s, status: 'IN_PROGRESS' }],
    )
    return r.fulfill({ json: {} })
  })
  await page.goto(addr('/act-as'))
  await expect(page.getByText('No tasks now').first()).toBeVisible()
  await expect(page.getByText('No open steps for this external organization right now.')).toHaveCount(0)
  refuse = false
  // the portal of the external organization covers every page
  await page.goto(addr('/profile'))
  await expect(page.getByRole('button', { name: 'STOP · BACK TO MY PAGE' })).toBeVisible()
  const task = (n: number) => page.getByRole('row').filter({ hasText: `BEHALF-${n}` })
  const press = (n: number, name: string) => task(n).getByRole('button', { name, exact: true }).click()
  await press(1, 'START')
  await expect(task(1)).toContainText('IN PROGRESS')
  await press(1, 'COMPLETE')
  await expect(page.getByText('Step completed on their behalf.').first()).toBeVisible()
  await expect(task(1)).toHaveCount(0)
  await press(2, 'REJECT')
  await expect(task(2)).toHaveCount(0)
  await expect(task(3)).toContainText('NO EXTERNAL ORGANIZATION NAMED YET')
  await press(3, 'YES')
  await expect(page.getByText('Not your step').first()).toBeVisible()
  await expect(task(3)).toBeVisible()
  expect(sent).toEqual([
    ['s1', 'IN_PROGRESS', null],
    ['s1', 'COMPLETED', null],
    ['s2', 'COMPLETED', 'NO'],
    ['s3', 'COMPLETED', 'YES'],
  ])
})

test("the director's desk: one new good, external organization and location for several organizations", async ({
  page,
}) => {
  addPerson('desk_head', 'logistics_director', 'manager')
  screenSql(`insert into public.director_organizations (user_id, tenant_id, lm_approves_since)
    select d.id, m.tenant_id, now() from public.users d, public.users m
     where d.username = 'desk_head' and m.username in ('manager', 'delta_manager') on conflict do nothing`)
  screenSql(`insert into public.role_types (code, name) values ('CRR', 'Carrier') on conflict do nothing`)
  const main = page.getByRole('main')
  const save = main.getByRole('button', { name: 'SAVE', exact: true })
  await signIn(page, 'desk_head')
  await page.goto(addr('/director'))
  const open = async (tab: string) => {
    await main.getByRole('button', { name: tab, exact: true }).click()
    await main.getByRole('button', { name: '+ NEW' }).click()
  }
  const done = (name: string) => expect(main.getByText(new RegExp(`^✓ ${name}`))).toBeVisible()

  await open('GOODS & SERVICES')
  await main.getByLabel('GOODS/SERVICE CODE').fill('SHARED-1')
  await expect(save).toBeDisabled()
  await main.getByLabel('DESCRIPTION').fill('Shared good')
  await main.getByRole('combobox', { name: 'TYPE', exact: true }).selectOption('RAW')
  await main.getByLabel('Delta Mills').uncheck()
  await main.getByLabel('Nile Foods').uncheck()
  await expect(main.getByText('Tick at least one organization.')).toBeVisible()
  await expect(save).toBeDisabled()
  for (const o of ['Nile Foods', 'Delta Mills']) await main.getByLabel(o).check()
  await page.route('**/rpc/fn_director_item_add', r => r.fulfill({ status: 500, json: { message: 'Not now' } }), {
    times: 1,
  })
  await save.click()
  await expect(main.getByText('Not now')).toBeVisible()
  await save.click()
  await done('Nile Foods')
  await done('Delta Mills')
  // who has it is not ticked any more, so a second press cannot send it again
  await expect(save).toBeDisabled()
  // the same code once more on purpose: each organization says why not
  for (const o of ['Nile Foods', 'Delta Mills']) await main.getByLabel(o).check()
  await save.click()
  await expect(main.getByText(/^✕ Nile Foods: /)).toBeVisible()
  expect(screenSql(`select count(*) from goods_services.goods_services where item_code = 'SHARED-1'`)).toBe('2')

  await open('EXTERNAL ORGANIZATIONS')
  await main.getByLabel('NAME', { exact: true }).fill('Shared Carrier')
  await expect(save).toBeDisabled() // a tax ID, or the answer that it has none
  await main.getByLabel('This organization has no tax ID').check()
  await main.getByRole('checkbox', { name: 'CARRIER', exact: true }).check()
  await main.getByRole('checkbox', { name: 'VENDOR', exact: true }).uncheck()
  await expect(save).toBeDisabled() // a carrier works in the zones too, so it says where it is
  await main.getByLabel('MAINLAND OR ZONE').selectOption('FREE_ZONE')
  await main.getByLabel('NAME OF THE ZONE').fill('Suez Free Zone')
  await save.click()
  await done('Nile Foods')
  expect(
    screenSql(`select string_agg(distinct c.zone_name || o.org_uid, ',') = 'Suez Free Zone' || min(o.org_uid)
      from core.organizations o join core.organization_partners c on c.partner_uid = o.org_uid where o.legal_name_en = 'Shared Carrier'`),
  ).toBe('t')

  await open('LOCATIONS & SITES')
  await main.getByLabel('LOCATION CODE').fill('SHLOC')
  await main.getByLabel('NAME', { exact: true }).fill('Shared yard')
  await main.getByLabel('CITY').fill('Tanta')
  await save.click()
  // these organizations have no list of locations here: each one says so, and the form stays
  await expect(main.getByText(/^✕ Delta Mills: /)).toBeVisible()
  await expect(main.getByText(/^✕ Nile Foods: /)).toBeVisible()
  await expect(main.getByLabel('CITY')).toHaveValue('Tanta')
})

test('a new process: a copy, and a ready-made one that opens its map', async ({ page }) => {
  addPerson('process_maker', 'portal_admin', 'platform')
  const drawer = page.getByRole('dialog')
  const create = drawer.getByRole('button', { name: 'CREATE AND OPEN' })
  await signIn(page, 'process_maker')
  await page.goto(addr('/templates'))
  const open = async () => {
    await page.getByRole('button', { name: '+ NEW TEMPLATE' }).click()
    await drawer.getByLabel('ORGANIZATION*').selectOption({ label: 'Nile Foods' })
  }
  await open()
  await drawer.getByRole('button', { name: /^Copy a template/ }).click()
  await expect(create).toBeDisabled()
  await drawer.getByLabel('TEMPLATE TO COPY*').selectOption({ label: 'FIN · Import by sea' })
  await expect(drawer.getByLabel('NAME*')).toHaveValue('Import by sea (copy)')
  await drawer.getByLabel('NAME*').fill('Copied process')
  await page.route('**/rpc/fn_template_create', r => r.fulfill({ status: 500, json: { message: 'Not now' } }), {
    times: 1,
  })
  await create.click()
  await expect(page.getByText('✗ Not now')).toBeVisible()
  await expect(drawer.getByLabel('NAME*')).toHaveValue('Copied process')
  await create.click()
  await page.waitForURL('**' + addr('/templates/*-*'))
  const steps = (name: string) =>
    Number(
      screenSql(`select count(*) from public.steps s join public.phases p on p.id = s.phase_id
        join public.templates t on t.id = p.template_id where t.name = '${name}'`),
    )
  expect(steps('Copied process')).toBeGreaterThan(0)

  await page.goto(addr('/templates'))
  await open()
  await drawer.getByRole('button', { name: /^Ready-made workflow/ }).click()
  await drawer.getByLabel('READY-MADE WORKFLOW*').selectOption({ index: 1 })
  const name = await drawer.getByLabel('NAME*').inputValue()
  expect(name).not.toBe('')
  await drawer.getByLabel('MODULE*').selectOption({ index: 1 })
  await drawer.getByLabel('NAME*').fill('Ready-made process')
  await create.click()
  await page.waitForURL('**' + addr('/templates/*-*'))
  expect(steps('Ready-made process')).toBeGreaterThan(0)

  // the template is there, its workflow is not: the list stays, with the reason
  await page.goto(addr('/templates'))
  await open()
  await drawer.getByRole('button', { name: /^Ready-made workflow/ }).click()
  await drawer.getByLabel('MODULE*').selectOption({ index: 1 })
  await drawer.getByLabel('NAME*').fill('Process without its map')
  await page.route('**/rpc/fn_flow_build*', r => r.fulfill({ status: 500, json: { message: 'No map now' } }))
  await create.click()
  await expect(page.getByText('✗ No map now')).toBeVisible()
  await expect(page.getByText('Process without its map')).toBeVisible()
  expect(new URL(page.url()).pathname).toBe(addr('/templates'))
})

test('a vendor creates a shipping request in its portal, for orders issued to it only', async ({ page, browser }) => {
  const order = (order_no: string, vendor: string) =>
    screenSql(`do $$ begin perform t.as_person('manager');
      perform public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', '${order_no}',
        'order_date', '2026-12-10', 'stakeholder_id', t.id('${vendor}'), 'currency', 'USD', 'incoterm', 'FOB',
        'approved_on', '2026-12-11', 'approval_ref', 'ERP-9', 'lines', jsonb_build_array(jsonb_build_object(
        'line_no', 1, 'item_code', 'RICE', 'description_en', 'Rice', 'uom', 'KG', 'qty', 20, 'unit_price', 77)))));
      perform t.keep('${order_no}', (select id from public.purchase_orders where order_no = '${order_no}'));
      perform t.trust('${order_no}'); end $$`)
  screenSql(`do $$ begin perform t.class('RICE', 'RAW'); perform t.as_person('manager');
    perform t.keep('RICEMILL', (public.fn_request_stakeholder('Rice Mill', '300000309', 'EG', 'VENDOR') ->> 'id')::uuid);
    perform public.fn_decide_stakeholder(t.id('RICEMILL'), true); end $$`)
  inFreeZone('RICEMILL')
  order('PO-RICE', 'RICEMILL')
  order('PO-OTHERS', 'DELTA')
  addPerson('rice_admin', 'stakeholder_admin', 'manager')
  screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = t.id('RICEMILL') where username = 'rice_admin'`)

  await signIn(page, 'rice_admin')
  await page.goto(addr('/portal'))
  const main = page.getByRole('main')
  await expect(main.getByText('Goods of approved orders issued to your organization are ready to ship')).toBeVisible()
  await main.getByRole('link', { name: 'NEW SHIPPING REQUEST' }).click()
  await expect(main.getByRole('button', { name: 'FIN', exact: true })).toBeVisible()
  await expect(main.getByRole('button', { name: 'LIN', exact: true })).toHaveCount(0)
  const create = main.locator('button[type="submit"]')
  await create.click()
  await expect(main.getByText('Choose the organization that issued the orders first')).toBeVisible()
  await main.getByLabel('PURCHASE ORDERS OF *').selectOption({ label: 'Nile Foods' })
  await expect(main.getByText('PO-RICE / 1 · RICE · Rice')).toBeVisible()
  await expect(main.getByText('PO-OTHERS')).toHaveCount(0)
  await expect(main.getByText('77')).toHaveCount(0)
  await main.getByRole('button', { name: 'ADD WHOLE ORDER' }).click()
  await expect(main.getByLabel('INCOTERM')).toBeDisabled()
  await expect(main.getByLabel('INCOTERM')).toHaveValue('FOB')
  await main.getByLabel('QUANTITY').fill('21')
  await create.click()
  await expect(main.getByText('Only 20 of this line are left to ship')).toBeVisible()
  await main.getByLabel('QUANTITY').fill('8')
  await create.click()

  // what it asked for, on the shared page; the rest is still free
  const asked = main.getByRole('region', { name: 'GOODS YOU ASKED TO SHIP' })
  await expect(asked).toContainText('8 KG')
  await page.goto(addr('/portal'))
  await expect(main.getByRole('link', { name: /-SRQ-\d{4}$/ })).toBeVisible()

  // the team that would have created it finds it, marked
  const there = await (await browser.newContext()).newPage()
  await signIn(there, 'manager')
  await there.goto(
    addr('/shipments/' + screenSql(`select shipment_id from ops.shipment_order where po_id = t.id('PO-RICE')`).trim()),
  )
  await expect(there.getByRole('main').getByText('CREATED BY THE VENDOR')).toBeVisible()
  await there.goto(addr('/shipments'))
  await expect(there.getByText('CREATED BY THE COUNTERPARTY').first()).toBeVisible()

  // only the managers open the whole request: a colleague of the team is taken to its line, with the order above the card
  addPerson('rice_planner', 'stakeholder_user', 'manager')
  const colleague = await (await browser.newContext()).newPage()
  await signIn(colleague, 'rice_planner')
  const id = screenSql(`select shipment_id from ops.shipment_order where po_id = t.id('PO-RICE')`).trim()
  await colleague.goto(addr('/shipments/' + id))
  await expect(colleague).toHaveURL(/\/shipments\?find=.*SRQ/)
  const opened = colleague.getByRole('main')
  await expect(opened.getByText('Rice Mill · Egypt')).toBeVisible()
  const rice = opened.getByRole('region', { name: 'PO-RICE' })
  await expect(rice).not.toContainText('8 KG') // an order starts closed
  await rice.getByRole('button', { name: /PO-RICE/ }).click()
  await expect(rice).toContainText('RICE · Rice')
  await expect(rice).toContainText('20 KG')
  await expect(rice).toContainText('8 KG')
  await expect(rice).not.toContainText('77')
  await expect(opened.getByRole('link', { name: 'OPEN THE WHOLE REQUEST' })).toHaveCount(0)
  await rice.getByRole('button', { name: /PO-RICE/ }).click()
  await expect(rice).not.toContainText('8 KG')
  await there.goto(addr('/shipments/' + id))
  await expect(there).toHaveURL(new RegExp(id))
})

test('a new shipment and its plan: the ports are searched, and what is refused is told', async ({ page, browser }) => {
  await page.route('**/rpc/fn_cache_ports', r => r.fulfill({ status: 500, json: {} }))
  let refuse = true
  const place = { country: 'EG', country_name: 'Egypt', seaport: true }
  const known = [
    { ...place, code: 'EGSOK', name: 'Sokhna' },
    { ...place, code: 'EGALY', name: 'Alexandria' },
  ]
  await page.route('**/rpc/fn_unlocode_search', r => {
    if (refuse) return r.fulfill({ status: 500, json: { message: 'No places now' } })
    return r.fulfill({ json: r.request().postDataJSON().p_q.startsWith('zz') ? [] : known })
  })
  const order = (kind: string, order_no: string, approval: string) =>
    screenSql(`select t.as_person('manager');
      select public.fn_save_orders('${kind}', jsonb_build_array(jsonb_build_object('order_no', '${order_no}',
        'order_date', '2026-12-10', 'stakeholder_id', t.id('DELTA'), 'currency', 'USD', 'approved_on', '${approval}',
        'approval_ref', case when '${approval}' <> '' then 'ERP-9' end, 'lines', jsonb_build_array(jsonb_build_object(
        'line_no', 1, 'item_code', 'UP-${kind}', 'description_en', 'Tea', 'uom', 'KG', 'qty', 20, 'unit_price', 1)))))`)
  const checked = (table: string, order_no: string) =>
    screenSql(`do $$ begin perform t.keep('${order_no}', (select id from public.${table} where order_no = '${order_no}'));
      perform t.trust('${order_no}'); end $$`)
  screenSql(`select t.class('UP-SO', 'FINISHED'), t.class('UP-PO', 'RAW')`)
  inFreeZone('DELTA')
  order('SO', 'SO-UP', '2026-12-11')
  order('PO', 'PO-UP-1', '2026-12-11')
  order('PO', 'PO-AT-ONCE', '2026-12-11')
  checked('sales_orders', 'SO-UP')
  checked('purchase_orders', 'PO-UP-1')
  screenSql(`insert into core.org_locations (org_uid, name_ar, name_en, country_code)
    select o.org_uid, v.name, v.name, 'EG' from (values ('DELTA', 'Tea garden'), ('NILE', 'Tea store')) v (k, name)
    join core.organizations o on o.organization_id = t.id(v.k)`)
  // by the Incoterm cost rules the buyer pays the truck from the port, and the seller packs
  screenSql(`insert into md.flw (tenant_id, row_key, flw_code) select t.id('NILE'), 'FIN', 'FIN'
      where not exists (select 1 from md.flw where flw_code = 'FIN');
    insert into md.svc (tenant_id, row_key, svc_code, svc_name) values (t.id('NILE'), 'TEA1', 'TEAT', 'Tea truck'),
      (t.id('NILE'), 'TEA2', 'TEAP', 'Tea packing');
    update md.cur set rate_to_egp = 50 where cur_code = 'USD';
    insert into md.icr (tenant_id, row_key, icr_code, flw_code, svc_code, mot_code, node, fob, rule_source)
      select t.id('NILE'), c, c, 'FIN', c, 'OFCL', n, o, 'Incoterms 2020'
      from (values ('TEAT', 'PDL', true), ('TEAP', 'POR', false)) v (c, n, o);
    insert into core.org_role_type (code, label_en, role_group) values ('LSP', 'Logistics service provider', 'SERVICE')
      on conflict do nothing;
    update core.org_role_type set partner_role = true where code = 'LSP';
    select t.keep('TEALINES', core.org_create('Tea Lines', '300000301', 'EG'));
    insert into public.partner_relationships (tenant_id, partner_org_id, approval_status, is_active)
      values (t.id('NILE'), t.id('TEALINES'), 'approved', true);
    insert into public.relationship_roles (relationship_id, tenant_id, role_type, is_active)
      select id, tenant_id, 'LSP', true from public.partner_relationships where partner_org_id = t.id('TEALINES')`)
  await signIn(page, 'manager')
  await page.goto(addr('/shipments/new'))
  const main = page.getByRole('main')
  // the card is as wide as the page, the customer and the Incoterm beside each other, and no badges of modules above it
  const boxOf = async (label: string) => (await main.getByLabel(label).boundingBox())!
  const [customer, incoterm] = [await boxOf('CUSTOMER *'), await boxOf('INCOTERM')]
  expect(Math.abs(customer.y - incoterm.y)).toBeLessThan(3)
  expect(incoterm.x).toBeGreaterThan(customer.x + customer.width)
  const whole = (await main.boundingBox())!
  expect(whole.x + whole.width - incoterm.x - incoterm.width).toBeLessThan(90)
  await expect(main.getByText('CUSTOMS MODULES')).toHaveCount(0)

  // it starts from the goods of an approved order: without them nothing is created (docs/adr/0019 and 0020)
  const create = main.locator('button[type="submit"]')
  const add = (no: string) =>
    main
      .locator('div', { has: page.getByRole('button', { name: 'ADD' }), hasText: no })
      .last()
      .getByRole('button')
  await create.click()
  await expect(main.getByText('Choose the customer first')).toBeVisible()
  const party = screenSql(`select t.id('DELTA')`)
  await main.getByLabel('CUSTOMER *').selectOption(party)
  await create.click()
  await expect(main.getByText('Choose the goods of an approved order first')).toBeVisible()
  await add('SO-UP / 1').click()

  // the module chosen first has no process here
  await create.click()
  await expect(main.getByText('There is no process for this module yet.')).toBeVisible()
  await main.getByRole('button', { name: 'FIN', exact: true }).click()
  // the other way has vendors instead of customers
  await main.getByLabel('VENDOR *').selectOption(party)
  await main.getByLabel('Search an order, goods or an organization').fill('PO-')
  await add('PO-UP-1 / 1').click()
  // an order counts as soon as it is saved: nobody has to look at the other one first
  await expect(add('PO-AT-ONCE / 1')).toBeVisible()
  await main.getByLabel('QUANTITY').fill('21')
  await main.getByPlaceholder('Brief description of the request').fill('Tea')
  await create.click()
  await expect(main.getByText(/Only 20 of this line/)).toBeVisible()
  await main.getByLabel('INCOTERM').selectOption('FOB')
  await main.getByLabel('QUANTITY').fill('12')

  // the invoice and the packing list are read, compared and not kept (docs/adr/0063)
  await page.route('**/api/shipments/read-paper', r => {
    const invoice = r.request().postDataJSON().paper === 'INVOICE'
    const total = { packages: 4, net_weight: 11, gross_weight: 12.5, volume: 0.8 }
    const rows = [{ line: 1, name: 'Tea', qty: 12, uom: 'KGS', same_unit: true }]
    return r.fulfill({ json: { ok: true, found: invoice ? { rows } : { rows: [], total } } })
  })
  const upload = (name: string) =>
    main.locator(`input[aria-label="${name}"]`).setInputFiles({
      ...{ name: 'paper.txt', mimeType: 'text/plain', buffer: Buffer.from('Tea 12') },
    })
  await upload('UPLOAD THE INVOICE')
  await expect(main.getByText('The invoice and the entered quantities are the same.')).toBeVisible()
  await main.getByLabel('QUANTITY').fill('10')
  await expect(main.getByText('The invoice has more')).toBeVisible()
  await main.getByRole('button', { name: 'TAKE THE QUANTITIES OF THE INVOICE' }).click()
  await expect(main.getByLabel('QUANTITY')).toHaveValue('12')
  await upload('UPLOAD THE PACKING LIST')
  await expect(main.getByLabel('GROSS WEIGHT (KGM)')).toHaveValue('12.5')
  await main.getByLabel('VOLUME (CBM)').fill('0.9')
  await create.click()
  await page.waitForURL(/shipments\/[0-9a-f-]{36}/)
  const reference = () => screenSql(`select reference from public.shipments where description = 'Tea'`)
  expect(reference()).toMatch(/^[A-Z0-9]{3}-SRQ-\d{4}$/)
  expect(
    screenSql(`select concat_ws(' ', gross_kg::float, net_kg::float, volume_m3::float, packages) from ops.shipment_cargo c
      join public.shipments s on s.id = c.shipment_id where s.description = 'Tea'`),
  ).toBe('12.5 11 0.9 4')

  // THE MOVEMENT, the first part of THE PLAN (docs/adr/0037): the Logistics team chooses the route
  await toTab(page, 'DETAILS')
  await main.getByText('THE MOVEMENT', { exact: true }).click()
  await main.getByRole('button', { name: 'PLAN THE ROUTE' }).click()
  await main.getByLabel('MODE OF TRANSPORT (MOT)').selectOption('OFCL')
  const list = main.getByRole('listbox')
  const ports = main.getByPlaceholder('Search port, city or UN/LOCODE')
  await ports.first().fill('port')
  await expect(list.getByText('No places now')).toBeVisible()
  await expect(list.getByText('No matching port in UN/LOCODE')).toHaveCount(0)
  refuse = false
  await ports.first().fill('zzz')
  await expect(list.getByText('No matching port in UN/LOCODE')).toBeVisible()
  await ports.first().fill('port s')
  await list.getByRole('option', { name: /EGSOK/ }).click()
  await expect(main.getByText('EGSOK · Sokhna (Egypt)')).toBeVisible()
  await main.getByTitle('Change port').click()
  await main.getByText('PORT OF TRANSIT (POT)', { exact: true }).click()
  await expect(main.getByText('EGSOK · Sokhna (Egypt)')).toBeVisible()
  await main.getByLabel('ORIGIN FACILITY (OFC)').selectOption({ label: 'Tea garden · EG' })
  await main.getByLabel('DESTINATION FACILITY (DFC)').selectOption({ label: 'Tea store · EG' })
  const save = main.getByRole('button', { name: 'SAVE', exact: true })
  await save.click()
  await expect(main.getByText('Choose the port of discharge')).toBeVisible()
  // the port of transit stands between the two and may stay empty
  await expect(ports).toHaveCount(2)
  await ports.last().fill('alex')
  await list.getByRole('option', { name: /EGALY/ }).click()
  await main.getByPlaceholder('Search by name, code, country or customs office').fill('EGCAI')
  await list.getByRole('option', { name: /EGCAI/ }).click()
  await main.getByText('Save as the usual route of this vendor').click()
  await save.click()
  await expect(main.getByRole('button', { name: 'CHANGE THE ROUTE' })).toBeVisible()
  expect(reference()).toMatch(/^[A-Z0-9]{3}-SRQ-\d{4}$/)

  // THE SERVICE (docs/adr/0038): what the organization arranges by the Incoterm is ticked at first
  // FOB is made for loose cargo on a ship: the page names the rule for a container. The saved route draws the card anew, closed.
  await toTab(page, 'BOOKING')
  const rule = main.getByText(/For containers, air and road use FCC/)
  await expect(async () => {
    if (!(await rule.isVisible())) await main.getByText('THE SERVICE', { exact: true }).click()
    await expect(rule).toBeVisible({ timeout: 2000 })
  }).toPass()
  await main.getByRole('button', { name: 'CHOOSE THE SERVICES' }).click()
  await expect(main.getByRole('checkbox', { name: /Tea truck/ })).toBeChecked()
  await expect(main.getByRole('checkbox', { name: /Tea packing.*The vendor arranges this/ })).not.toBeChecked()
  await main.getByRole('checkbox', { name: /Tea packing/ }).check()
  await save.click()
  await expect(main.getByRole('button', { name: 'CHANGE THE SERVICES' })).toBeVisible()
  await expect(main.getByRole('group', { name: 'DESTINATION FACILITY (DFC)' })).toContainText('Tea truck')
  await expect(main.getByRole('group', { name: 'ORIGIN FACILITY (OFC)' })).toContainText('Tea packing')
  await page.reload()
  await main.getByText('THE SERVICE', { exact: true }).click()
  await main.getByRole('button', { name: 'CHANGE THE SERVICES' }).click()
  await main.getByRole('checkbox', { name: /Tea packing/ }).uncheck()
  await save.click()
  await expect(main.getByText('Tea packing')).toHaveCount(0)
  expect(screenSql(`select item_code from ops.shipment_service where item_code like 'SRV-TEA%'`)).toBe('SRV-TEAT')

  // THE TENDER (docs/adr/0039): no contract covers the truck, so it needs a spot quote, asked in a tender with a number
  // the page brings the services of the shipment again after they were saved, and draws the card anew
  await page.reload()
  await main.getByText('THE TENDER', { exact: true }).click()
  await main.getByRole('button', { name: 'CHOOSE THE RATES' }).click()
  await expect(main.getByRole('combobox')).toHaveValue('SPOT')
  await expect(main.getByRole('group', { name: 'DESTINATION FACILITY (DFC)' })).toContainText('Tea truck')
  await save.click()
  await expect(main.getByText('Tender the services that need a spot quote.')).toBeVisible()
  await main.getByRole('button', { name: 'CREATE A TENDER' }).click()
  await expect(main.getByRole('checkbox', { name: 'Tea truck' })).toBeChecked()
  await main.getByRole('checkbox', { name: /Tea Lines/ }).check()
  await save.click()
  const made = main.getByRole('group', { name: /^[A-Z0-9]{3}-TND-\d{4}$/ })
  await expect(made).toContainText('Tea Lines')
  await expect(main.getByText('All spot quotes are in a tender.')).toBeVisible()
  await made.getByRole('button', { name: 'CANCEL THE TENDER' }).click()
  await made.getByRole('button', { name: 'YES' }).click()
  await expect(made).toContainText('CANCELLED')

  // THE TENDER goes out (docs/adr/0040): an approved carrier, two container types and 8 hours; the provider answers in its portal
  screenSql(`insert into md.svc (tenant_id, row_key, svc_code, svc_name) values (t.id('NILE'), 'TEA3', 'iFRT', 'Freight')
      on conflict do nothing;
    update goods_services.goods_services_service set svc_row_key = 'TEA3', svc_tenant_id = t.id('NILE')
      where item_code = 'SRV-TEAT';
    insert into ops.provider_mode (tenant_id, provider_organization_id, mot_code, carrier)
      values (t.id('NILE'), t.id('TEALINES'), 'OFCL', true);
    insert into md.ctr (tenant_id, row_key, ctr_code, base_code, ctr_family, feet, ctr_size, ctr_name, util_kg, volume_m3)
      values (t.id('NILE'), 'CNDYGP-20ST', 'CNDYGP-20ST', 'CNDYGP', 'Dry freight', 20, '20 ft standard', 'Dry container', 28200, 33.2),
        (t.id('NILE'), 'CNDYGP-40HC', 'CNDYGP-40HC', 'CNDYGP', 'Dry freight', 40, '40 ft high cube', 'Dry container', 28600, 76.4)`)
  await page.reload()
  await main.getByText('THE TENDER', { exact: true }).click()
  await main.getByRole('button', { name: 'CREATE A TENDER' }).click()
  await main.getByRole('checkbox', { name: /Tea Lines/ }).check()
  await save.click()
  const asked = main.getByRole('group', { name: /-TND-0002$/ })
  await asked.getByRole('button', { name: 'SEND THE REQUEST FOR A SPOT QUOTE' }).click()
  await asked.getByRole('checkbox', { name: 'Tea Lines' }).check()
  // the containers of Master Data by VARIANT CODE (docs/adr/0126)
  const container = async (size: string) => {
    await main.getByRole('button', { name: 'CHOOSE A CONTAINER' }).click()
    await main.getByLabel('SEARCH').fill('dry')
    await main.getByRole('option', { name: /CNDYGP/ }).click()
    await main.getByLabel('SIZE', { exact: true }).selectOption(size)
    await main.getByRole('button', { name: 'CHOOSE THIS CONTAINER' }).click()
  }
  for (const size of ['20ST', '40HC']) await container(size)
  await expect(asked.getByRole('checkbox', { name: /CNDYGP-40HC/ })).toBeChecked()
  await asked.getByRole('radio', { name: '8 hours', exact: true }).check()
  await asked.getByRole('button', { name: 'SEND TO THE SERVICE PROVIDERS' }).click()
  await expect(asked).toContainText('No quote yet')
  await expect(asked).toContainText('CNDYGP-20ST, CNDYGP-40HC')

  addPerson('tea_line', 'stakeholder_admin', 'manager')
  screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = t.id('TEALINES') where username = 'tea_line'`)
  const there = await (await browser.newContext()).newPage()
  await signIn(there, 'tea_line')
  await there.goto(addr('/portal'))
  await there
    .getByRole('region', { name: 'REQUESTS FOR A SPOT QUOTE' })
    .getByRole('link', { name: /-TND-0002$/ })
    .click()
  const submit = there.getByRole('button', { name: 'SUBMIT THE QUOTE' })
  await expect(submit).toBeDisabled()
  await expect(there.getByText('Tea garden, EG')).toBeVisible()
  await there.getByLabel('YOUR QUOTE REFERENCE').fill('TL-77')
  await there.getByLabel('CURRENCY').selectOption('USD')
  await there.getByLabel('QUOTE VALID UNTIL').fill('2099-01-31')
  await there.getByLabel('CARRIER *').selectOption({ label: 'Tea Lines' })
  await there.getByLabel('DEPARTURE DATE').fill('2099-01-10')
  await there.getByLabel('TRANSIT DAYS').fill('21')
  await there.getByLabel('FREE DAYS').fill('14')
  await there.getByLabel(/CNDYGP-20ST/).fill('900')
  await expect(there.getByText('Fields still empty: 1')).toBeVisible()
  await there.getByLabel(/CNDYGP-40HC/).fill('1500.5')
  await submit.click()
  await expect(there.getByText('Quote sent')).toBeVisible()
  await there.context().close()

  await page.reload()
  await main.getByText('THE TENDER', { exact: true }).click()
  await expect(asked).toContainText('TL-77')
  await expect(asked).toContainText('1500.5 USD')

  // THE COMPARISON (docs/adr/0042): the Logistics team sends an offer, another manager approves it, and the services have their provider
  screenSql(`update cst.compliance_setting set two_people = true where tenant_id = t.id('NILE')`)
  await asked.getByRole('link', { name: 'COMPARE THE QUOTES' }).click()
  await page.waitForURL(/\/comparison\//)
  const compared = main.getByRole('row').filter({ hasText: 'TL-77' })
  await expect(compared).toContainText('2,400.50 USD')
  await expect(compared).toContainText('120,025.00 EGP')
  await expect(compared).toContainText('BETTER RATE')
  await expect(compared).toContainText('BETTER TRANSIT TIME')
  await expect(compared.getByRole('radio')).toBeChecked()
  await main.getByRole('button', { name: 'SEND FOR APPROVAL' }).click()
  await expect(main.getByText('Waits for approval')).toBeVisible()
  await expect(main.getByText('You prepared this: another person has to approve it')).toBeVisible()
  await expect(main.getByRole('button', { name: 'APPROVE' })).toHaveCount(0)
  addPerson('tea_director', 'logistics_director', 'manager')
  const director = await (await browser.newContext()).newPage()
  await signIn(director, 'tea_director')
  await director.goto(addr('/approvals'))
  await expect(director.getByRole('main').getByRole('row').filter({ hasText: '-TND-0002' })).toContainText(
    'Comparison of quotes',
  )
  await director.goto(page.url())
  await director.getByRole('button', { name: 'APPROVE' }).click()
  await expect(director.getByText('Approved', { exact: true })).toBeVisible()
  await director.context().close()
  await page.goBack()
  await page.reload()
  await main.getByText('THE TENDER', { exact: true }).click()
  await expect(main.getByText(/this shipment is ready for STEP 3/)).toBeVisible()

  // STEP 3 (docs/adr/0051): the request is loaded on a shipment with its equipment, and the number is given
  await toTab(page, 'DETAILS')
  await main.getByText('THE SHIPMENT', { exact: true }).first().click()
  await main.getByRole('link', { name: 'LOAD ON A SHIPMENT' }).click()
  await page.waitForURL(/shipments\/load\?request=/)
  await expect(main.getByRole('checkbox', { name: /-SRQ-\d{4}$/ }).and(main.locator(':checked'))).toHaveCount(1)
  for (const size of ['20ST', '40HC']) await container(size)
  await main.getByLabel('QTY CNDYGP-20ST').fill('2')
  await main.getByLabel('QTY CNDYGP-40HC').fill('1')
  await expect(main.getByText('(2/CNDYGP-20ST, 1/CNDYGP-40HC)')).toBeVisible()
  await main.getByRole('button', { name: 'SUBMIT', exact: true }).click()
  await page.waitForURL(/shipments\/[0-9a-f-]{36}$/)
  await expect(page.getByText(/-FIN-OFCL-\d{4}$/).first()).toBeVisible()
  await expect(page.getByText('(2/CNDYGP-20ST, 1/CNDYGP-40HC)', { exact: true }).first()).toBeVisible()

  await toTab(page, 'ORDERS')
  await main.getByText('ORDERS OF THE SHIPMENT').click()
  await expect(main.getByText('Approved in the ERP: 2026-12-11 · ERP-9')).toBeVisible()

  // the goods and their quantity, and what an order that is cancelled in the ERP does to them
  const drawer = page.getByRole('dialog')
  await main.getByText('GOODS OF THE SHIPMENT').click()
  const line = main.getByRole('row').filter({ hasText: 'PO-UP-1 / 1' })
  await expect(line).toContainText('KG12')
  await line.getByRole('button', { name: 'QUANTITY' }).click()
  await drawer.getByLabel(/^QUANTITY/).fill('15')
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await expect(line).toContainText('KG15')
  screenSql(`update public.purchase_orders set status = 'cancelled' where order_no = 'PO-UP-1'`)
  await page.reload()
  await expect(main.getByText('· ON HOLD')).toBeVisible()
})

test('uploaded orders: a purchase order counts as approved at once, and its line starts a shipment', async ({
  page,
}) => {
  screenSql(`select t.class('AP-RAW', 'RAW');
    select t.as_person('purchaser');
    select public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', 'PO-CHECK', 'order_date', '2026-12-10',
      'stakeholder_id', t.id('DELTA'), 'currency', 'USD',
      'lines', '[{"line_no": 1, "item_code": "AP-RAW", "description_en": "Cotton", "uom": "KG", "qty": 500, "unit_price": 2}]'::jsonb)))`)
  await signIn(page, 'manager')
  await page.goto(addr('/approvals')) // nothing about the order waits for anybody
  const main = page.getByRole('main')
  await expect(main.getByText('WAITS FOR A SECOND PERSON', { exact: true })).toBeVisible()
  await expect(main.getByText('PO-CHECK')).toHaveCount(0)

  await page.goto(addr('/orders/purchase?tab=lines'))
  const row = main.getByRole('row').filter({ hasText: 'PO-CHECK / 1' })
  await main.getByLabel('Search an order, goods or an organization').fill('PO-CHECK')
  await row.getByRole('checkbox').check()
  await main.getByRole('button', { name: 'START A SHIPMENT' }).click()
  await page.waitForURL(/shipments\/new\?kind=PO/)
  await expect(main.getByLabel('QUANTITY')).toHaveValue('500')
})

test('uploaded orders: a machine stays blocked until its use is named and a second person approved a rule', async ({
  page,
}) => {
  screenSql(`select t.class('AP-PRESS', 'EQUIPMENT');
    select t.as_person('purchaser');
    select public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', 'PO-PRESS', 'order_date', '2026-12-10',
      'stakeholder_id', t.id('DELTA'), 'currency', 'USD', 'approved_on', '2026-12-11', 'approved_by', 'Mona', 'approval_ref', 'ERP-11',
      'lines', '[{"line_no": 1, "item_code": "AP-PRESS", "description_en": "Press", "uom": "KG", "qty": 1, "unit_price": 900}]'::jsonb)))`)
  await signIn(page, 'manager')
  await page.goto(addr('/orders/purchase?tab=classes'))
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  await main.getByRole('button', { name: 'MACHINERY, TOOLS AND SAMPLES', exact: true }).click()
  const line = main.getByRole('row').filter({ hasText: 'PO-PRESS / 1' })
  await expect(line).toContainText('need an approved rule for this use and day')
  await line.getByLabel('Intended use').selectOption({ label: 'Own production' })
  await expect(line.getByLabel('Intended use')).toHaveValue('OWN_USE')

  await main.getByRole('button', { name: '+ NEW RULE' }).click()
  await form.getByText('FZN · Free Zone', { exact: true }).click()
  await form.getByRole('button', { name: 'SAVE' }).click()
  await expect(page.getByText('Enter the decision that this rule stands on')).toBeVisible()
  await form.getByLabel(/DECISION THAT THIS RULE STANDS ON/).fill('Board, 10 December')
  await form.getByRole('button', { name: 'SAVE' }).click()
  await expect(form).toHaveCount(0)
  const rule = main.getByRole('row').filter({ hasText: 'Board, 10 December' })
  await expect(rule).toContainText('Waits for approval')
  await expect(rule.getByRole('button', { name: 'APPROVE' })).toHaveCount(0) // the one who wrote it

  addPerson('class_judge', 'stakeholder_user', 'manager')
  screenSql(`insert into ops.work_role_grant (tenant_id, user_id, role_code)
      select tenant_id, id, 'FINANCE_MANAGER' from public.users where username = 'class_judge';
    select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false)
      from public.users where username = 'class_judge';
    select public.fn_order_class_step(jsonb_build_object('id', id, 'action', 'APPROVE')) from ops.order_class where evidence = 'Board, 10 December';
    update ops.work_role_grant set ended_at = now(), ended_why = 'End of the test' where user_id = md5('class_judge')::uuid`)
  await page.reload()
  await main.getByRole('button', { name: 'MACHINERY, TOOLS AND SAMPLES', exact: true }).click()
  await expect(rule).toContainText('Approved')
  await expect(line).not.toContainText('need an approved rule')
})

test('the second step of the sign-in: no answer is told, a wrong code is asked again, the right one goes on', async ({
  page,
}) => {
  addPerson('code_taker', 'stakeholder_user', 'manager')
  // a bookmark opened while signed out: it opens after the code, not before
  await page.goto(addr('/profile'))
  await page.waitForURL(u => u.pathname === '/login')
  await page.route('**/auth/v1/user', r => r.fulfill({ status: 503, json: { msg: 'down' } }))
  await page.locator('input[autocomplete="username"]').fill('code_taker')
  await page.locator('input[type="password"]').fill('screen-test')
  await page.locator('button[type="submit"]').first().click()
  await page.waitForURL('**' + addr('/mfa'))
  const again = page.getByRole('button', { name: 'TRY AGAIN' })
  const verify = page.getByRole('button', { name: 'VERIFY' })
  const code = page.getByLabel('CODE')
  await expect(again).toBeVisible({ timeout: 40_000 }) // the sign-in library tries for a while itself
  await expect(verify).toBeDisabled()
  await page.unroute('**/auth/v1/user')
  await again.click()
  await expect(verify).toBeEnabled()
  await expect(again).toHaveCount(0)
  await code.fill('1a1b')
  await expect(code).toHaveValue('11')
  await code.fill('111 111')
  await expect(code).toHaveValue('111 111')
  await verify.click()
  await expect(page.getByText('That code did not work. Try again with the newest code.')).toBeVisible()
  await expect(code).toHaveValue('')
  await code.fill('123456')
  await page.route('**/auth/v1/factors/*/challenge', r => r.fulfill({ status: 503, json: { msg: 'down' } }))
  await verify.click()
  await expect(page.getByText('Something went wrong. Please try again')).toBeVisible()
  await expect(code).toHaveValue('123456')
  await page.unroute('**/auth/v1/factors/*/challenge')
  const quiet = requestsQuiet(page)
  await verify.click()
  await page.waitForURL(u => u.pathname !== addr('/mfa'))
  await quiet()
  // signed in for good: the page of the bookmark opens
  await expect(page).toHaveURL(/\/my-profile$/)
})

test('a temporary password is changed before anything else, and each refusal is told', async ({ page }) => {
  addPerson('newly_made', 'stakeholder_user', 'manager')
  screenSql(`update public.users set must_change_password = true where username = 'newly_made'`)
  await signIn(page, 'newly_made')
  await page.goto(addr('/inbox'))
  await page.waitForURL('**' + addr('/account/password'))
  const save = page.getByRole('button', { name: 'SAVE AND CONTINUE' })
  const type = async (first: string, second: string) => {
    await page.getByLabel('NEW PASSWORD', { exact: true }).fill(first)
    await page.getByLabel('CONFIRM PASSWORD', { exact: true }).fill(second)
    await save.click()
  }
  const leaked = createHash('sha1').update('tea-time-2026').digest('hex').toUpperCase()
  await page.route('https://api.pwnedpasswords.com/**', r =>
    r.fulfill({ body: r.request().url().endsWith(leaked.slice(0, 5)) ? leaked.slice(5) + ':9' : '' }),
  )
  await type('short', 'short')
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible()
  await type('long-enough-1', 'long-enough-2')
  await expect(page.getByText('The two passwords do not match.')).toBeVisible()
  await type('tea-time-2026', 'tea-time-2026')
  await expect(page.getByText('This password was found in a data leak. Choose another one')).toBeVisible()

  let refuse = true
  await page.route('**/auth/v1/user', async r => {
    if (r.request().method() !== 'PUT') return r.fallback()
    if (refuse) return r.fulfill({ status: 422, json: { code: 422, msg: 'Too weak today' } })
    const token = r.request().headers().authorization
    const known = await page.request.get('http://localhost:54321/auth/v1/user', { headers: { authorization: token } })
    return r.fulfill({ json: await known.json() })
  })
  await type('camel-lamp-42', 'camel-lamp-42')
  // said in words that every language has, not in those of the sign-in service
  await expect(page.getByText('Use at least 8 characters, with letters and numbers')).toBeVisible()
  refuse = false
  await page.route('**/rpc/fn_password_changed', r => r.fulfill({ status: 500, json: { message: 'Not noted' } }), {
    times: 1,
  })
  await save.click()
  await expect(page.getByText('Not noted')).toBeVisible()
  await save.click()
  await page.waitForURL(u => u.pathname !== addr('/account/password'))
  await page.goto(addr('/inbox'))
  await expect(page).toHaveURL(/inbox/)
})

test('acting as an internal user: found, refused, started, changed and stopped', async ({ page }) => {
  addPerson('acting_head', 'logistics_director', 'manager')
  screenSql(`insert into public.director_organizations (user_id, tenant_id, lm_approves_since)
    select id, tenant_id, now() from public.users where username = 'acting_head' on conflict do nothing`)
  addPerson('amal_desk', 'stakeholder_user', 'manager')
  addPerson('basma_desk', 'stakeholder_user', 'manager')
  const drawer = page.getByRole('dialog')
  const choose = (who: string) =>
    drawer
      .locator('div')
      .filter({ hasText: who })
      .filter({ has: page.getByRole('button', { name: 'ACT AS', exact: true }) })
      .last()
      .getByRole('button', { name: 'ACT AS', exact: true })
      .click()
  await signIn(page, 'acting_head')
  await page.goto(addr('/profile'))
  await openBlock(page, 'person')
  await page.getByRole('button', { name: /^ACT AS/ }).click()
  await drawer.getByRole('button', { name: 'INTERNAL USER' }).click()
  await expect(drawer.getByText('basma_desk').first()).toBeVisible()
  const search = drawer.getByPlaceholder(/Search/).last()
  await search.fill('nobody-of-this-name')
  await expect(drawer.getByText('No internal users found.')).toBeVisible()
  await search.fill('amal_desk')
  await expect(drawer.getByText('basma_desk')).toHaveCount(0)
  await page.route('**/rpc/fn_act_as_internal_start', r => r.fulfill({ status: 500, json: { message: 'Not now' } }), {
    times: 1,
  })
  await choose('amal_desk')
  await expect(drawer.getByText('Not now')).toBeVisible()
  await choose('amal_desk')
  await expect(drawer).toHaveCount(0)
  const banner = page.getByText('ACTING AS INTERNAL USER')
  await expect(banner).toBeVisible()
  await expect(page.getByText('amal_desk').first()).toBeVisible()

  await page.getByRole('button', { name: 'SWITCH USER' }).click()
  await expect(drawer.getByText('CURRENT', { exact: true })).toBeVisible()
  await choose('basma_desk')
  await expect(drawer).toHaveCount(0)
  await expect(page.getByText('basma_desk').first()).toBeVisible()
  const stop = page.getByRole('button', { name: 'STOP · BACK TO MY PAGE' })
  await page.route('**/rpc/fn_act_as_internal_stop', r => r.fulfill({ status: 500, json: { message: 'Not now' } }), {
    times: 1,
  })
  await stop.click()
  await expect(page.getByText('Not now')).toBeVisible()
  await stop.click()
  await expect(banner).toHaveCount(0)
  expect(
    screenSql(`select count(*) from public.act_as_log l join public.users u on u.id = l.user_id
      where u.username = 'acting_head' and l.action = 'internal user start'`),
  ).toBe('2')
})

test('a row of Master Data: every kind of column, and who the row is assigned to', async ({ page }) => {
  addPerson('row_keeper', 'super_admin', 'platform')
  screenSql(`insert into public.mdx_tables (code, title, grp, kind, cols, key_cols, source, access, tenant_id)
    select 'TSKINDS', 'List of kinds', 'Custom', 'Lookup', '[{"n":"CODE","t":"text","req":true},{"n":"OPEN","t":"yesno"},
      {"n":"SIZE","t":"list","list":["SMALL","BIG"]},{"n":"PHOTO","t":"image"},{"n":"SINCE","t":"date"},
      {"n":"WEIGHT","t":"number"},{"n":"PORT","t":"text","ref":"UNL"}]', '{CODE}', 'custom',
      '{"lm":"O","int":"A","ext":"A"}', tenant_id from public.users where username = 'manager'`)
  const drawer = page.getByRole('dialog')
  const main = page.getByRole('main')
  const kept = () =>
    screenSql(`select r.data::text from public.mdx_rows r join public.mdx_tables t on t.id = r.table_id
    where t.code = 'TSKINDS'`)
  await page.route('**/rpc/fn_cache_ports', r => r.fulfill({ status: 500, json: {} }))
  await page.route('**/rpc/fn_unlocode_search', r =>
    r.fulfill({ json: [{ code: 'EGPSD', name: 'Port Said', country: 'EG', country_name: 'Egypt', seaport: true }] }),
  )
  let refuse = true
  await page.route('**/rpc/fn_my_partner_companies_j', r =>
    refuse
      ? r.fulfill({ status: 500, json: { message: 'No links now' } })
      : r.fulfill({ json: [{ organization_id: '11111111-1111-4111-8111-111111111111', name: 'Linked One' }] }),
  )
  await signIn(page, 'row_keeper')
  await page.goto(addr('/admin/master-data?t=TSKINDS'))
  await main.getByRole('button', { name: '+ ROW' }).click()
  await drawer.getByLabel('CODE*', { exact: true }).fill('K1')
  await drawer.getByLabel('OPEN', { exact: true }).selectOption('Y')
  await drawer.getByLabel('SIZE', { exact: true }).selectOption('BIG')
  await drawer.getByLabel('PHOTO', { exact: true }).fill('/flags/96/eg.png')
  await expect(drawer.getByAltText('PHOTO')).toBeAttached()
  await drawer.getByLabel('SINCE', { exact: true }).fill('2026-12-01')
  await drawer.getByLabel('WEIGHT', { exact: true }).fill('12.5')
  await drawer.getByPlaceholder('Search port, city or UN/LOCODE').fill('port s')
  await drawer.getByRole('option', { name: /EGPSD/ }).click()
  const org = drawer.getByLabel('ORGANIZATION*')
  if (await org.count()) await org.selectOption({ label: 'Nile Foods' })
  await expect(drawer.getByText('No links now')).toBeVisible()
  refuse = false
  await drawer.getByRole('button', { name: 'TRY AGAIN' }).click()
  await drawer.getByRole('button', { name: 'Linked One' }).click()
  await drawer.getByRole('button', { name: 'Linked One' }).click()
  await drawer.getByRole('button', { name: 'SAVE' }).click()
  await expect(drawer).toHaveCount(0)
  expect(JSON.parse(kept())).toMatchObject({
    OPEN: 'Y',
    SIZE: 'BIG',
    SINCE: '2026-12-01',
    WEIGHT: 12.5,
    PORT: 'EGPSD',
  })
  await main.locator('tbody tr', { hasText: 'K1' }).click()
  await expect(drawer.getByText('EGPSD', { exact: false }).first()).toBeVisible()
  await expect(drawer.getByText(/^LAST CHANGED/)).toBeVisible()
})

test('back from Google: a person of the app goes in, a new one registers, the others are told why not', async ({
  page,
}) => {
  addPerson('google_known', 'stakeholder_user', 'manager')
  addPerson('google_off', 'stakeholder_user', 'manager')
  screenSql(`update public.users set is_active = false where username = 'google_off'`)
  screenSql(`insert into auth.users (id, email, aud, role, email_confirmed_at)
    values (md5('google_new')::uuid, 'google_new@example.com', 'authenticated', 'authenticated', now()) on conflict (id) do nothing`)
  const alert = page.locator('main, body').getByRole('alert').filter({ hasText: /\w/ })
  await page.route('**/auth/v1/authorize?*', r => r.fulfill({ contentType: 'text/html', body: '<h1>Google</h1>' }))
  /** Presses the button, so that this browser holds the secret of the exchange, and comes back as this person */
  const back = async (who: string, more = '') => {
    await page.goto('about:blank') // a page of the app that is still loading would start again without its cookies
    await page.context().clearCookies()
    await page.goto(addr('/login'))
    await page.getByRole('button', { name: 'Sign in with Google' }).click()
    await expect(page.getByRole('heading', { name: 'Google' })).toBeVisible()
    await page.goto(addr(`/auth/callback?code=${who}${more}`))
  }
  for (const [query, text] of [
    ['error=access_denied', 'Sign-in did not complete: access_denied'],
    ['error=x&error_description=Signups+not+allowed', /^New registrations are not open yet\./],
    ['', 'Sign-in did not complete. Please try again.'],
    ['code=google_known', /^Sign-in failed: /], // a link from somebody else: this browser did not ask for it
  ] as const) {
    await page.goto('/auth/callback?' + query)
    await expect(alert).toHaveText(text)
    expect(new URL(page.url()).pathname).toBe(addr('/login'))
  }
  await back('google_off')
  await expect(alert).toHaveText('This MyLogistics account is switched off. Ask your organization admin.')
  await back('google_new')
  await page.waitForURL('**' + addr('/onboarding'))
  await back('google_known')
  await page.waitForURL(u => !/login|callback|start/.test(u.pathname))
  await page.goto(addr('/profile'))
  await expect(page.getByText('google_known').first()).toBeVisible()
  // linking Google to a login that is open already
  await back('google_known', '&link=1&provider=google')
  await page.waitForURL('**' + addr('/inbox') + '**')
})

test('Google and Microsoft for mailboxes: not known is not "not set up", and a refused save keeps what is typed', async ({
  page,
}) => {
  addPerson('mail_admin', 'super_admin', 'platform')
  const main = page.getByRole('main')
  let refuse = true
  let ready = false
  const state = (r: Route) =>
    refuse
      ? r.fulfill({ status: 500, json: { message: 'No state now' } })
      : r.fulfill({ json: { ready, client_id: ready ? 'app-1' : null } })
  await page.route('**/rpc/fn_google_oauth_status', state)
  await page.route('**/rpc/fn_microsoft_oauth_status', r => r.fulfill({ json: { ready: false, client_id: null } }))
  const saved: object[] = []
  await page.route('**/rpc/fn_set_google_oauth', r => {
    saved.push(r.request().postDataJSON())
    if (saved.length === 1) return r.fulfill({ status: 500, json: { message: 'Not now' } })
    ready = true
    return r.fulfill({ json: null })
  })
  await signIn(page, 'mail_admin')
  await page.goto(addr('/settings?open=e-mail'))
  await expect(page.getByText('No state now').first()).toBeVisible()
  await expect(main.getByText(/NOT SET UP/)).toHaveCount(0)
  refuse = false
  await page.goto(addr('/settings?open=e-mail'))
  const title = (name: string, on: string) => main.getByText(`${name} SIGN-IN · PORTAL SUPER ADMIN · ${on}`)
  await title('GOOGLE', 'NOT SET UP').click()
  await main.getByRole('button', { name: 'SET UP' }).first().click()
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await main.getByRole('button', { name: 'COPY' }).click()
  await expect(main.getByRole('button', { name: 'COPIED' })).toBeVisible()
  const save = main.getByRole('button', { name: 'SAVE', exact: true })
  await main.getByLabel('CLIENT ID*').fill(' app-1 ')
  await expect(save).toBeDisabled()
  await main.getByLabel('CLIENT SECRET*').fill('hush')
  await save.click()
  await expect(page.getByText('Not now').first()).toBeVisible()
  await expect(main.getByLabel('CLIENT SECRET*')).toHaveValue('hush')
  await save.click()
  await expect(page.getByText('Google sign-in saved').first()).toBeVisible()
  await expect(title('GOOGLE', 'ON')).toBeVisible()
  expect(saved[1]).toEqual({ p_client_id: 'app-1', p_client_secret: 'hush' })
  await main.getByRole('button', { name: 'CHANGE', exact: true }).click()
  await expect(main.getByLabel(/LEAVE EMPTY TO KEEP/)).toHaveValue('')
  await main.getByRole('button', { name: 'HIDE' }).click()
  await title('MICROSOFT', 'NOT SET UP').click()
  await main.getByRole('button', { name: 'SET UP' }).click()
  await expect(main.getByLabel('APPLICATION (CLIENT) ID*')).toBeVisible()
})

test('the pictures of a document: only pictures, made small, shown in the preview, taken away', async ({ page }) => {
  const main = page.getByRole('main')
  await signIn(page, 'other_manager')
  await page.goto(addr('/document-settings'))
  await expect(main.getByLabel('Organization name')).toBeVisible()
  const logo = main.getByRole('group', { name: 'Logo', exact: true })
  const file = logo.locator('input[type="file"]')
  await file.setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('no') })
  await expect(page.getByText('Use a PNG, JPG, WEBP, GIF or SVG picture').first()).toBeVisible()
  await file.setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: Buffer.from('no picture') })
  await expect(page.getByText('This file cannot be read').first()).toBeVisible()
  await file.setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: Buffer.alloc(8 * 1024 * 1024 + 1) })
  await expect(page.getByText('The picture is larger than 8 MB').first()).toBeVisible()
  await file.setInputFiles('public/icons/v1/dark/globe.webp')
  await expect(logo.getByRole('button', { name: 'CHANGE' })).toBeVisible()
  const preview = page.frameLocator('iframe').first()
  await expect(preview.locator('.hdr img')).toHaveAttribute('src', /^data:image\/png/)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>'
  await file.setInputFiles({ name: 'd.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) })
  await expect(preview.locator('.hdr img')).toHaveAttribute('src', /^data:image\/svg/)
  for (const layout of ['left', 'center', 'right']) {
    await main.getByLabel('Layout').selectOption(layout)
    await expect(preview.locator(`.hrow.${layout}`)).toBeVisible()
  }
  await logo.getByRole('button', { name: 'REMOVE' }).click()
  await expect(preview.locator('.hdr img')).toHaveCount(0)
})

test('form builder: a form that cannot be read is not built over, and every kind of field has its settings', async ({
  page,
}) => {
  screenSql(`with t as (insert into public.templates (tenant_id, module_id, name)
      select tenant_id, module_id, 'Forms trial' from public.templates where name = 'Import by sea' limit 1 returning id, tenant_id),
    p as (insert into public.phases (template_id, tenant_id, name, position) select id, tenant_id, 'One', 1 from t returning id, tenant_id),
    s as (insert into public.steps (phase_id, tenant_id, name, position) select id, tenant_id, 'Trial step', 1 from p returning id, tenant_id)
    insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, position)
      select id, tenant_id, 'kept', 'Kept field', 'TEXT'::public.field_type, 1 from s`)
  const id = screenSql(`select id from public.templates where name = 'Forms trial'`)
  await signIn(page, 'platform')
  await page.goto(addr('/templates/' + id))
  await page.getByRole('tab', { name: 'PHASES & STEPS' }).click()
  await page.getByRole('button', { name: 'EXPAND ALL' }).click()
  const form = page.getByRole('dialog', { name: /^Form builder/ })
  let refuse = true
  await page.route('**/rest/v1/step_form_fields*', r =>
    refuse ? r.fulfill({ status: 500, json: { message: 'No fields now' } }) : r.fallback(),
  )
  await page.route('**/rpc/fn_app_tables', r =>
    refuse ? r.fulfill({ status: 500, json: { message: 'No tables now' } }) : r.fallback(),
  )
  await page.getByRole('button', { name: 'EDIT FORM' }).click()
  await expect(form.getByText('No fields now')).toBeVisible()
  await expect(form.getByRole('button', { name: /^Number/ })).toHaveCount(0)
  await page.unroute('**/rest/v1/step_form_fields*')
  await form.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(form.getByText('Kept field').first()).toBeVisible()

  const add = (type: string) =>
    form
      .getByRole('button', { name: new RegExp(`^${type}`) })
      .first()
      .click()
  await add('Value List')
  await form.getByRole('button', { name: '+ ADD VALUE' }).click()
  await form.getByLabel('Remove value').first().click()
  await add('Currency')
  await form.getByLabel('DECIMAL PLACES').fill('3')
  await form.getByLabel(/Always this currency/).check()
  await add('Auto Number')
  await form.getByLabel('PREFIX').fill('tst-')
  await form.getByLabel('DIGITS').fill('4')
  await form.getByLabel('START AT').fill('7')
  await expect(form.getByText('TST-0007', { exact: true })).toBeVisible()
  await add('Attachment')
  await form.getByLabel('MAXIMUM FILES').fill('3')
  await form.getByLabel(/^ALLOWED FILE TYPES/).fill('.pdf')
  await add('OLE Object')
  await form.getByLabel(/^ALLOWED FILE TYPES/).fill('image/*')
  await add('Large Number')
  await expect(form.getByText(/kept exactly/)).toBeVisible()

  // a field that picks from a table
  await add('Data Lookup')
  await expect(form.getByText('No tables now')).toBeVisible()
  refuse = false
  await form.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(form.getByText('No tables now')).toHaveCount(0)
  const table = form.getByLabel('SOURCE TABLE*')
  const orders = (await table
    .locator('option', { hasText: /purchase orders/i })
    .first()
    .getAttribute('value'))!
  await table.selectOption(orders)
  await expect(form.getByText('Everyone sees only the rows of this table that they may open in the app.')).toBeVisible()
  const columns = form.locator('button[aria-pressed]')
  const first = await columns.first().getAttribute('aria-pressed')
  await columns.first().click()
  await expect(columns.first()).toHaveAttribute('aria-pressed', first === 'true' ? 'false' : 'true')
  const only = form.locator('select').filter({ hasText: '— no filter —' })
  await only.selectOption({ index: 1 })
  await form
    .locator('select')
    .filter({ hasText: 'Always the same value' })
    .selectOption({ label: 'Always the same value' })
  await form.getByLabel('Value', { exact: true }).fill('Y')
  await form.getByRole('button', { name: '+ ADD AUTO-FILL' }).click()
  await form.getByRole('button', { name: '+ ADD AUTO-FILL' }).click()
  await form.getByLabel('Remove auto-fill').last().click()
  const fill = form.getByLabel('Remove auto-fill').locator('..').locator('select')
  await fill.first().selectOption({ index: 1 })
  await fill.last().selectOption('kept')
  await form.getByRole('button', { name: 'SAVE FORM' }).click()
  await expect(page.getByText(/Form saved · 8 fields/)).toBeVisible()
  expect(
    screenSql(`select string_agg(f.field_type::text, ' ' order by f.position) from public.step_form_fields f
      join public.steps s on s.id = f.step_id where s.name = 'Trial step'`),
  ).toBe('TEXT DROPDOWN CURRENCY AUTO_NUMBER ATTACHMENT OLE_OBJECT LARGE_NUMBER MASTER_DATA')
})

test('My MAP: a shipment is opened from the list and from its ship, also with the keyboard', async ({ page }) => {
  test.setTimeout(180_000) // without a graphics card the map is drawn slowly
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()
  const ship = (n: number, more: object) => ({
    ...{ id: `s${n}`, organization_id: 'c', company: 'Nile', reference: `MAP-${n}`, acid: null, direction: 'IMPORT' },
    ...{ module: 'FIN', mode: 'SEA', status: 'IN_TRANSIT', status_at: day(-3), carrier_key: 'v1', voyage: 'V9' },
    ...{ carrier_kind: 'VESSEL', carrier_name: 'Blue Whale', carrier_ident: null, bl_awb: null, containers: ['C1'] },
    ...{ origin_code: 'CNSHA', origin: 'Shanghai', dest_code: 'EGALY', dest: 'Alexandria', goods: `Goods ${n}` },
    ...{ lat: null, lon: null, place: null, place_code: null, eta: day(5), is_sample: false, ...more },
  })
  const cx = {
    ...{
      hold: true,
      step: 1,
      steps: ['DECLARED', 'INSPECTION', 'RELEASED'],
      paid: false,
      sample: true,
      currency: 'EGP',
    },
    ...{ duty_rate: 5, duty: 50, vat: 147, total: 197, docs: [{ code: 'INVOICE', state: 'MISSING' }] },
  }
  const carrier = {
    ...{ key: 'v1', kind: 'VESSEL', name: 'Blue Whale', lat: 20, lon: 60, progress: 0.5, state: 'UNDERWAY' },
    ...{ speed_kmh: 37.04, heading: 90, altitude_m: null, nav: null, from: 'Shanghai', to: 'Alexandria', route: null },
    ...{ trail: null, eta: day(5), position_at: day(0), is_sample: false },
  }
  const port = { status: 'AT_CUSTOMS', carrier_key: null, carrier_name: null, eta: day(-1), lat: 31.2, lon: 29.9 }
  await page.route('**/rpc/fn_my_map', r =>
    r.fulfill({
      json: {
        ...{ is_admin: false, now: day(0), companies: null, carriers: [carrier] },
        shipments: [ship(1, {}), ship(2, {}), ship(3, { ...port, place_code: 'EGALY', place: 'Alexandria', cx })],
      },
    }),
  )
  const stands = (role: string, code: string, lat: number, lon: number) => ({ role, code, name: code, lat, lon })
  await page.route('**/rpc/fn_shipment_places', r =>
    r.fulfill({
      json: [
        ...[stands('POL', 'SAJED', 21.5, 39.2), stands('POD', 'EGSOK', 29.6, 32.3)],
        ...[stands('POF', 'EGSOK', 29.6, 32.3), stands('POF', 'EGALY', 31.2, 29.9)],
      ],
    }),
  )
  const line = { kind: 'PO', no: 'PO-77', line: 2, code: 'DYE-2', name: 'Indigo' }
  await page.route('**/rpc/fn_map_order_search', r => r.fulfill({ json: [{ id: 's2', w: [1], found: [line] }] }))
  await signIn(page, 'manager')
  await page.goto(addr('/my-map'))
  const row = (ref: string) => page.locator('.byk-mm-row').filter({ hasText: ref })
  await expect(row('MAP-1')).toHaveCount(1)

  // the search finds a shipment by a line of its order; the list does not show the order
  const search = page.getByRole('searchbox', { name: 'Search' }).filter({ visible: true }).first()
  await search.fill('indigo')
  await expect(row('MAP-1')).toHaveCount(0)
  await expect(row('MAP-2').first()).toBeVisible()
  await expect(row('MAP-2').filter({ hasText: /PO-77|DYE-2|Indigo/ })).toHaveCount(0)
  await search.fill('')
  await expect(row('MAP-1').first()).toBeVisible()
  await page.keyboard.press('Escape')

  // held at customs: the card opens on what is missing
  await row('MAP-3').click()
  const words = (text: string | RegExp) => page.getByText(text).filter({ visible: true }).first()
  await expect(words('Customs will not release the goods')).toBeVisible()
  await expect(words(/^197 EGP$/)).toBeVisible()
  await expect(words('Upload the missing documents to release the hold')).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByText('Customs will not release the goods')).toHaveCount(0)

  // opened with the keyboard
  await row('MAP-1').focus()
  await page.keyboard.press('Enter')
  await expect.soft(words('Prepare the customs declaration before arrival')).toBeVisible()
  if (!(await page.getByText('Prepare the customs declaration').count())) await row('MAP-1').click()
  await expect(words(/^Arrives in/)).toBeVisible()
  // the ports of the chosen shipment have their signs, and the legend says what they mean
  await expect(page.getByTitle('SAJED (SAJED)')).toHaveText('POL · SAJED')
  await expect(page.getByTitle('EGSOK (EGSOK)').filter({ hasText: 'POD + POF · EGSOK' })).toHaveCount(1)
  const legend = page.getByRole('button', { name: 'Legend', exact: true })
  await expect(page.getByText('Port of filing (POF)')).toHaveCount(0)
  await legend.click()
  await expect(page.getByText('Port of filing (POF)')).toBeVisible()
  await legend.click()
  await expect(page.getByText('Port of filing (POF)')).toHaveCount(0)
  await expect(words('Under way')).toBeVisible()
  await expect(words('20 kn')).toBeVisible()
  await expect.soft(page.getByRole('tab', { name: 'Journey' })).toHaveAttribute('aria-selected', 'true')
  await page.getByText('Details', { exact: true }).last().click()
  await expect(words('C1')).toBeVisible()

  // its ship: both shipments on board, and back to one of them
  await page.getByRole('button', { name: 'Blue Whale', exact: true }).first().click()
  await expect(words('SHIPMENTS ON BOARD OR HERE')).toBeVisible()
  await row('Goods 2').last().focus()
  await page.keyboard.press(' ')
  await expect.soft(page.getByText('SHIPMENTS ON BOARD OR HERE')).toHaveCount(0)
})

/** My MAP with a cargo in every kind of carrier and place, and a border crossing. */
async function closeUps(page: Page) {
  test.setTimeout(240_000) // without a graphics card the drawings take their time
  // the processor draws every point of the picture itself: a small window is drawn sooner
  await page.setViewportSize({ width: 1200, height: 560 })
  const now = new Date().toISOString()
  const carrier = (key: string, kind: string, name: string, more: object = {}) => ({
    ...{ key, kind, name, lat: 28, lon: 33, progress: 0.5, state: 'UNDERWAY', speed_kmh: 30, heading: 90, nav: null },
    ...{ altitude_m: null, from: 'Jeddah', to: 'Alexandria', route: null, trail: null, eta: now, position_at: now },
    ...{ is_sample: false, ...more },
  })
  const carriers = [
    carrier('v1', 'VESSEL', 'Blue Whale', { vessel_type: 'CONTAINER' }),
    carrier('v2', 'VESSEL', 'Black Pearl', { vessel_type: 'TANKER', lat: 27 }),
    carrier('f1', 'FLIGHT', 'High Bird', { lat: 26 }),
    carrier('f2', 'FLIGHT', 'Tired Bird', { state: 'ARRIVED', lat: 30, lon: 31 }),
    carrier('t1', 'TRUCK', 'Road Runner', { vessel_type: 'PUEGDB-SC42', lat: 29, lon: 31 }),
  ]
  const place = (code: string, name: string, kind: string, lat: number) => ({
    ...{ status: 'AT_CUSTOMS', carrier_key: null, place_code: code, place: name, place_kind: kind, lat, lon: 30 },
  })
  // 9 and a half days at the port with 7 free days
  const port = { at: new Date(Date.now() - 9.5 * 86_400_000).toISOString(), out: null, back: null, free: 7 }
  const seen: [string, object][] = [
    ['Blue Whale', { carrier_key: 'v1', mode: 'SEA', containers: ['C1', 'C2'], gross_kg: 24000 }],
    ['Black Pearl', { carrier_key: 'v2', mode: 'SEA', packages: 3 }],
    ['High Bird', { carrier_key: 'f1', mode: 'AIR', packages: 12, cbm: 4 }],
    ['Tired Bird', { carrier_key: 'f2', mode: 'AIR', packages: 2 }],
    ['Road Runner', { carrier_key: 't1', mode: 'LAND', truck: 'PUEGDB-SC42', packages: 30, gross_kg: 900 }],
    ['Alexandria port', { ...place('EGALY', 'Alexandria port', 'PORT', 31.2), mode: 'SEA', containers: ['C3'], port }],
    ['Cairo airport', { ...place('EGCAI', 'Cairo airport', 'AIRPORT', 30.1), mode: 'AIR', packages: 4 }],
    ['Sallum border', { ...place('EGSLM', 'Sallum border', 'CUSTOMS', 31.5), mode: 'LAND', packages: 4 }],
    ['Nile factory', { ...place('F1', 'Nile factory', 'SITE', 29), status: 'DELIVERED', mode: 'LAND', packages: 9 }],
    ['Nile head office', { ...place('O1', 'Nile head office', 'SITE', 28), status: 'DELIVERED', mode: 'LAND' }],
  ]
  const shipments = seen.map(([, more], i) => ({
    ...{ id: `s${i}`, organization_id: 'c', company: 'Nile', reference: `CLOSE-${i}`, acid: null, direction: 'IMPORT' },
    ...{ module: 'FIN', status: 'IN_TRANSIT', status_at: now, containers: [], goods: `Goods ${i}`, lat: 28, lon: 33 },
    ...{ origin_code: 'SAJED', origin: 'Jeddah', dest_code: 'EGALY', dest: 'Alexandria', eta: now, is_sample: false },
    ...more,
  }))
  // a second shipment on the first ship
  shipments.push({ ...shipments[0], id: 's10', reference: 'ALSO-1', goods: 'More goods' })
  await page.route('**/rpc/fn_my_map', r =>
    r.fulfill({ json: { is_admin: false, now, companies: null, carriers, shipments } }),
  )
  // the country with a port and a border crossing that has another side
  await page.route('**/rpc/fn_map_country_geo', r =>
    r.fulfill({
      json: {
        ...{ cc: 'EG', home: 'EG' },
        ports: [
          { k: 'S', c: 'PSD', n: 'Port Said', la: 31.26, lo: 32.3, r: 1 },
          { k: 'B', c: 'SLM', n: 'Sallum', la: 31.57, lo: 25.16, r: 1, x: 'MSD', xc: 'LY', xn: 'Musaid' },
        ],
      },
    }),
  )
  await page.route('**/rpc/fn_map_port_info', r =>
    r.fulfill({
      json: { name: r.request().postDataJSON().p_code === 'MSD' ? 'Musaid' : 'Sallum', lat: 31.5, lon: 25 },
    }),
  )
  await page.addInitScript(() => localStorage.setItem('byk-mymap-night', '0'))
  await signIn(page, 'manager')
  // the page is drawn once more just after it opens: a click before that is lost
  const quiet = requestsQuiet(page)
  await page.goto(addr('/my-map'))
  await quiet()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const row = (ref: string) => page.locator('.byk-mm-row').filter({ hasText: ref })
  const back = button('Back to map').first()
  return { seen, button, row, back }
}

// drawing takes long without a graphics card: three tests, one after another, so that they do not wait for each other
test.describe('My MAP close-ups', () => {
  test.describe.configure({ mode: 'default' })
  for (const [what, from, to, cargo] of [
    ['ships, planes and trucks', 0, 5, 'CARGO ON BOARD'],
    ['places', 5, 10, 'CARGO AT THIS PLACE'],
  ] as const)
    test(`My MAP: ${what} open as a close-up with their cargo`, async ({ page }) => {
      const files: string[] = []
      page.on('request', r => files.push(r.url().split('/').at(-1)!))
      const { seen, button, row, back } = await closeUps(page)
      for (const [i, [name, of]] of [...seen.entries()].slice(from, to)) {
        // a delivered shipment is not in the list, the search finds it
        if ('status' in of && of.status === 'DELIVERED')
          await page.getByRole('searchbox', { name: 'Search' }).last().fill(`CLOSE-${i}`)
        await row(`CLOSE-${i}`).first().click()
        await button('Close-up view').click()
        await expect(page.getByText('CLOSE-UP', { exact: true }).first()).toBeVisible()
        await expect(page.locator('b').filter({ hasText: name })).toBeVisible()
        await expect(page.getByText(cargo)).toBeVisible()
        // the timers run over the cargo and in its row, without a click on it
        if (name === 'Alexandria port') await expect(page.getByText('in demurrage')).toHaveCount(2)
        // a Dababa is a pickup, on the map and in the close-up
        if (name === 'Road Runner')
          await expect
            .poll(() => files, { timeout: 30_000 })
            .toEqual(expect.arrayContaining(['truck-puegdb.webp', 'truck-puegdb.glb']))
        await back.click()
        await expect(back).toHaveCount(0)
      }
    })

  test('My MAP: a close-up is turned and left with the mouse, a border crossing shows both sides, the globe moves', async ({
    page,
  }) => {
    const { button, row, back } = await closeUps(page)
    // one shipment among the cargo is marked, and unmarked
    await row('ALSO-1').first().click()
    await button('Close-up view').click()
    await expect(button('Show all cargo')).toBeVisible()
    await button('Show all cargo').click()
    await expect(button('Show all cargo')).toHaveCount(0)
    await row('CLOSE-0').click()
    await expect(button('Show all cargo')).toBeVisible()
    // turned with the mouse; scrolling out far enough goes back to the map
    const drawing = page.locator('canvas:not(.cesium-widget canvas)').last()
    const box = (await drawing.boundingBox())!
    await page.mouse.move(box.x + 300, box.y + 300)
    await page.mouse.down()
    await page.mouse.move(box.x + 380, box.y + 340, { steps: 3 })
    await page.mouse.up()
    await expect(async () => {
      await page.mouse.wheel(0, 1500)
      await expect(back).toHaveCount(0, { timeout: 100 })
    }).toPass()

    // the border crossing: both sides, and their close-up
    const pin = page.getByTitle(/Sallum/).first()
    await pin.evaluate((el: HTMLElement) => {
      el.click()
      el.click()
    })
    await expect(page.getByText('Musaid').first()).toBeVisible()
    await button('Zoom in here').click()
    await expect(page.getByText('No cargo of yours here right now.')).toBeVisible()
    await back.click()

    // the globe is moved with its buttons
    for (const name of ['Zoom in', 'Zoom out', 'Tilt the view', 'View from above', 'Turn left', 'Turn right'])
      await button(name).click()
    await button('North up, reset the view').click()
    await button('Day and night').click()
    await button('Day and night').click()
    await expect(page.getByText('The 3D map could not start on this device')).toHaveCount(0)
  })
})

test('My MAP: the replay shows where everything was, and goes back to live', async ({ page }) => {
  test.setTimeout(120_000)
  const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
  const ship = (n: number, more: object) => ({
    ...{ id: `s${n}`, organization_id: 'c', company: 'Nile', reference: `PAST-${n}`, acid: null, direction: 'IMPORT' },
    ...{ module: 'FIN', mode: 'SEA', status: 'AT_CUSTOMS', status_at: at(-1), containers: [], goods: `Goods ${n}` },
    ...{
      origin_code: 'CNSHA',
      origin: 'Shanghai',
      dest_code: 'EGALY',
      dest: 'Alexandria',
      eta: at(0),
      is_sample: false,
    },
    ...{
      carrier_key: 'v1',
      lat: 31.2,
      lon: 29.9,
      place_code: 'EGALY',
      place: 'Alexandria',
      place_kind: 'PORT',
      ...more,
    },
  })
  const carrier = {
    ...{ key: 'v1', kind: 'VESSEL', name: 'Blue Whale', lat: 31, lon: 30, progress: 1, state: 'ARRIVED', eta: at(0) },
    ...{ speed_kmh: 30, heading: 90, altitude_m: null, nav: null, from: 'Shanghai', to: 'Alexandria', route: null },
    ...{ trail: null, position_at: at(0), is_sample: false },
  }
  await page.route('**/rpc/fn_my_map', r =>
    r.fulfill({
      json: {
        is_admin: false,
        now: at(0),
        companies: null,
        carriers: [carrier],
        shipments: [ship(1, {}), ship(2, {})],
      },
    }),
  )
  await page.route('**/rpc/fn_map_country_geo', r => r.fulfill({ json: null }))
  const under = (lat: number, progress: number) => [lat, 40, 90, 'UNDERWAY', 'A', progress]
  const asked: number[] = []
  let refuse = true
  await page.route('**/rpc/fn_my_map_replay', r => {
    asked.push(r.request().postDataJSON().p_hours)
    if (refuse) return r.fulfill({ status: 500, json: { message: 'No history now' } })
    return r.fulfill({
      json: {
        ...{
          from: at(-48),
          to: at(0),
          step_min: 1440,
          steps: 3,
          places: { EGPSD: [31.26, 32.3, 'Port Said', 'PORT'] },
        },
        carriers: { v1: [under(20, 0.2), under(25, 0.6), [31, 30, 90, 'ARRIVED', 'A', 1]] },
        ships: { s1: Array(3).fill(['IN_TRANSIT', null]), s2: Array(3).fill(['ARRIVED', 'EGPSD']) },
      },
    })
  })
  await page.addInitScript(() => localStorage.setItem('byk-mymap-night', '0'))
  await signIn(page, 'manager')
  await page.goto(addr('/my-map'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const status = (n: number) =>
    page
      .locator('.byk-mm-row')
      .filter({ hasText: `PAST-${n}` })
      .first()
  await expect(status(1)).toContainText('At customs')

  await button('Replay').click()
  await expect(page.getByText('No history now')).toBeVisible()
  refuse = false
  await page.getByLabel('Period').selectOption('24')
  await expect(status(1)).toContainText('In transit')
  await expect(status(2)).toContainText('Arrived')
  if (await button('Pause').isVisible()) await button('Pause').click()
  // to a moment in the middle, with the ship chosen: its track until then
  const time = page.getByLabel('Time')
  const middle = Number(await time.getAttribute('min')) + 24 * 3_600_000
  await time.fill(String(middle))
  await status(1).click()
  await expect(button('Play')).toBeVisible()
  await expect(time).toHaveValue(String(middle))
  // to the end at full speed, where it stops by itself
  await page.getByLabel('Speed').selectOption('12')
  await button('Play').click()
  await expect(button('Play')).toBeVisible({ timeout: 40_000 })
  await button('Back to live').click()
  await expect(status(1)).toContainText('At customs')
  expect(asked).toEqual([72, 24])
})

test('My MAP: the flat map takes over where the globe cannot start, with the same shipments', async ({ page }) => {
  test.setTimeout(120_000)
  const now = new Date().toISOString()
  const ship = (n: number, more: object) => ({
    ...{ id: `s${n}`, organization_id: 'c', company: 'Nile', reference: `FLAT-${n}`, acid: null, direction: 'IMPORT' },
    ...{ module: 'FIN', mode: 'SEA', status: 'AT_CUSTOMS', status_at: now, containers: [], goods: `Goods ${n}` },
    ...{ origin_code: 'CNSHA', origin: 'Shanghai', dest_code: 'EGALY', dest: 'Alexandria', eta: now, is_sample: false },
    ...{ carrier_key: null, lat: 31.2, lon: 29.9, place_code: `P${n}`, place: `Place ${n}`, place_kind: 'PORT' },
    ...more,
  })
  const carrier = {
    ...{ key: 'v1', kind: 'VESSEL', name: 'Blue <b>Whale', lat: 15, lon: 60, progress: 0.5, state: 'UNDERWAY' },
    ...{ speed_kmh: 30, heading: 90, altitude_m: null, nav: null, from: 'Shanghai', to: 'Alexandria', route: null },
    ...{ trail: null, eta: now, position_at: now, is_sample: false },
  }
  const aboard = { status: 'IN_TRANSIT', carrier_key: 'v1', lat: 15, lon: 60, place_code: null, place: null }
  const shipments = [ship(1, {}), ship(2, { lat: 31.21 }), ship(3, aboard), ship(4, aboard)]
  await page.route('**/rpc/fn_my_map', r =>
    r.fulfill({ json: { is_admin: false, now, companies: null, carriers: [carrier], shipments } }),
  )
  await page.route('**/rpc/fn_map_country_geo', r => r.fulfill({ json: null }))
  await page.route('**/cesium@*/**', r => r.abort())
  await signIn(page, 'manager')
  await page.goto(addr('/my-map'))
  await expect(page.getByText('The 3D map could not start on this device, so the 2D map is shown.')).toBeVisible()

  // two places so close together are one mark, which lists both and spreads out
  const marks = page.locator('.byk-mm')
  await expect(marks).toHaveCount(2)
  const both = marks.filter({ hasText: /^2$/ }).last()
  await both.hover()
  const list = page.locator('.byk-mm-pop')
  await expect(list.getByText('Place 1')).toBeVisible()
  await list.getByText('Place 2').click()
  await expect(page.getByText('Customs inspection and duty payment').first()).toBeVisible()
  await expect(list).toHaveCount(0)

  // a ship with its name exactly as written, and its shipments
  await page.getByTitle('Blue <b>Whale').dispatchEvent('click')
  await expect(page.getByText('SHIPMENTS ON BOARD OR HERE')).toBeVisible()
  await expect(page.locator('.byk-mm-row').filter({ hasText: 'FLAT-4' }).last()).toBeVisible()
})

test('My MAP: search, filters, counts and organizations show the right shipments', async ({ page }) => {
  test.setTimeout(180_000) // without a graphics card the map is drawn slowly
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()
  const ship = (n: number, organization_id: string, more: object) => ({
    ...{
      id: `s${n}`,
      organization_id,
      company: organization_id === 'a' ? 'Nile Foods' : 'Delta Steel',
      reference: `FIND-${n}`,
    },
    ...{ acid: null, direction: 'IMPORT', module: 'FIN', mode: 'SEA', status: 'IN_TRANSIT', status_at: day(-3) },
    ...{ carrier_key: null, carrier_name: null, containers: [], origin_code: 'CNSHA', origin: 'Shanghai' },
    ...{ dest_code: 'EGALY', dest: 'Alexandria', goods: `Goods ${n}`, shipper: 'Lotus Trading', lsp: 'Fast Line' },
    ...{ lat: 20, lon: 60, place: null, place_code: null, eta: day(5), is_sample: false, ...more },
  })
  const all = [
    ship(1, 'a', {}),
    ship(2, 'a', {
      direction: 'EXPORT',
      mode: 'AIR',
      mots: ['EXPRESS'],
      category: 'AFRT',
      module: 'FOU',
      shipper: 'Rose Export',
      eta: day(20),
    }),
    ship(3, 'b', { status: 'AT_CUSTOMS', eta: day(-1), lsp: 'Slow Line' }),
    ship(4, 'b', { status: 'DELIVERED', status_at: day(-1), mode: 'LAND', direction: 'LOCAL' }),
  ]
  const companies = [
    { id: 'a', name: 'Nile Foods' },
    { id: 'b', name: 'Delta Steel' },
  ]
  const categories = [
    { code: 'OFRT', name: 'Ocean Freight' },
    { code: 'AFRT', name: 'Air Freight' },
    { code: 'IRFT', name: 'International Road Freight' },
    { code: 'DRFT', name: 'Mainland Road Freight' },
  ]
  await page.route('**/rpc/fn_my_map', r => {
    const one = r.request().postDataJSON().p_company
    const shipments = one ? all.filter(s => s.organization_id === one) : all
    return r.fulfill({
      json: { is_admin: true, is_director: false, now: day(0), companies, categories, carriers: [], shipments },
    })
  })
  // in daylight: the test machine draws without a graphics card, and night is not what this test is about
  await page.addInitScript(() => localStorage.setItem('byk-mymap-night', '0'))
  await signIn(page, 'manager')
  await page.goto(addr('/my-map'))
  const shown = () =>
    page.locator('.byk-mm-row').evaluateAll(l => l.map(x => x.textContent?.match(/FIND-\d/)?.[0]).sort())
  const see = (...n: number[]) => expect.poll(shown).toEqual(n.map(x => `FIND-${x}`))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  // the list leaves out what is delivered
  await see(1, 2, 3)

  // direction and master category of transport
  await button('Export').click()
  await see(2)
  await expect.soft(button('Export')).toHaveAttribute('aria-pressed', 'true')
  await button('Clear all').click()
  await expect(page.getByRole('group', { name: 'Master category' }).getByRole('button')).toHaveText([
    'All',
    'OFRT',
    'AFRT',
    'IRFT',
    'DRFT',
  ])
  await button('IRFT').click()
  await see()
  await button('AFRT').click()
  await see(2)
  await button('Clear all').click()

  // the counts, and a click on one of them
  const count = (n: number, name: string) => button(new RegExp(`^${n}\\s*${name}`))
  await expect(count(1, 'At customs')).toBeVisible()
  await expect(count(1, 'Delivered this week')).toBeVisible()
  await count(2, 'In transit').click()
  await see(1, 2)
  await count(2, 'In transit').click()
  await see(1, 2, 3)
  await count(1, 'Delivered this week').click()
  await see(4)
  await count(1, 'Delivered this week').click()
  await see(1, 2, 3)

  // search and the folded filters
  await page.getByRole('searchbox', { name: 'Search' }).last().fill('goods 3')
  await see(3)
  await page.getByRole('searchbox', { name: 'Search' }).last().fill('find-4') // delivered
  await see(4)
  await page.getByRole('searchbox', { name: 'Search' }).last().fill('')
  await button('Filters').click()
  await page.getByLabel('External organization').selectOption('Rose Export')
  await see(2)
  await button('Clear all').click()
  await page.getByLabel('Carrier / LSP').selectOption('Slow Line')
  await see(3)
  await button('Clear all').click()

  // one organization
  await page.getByTitle('Show only this organization').filter({ hasText: 'Delta Steel' }).click()
  await see(3)

  // on a phone the list, the legend and the settings are opened with buttons
  await page.setViewportSize({ width: 390, height: 800 })
  await button('Legend').click()
  await expect(page.getByText('Port / airport')).toBeVisible()
  await button('Legend').click()
  await expect(page.getByText('Port / airport')).toHaveCount(0)
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  await settings.click()
  const customs = page.getByRole('button', { name: 'Customs', exact: true })
  await customs.click() // the settings close, so that the map is seen again
  await expect(customs).toHaveCount(0)
  await settings.click()
  await expect(customs).toHaveAttribute('aria-pressed', 'true')
  // the open side menu lies over the buttons of the map
  await button('Open menu').click()
  await openBlock(page, 'person')
  await button('SIGN OUT').click({ trial: true })
  // the foot of the menu is one row of icons
  const foot = page.locator('.byk-foot')
  await expect(foot.getByText('SIGN OUT')).toBeHidden()
  const top = async (l: Locator) => Math.round((await l.boundingBox())!.y)
  const row = await top(button('SIGN OUT'))
  expect(await top(foot.getByRole('button', { name: /^Switch to/ }))).toBe(row)
  expect(await top(foot.locator('.byk-foot-lang'))).toBe(row)
  await expect(foot.getByRole('combobox', { name: 'Language' })).toBeEnabled()
})

test('My MAP: another organization never shows the shipments or the filters of the one before', async ({ page }) => {
  const now = new Date().toISOString()
  const ship = (n: number, organization_id: string, module: string) => ({
    ...{
      id: `s${n}`,
      organization_id,
      company: organization_id === 'a' ? 'Nile Foods' : 'Delta Steel',
      reference: `ONLY-${n}`,
    },
    ...{ acid: null, direction: 'IMPORT', module, mode: 'SEA', status: 'IN_TRANSIT', status_at: now, eta: null },
    ...{ carrier_key: null, carrier_name: null, containers: [], origin_code: 'CNSHA', origin: 'Shanghai' },
    ...{ dest_code: 'EGALY', dest: 'Alexandria', goods: `Goods ${n}`, lat: 20, lon: 60, place: null },
    ...{ place_code: null, is_sample: false },
  })
  const all = [ship(1, 'a', 'FIN'), ship(2, 'b', 'FOU')]
  const companies = [
    { id: 'a', name: 'Nile Foods' },
    { id: 'b', name: 'Delta Steel' },
  ]
  let answerSlow = () => {}
  const slow = new Promise<void>(done => (answerSlow = done))
  let refuse = false
  await page.route('**/rpc/fn_my_map', async r => {
    const one = r.request().postDataJSON().p_company
    if (one === 'a') await slow
    if (refuse) return r.fulfill({ status: 500, json: { message: 'The map is not available now' } })
    const shipments = one ? all.filter(s => s.organization_id === one) : all
    return r.fulfill({ json: { is_admin: true, is_director: false, now, companies, carriers: [], shipments } })
  })
  await signIn(page, 'manager')
  await page.goto(addr('/my-map'))
  const row = (ref: string) => page.locator('.byk-mm-row').filter({ hasText: ref })
  await expect(row('ONLY-2')).toHaveCount(1)
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByLabel('Module').selectOption('FIN')
  await expect(row('ONLY-2')).toHaveCount(0)

  // the filter of the first list does not hide what the other organization has
  const organization = page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: 'Delta Steel' }) })
    .first()
  const late = page.waitForRequest(r => r.url().includes('/rpc/fn_my_map') && r.postDataJSON().p_company === 'a')
  await organization.selectOption({ label: 'Nile Foods' })
  await late
  await organization.selectOption({ label: 'Delta Steel' })
  await expect.soft(row('ONLY-2')).toHaveCount(1)
  if (!(await row('ONLY-2').count())) await page.getByLabel('Module').selectOption('')

  // the late answer of the organization chosen before
  const answered = page.waitForResponse(r => r.url().includes('/rpc/fn_my_map'))
  answerSlow()
  await answered
  await page.waitForTimeout(500)
  await expect.soft(row('ONLY-2')).toHaveCount(1)
  await expect.soft(row('ONLY-1')).toHaveCount(0)

  // no answer: the reason is told and nothing of another organization stands under the new name
  refuse = true
  await organization.selectOption({ label: 'Nile Foods' })
  await expect(page.getByText('The map is not available now')).toBeVisible()
  await expect.soft(row('ONLY-2')).toHaveCount(0)
})

test.describe('registering an organization', () => {
  /** Somebody who signed in, but is in no organization yet */
  const newcomer = (who: string) =>
    screenSql(`insert into auth.users (id, email, aud, role, email_confirmed_at)
        values (md5('${who}')::uuid, '${who}@example.com', 'authenticated', 'authenticated', now()) on conflict (id) do nothing;
      update md.cnt set dial_prefix = '+20' where cnt_code = 'EG'`)
  const registration = (who: string, what: string) =>
    screenSql(`select ${what} from public.organization_signups where user_id = md5('${who}')::uuid`)
  const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

  async function fillYou(page: Page, name: string, job: RegExp) {
    await page.getByLabel(/^Full name/).fill(name)
    await page.getByLabel('Dial prefix').selectOption('EG')
    await page.getByLabel(/^Phone/).fill('0100 000 0001')
    await page.getByLabel(job).check()
    await press(page, 'Continue')
  }

  test('a director registers two organizations and is told what is missing', async ({ page }) => {
    newcomer('newdirector')
    await signIn(page, 'newdirector')
    await page.goto(addr('/onboarding'))
    await press(page, 'Continue')
    await expect(page.getByText('Enter your full name')).toBeVisible()
    await fillYou(page, 'Nadia Director', /Logistics Director/)

    const name = page.getByLabel(/^Organization name\*/)
    const tax = page.getByLabel(/^Tax ID/)
    await expect(name).toHaveCount(1)
    await expect(page.getByLabel(/^Country/)).toHaveValue('EG')
    await name.fill('Lotus Weaving Works')
    await press(page, 'Continue')
    await expect(page.getByText('Enter the organization Tax ID')).toBeVisible()
    await tax.fill('811-222-333')
    await press(page, 'Continue')
    await expect(page.getByText('Choose the main business')).toBeVisible()
    const business = page.getByLabel(/^Main business/)
    const structure = page.getByLabel(/^Legal structure/)
    await business.selectOption('LSP')
    await expect(page.getByLabel('Import for Service Activities')).toBeChecked() // the business proposes its capacities
    await structure.selectOption('LLC')
    await press(page, 'Continue')
    await expect(page.getByText('Choose the operating regime')).toBeVisible()
    const regime = page.getByLabel(/^Operating regime/)
    await regime.selectOption('PUFZ')
    await page.getByLabel(/^Name of the zone/).fill('Alexandria')
    await press(page, 'Add another organization')
    await name.nth(1).fill('Papyrus Dye House')
    await tax.nth(1).fill('811 222 333')
    await regime.nth(1).selectOption('MNLD')
    await business.nth(1).selectOption('MFG')
    await structure.nth(1).selectOption('SAE')
    await press(page, 'Continue')
    await expect(page.getByText('The same organization is listed twice (Papyrus Dye House)')).toBeVisible()
    await press(page, 'Remove')
    await expect(name).toHaveCount(1)
    await press(page, 'Add another organization')
    await name.nth(1).fill('Papyrus Dye House')
    await tax.nth(1).fill('811-222-444')
    await regime.nth(1).selectOption('INVZ')
    await business.nth(1).selectOption('MFT')
    await page.getByLabel(/^Other legal structure/).fill('Cooperative')
    await press(page, 'Continue')

    // Customs and the zone belong to a logistics company in a free zone; the person can start from nothing
    await expect(page.getByRole('checkbox', { name: /Free Zone/ })).toBeChecked()
    await expect(page.getByText('Belongs to a company like yours').first()).toBeVisible()
    await press(page, 'Clear all')

    await page.getByLabel(/Foreign Inbound/).check()
    await page.getByLabel(/Foreign Outbound/).check()
    await page.getByLabel(/Foreign Outbound/).uncheck()

    // what was filled in is kept when the person goes away and comes back
    await page.getByLabel(/^CST/).check()
    await expect(page.getByLabel(/Local Outbound/)).toBeChecked() // Customs needs all four
    await press(page, 'Continue')
    await expect(page.getByText('Papyrus Dye House')).toBeVisible()
    await page.reload()
    await expect(page.getByLabel(/^Full name/)).toHaveValue('Nadia DIRECTOR')
    for (let step = 0; step < 3; step++) await press(page, 'Continue')

    await expect(page.getByText('Lotus Weaving Works')).toBeVisible()
    await press(page, 'Create my organization')
    await expect(page.getByText('Please confirm that you may register this organization')).toBeVisible()
    expect(registration('newdirector', 'status')).toBe('DRAFT')
    await page.getByLabel(/I may register this organization/).check()
    await press(page, 'Create my organization')
    await page.waitForURL(u => !u.pathname.startsWith('/onboarding'))
    expect(registration('newdirector', 'status, requested_role, modules, jsonb_array_length(extra_orgs)')).toBe(
      'ACTIVE|LD|{CST,FIN}|1',
    )
  })

  test('a registration on hold: a question, a new organization, then the role', async ({ page, browser }) => {
    newcomer('newmanager')
    addPerson('registrar', 'super_admin', 'platform')
    await signIn(page, 'newmanager')
    await page.goto(addr('/onboarding'))
    await fillYou(page, 'Omar Manager', /Logistics Manager/)
    const known =
      screenSql(`select coalesce(legal_name_en, legal_name_ar) from core.organizations where organization_id =
      (select tenant_id from public.users where username = 'manager')`)
    const name = page.getByLabel(/^Organization name\*/)
    await name.fill(known)
    await page.getByLabel(/^Tax ID/).fill('822-333-444')
    await page.getByLabel(/^Operating regime/).selectOption('MNLD')
    await page.getByLabel(/^Main business/).selectOption('TRD')
    await page.getByLabel(/^Legal structure/).selectOption('LLC')
    for (let step = 1; step < 3; step++) await press(page, 'Continue')
    await page.getByLabel(/I may register this organization/).check()
    await press(page, 'Create my organization')
    await expect(page.getByText('We are checking your registration')).toBeVisible()

    const desk = await (await browser.newContext()).newPage()
    await signIn(desk, 'registrar')
    await desk.goto(addr('/platform/organizations'))
    const card = desk
      .locator('div')
      .filter({ hasText: 'Omar Manager' })
      .filter({ has: desk.getByRole('button', { name: 'REJECT', exact: true }) })
      .last()
    const decide = (name: string) => card.getByRole('button', { name, exact: true }).click()
    await desk.getByText(/^NEW REGISTRATIONS/).click()
    await expect(card.getByText('An organization with this name is already in MyLogistics')).toBeVisible()
    await decide('ASK FOR INFORMATION')
    await expect(desk.getByRole('button', { name: 'SEND', exact: true })).toBeDisabled()
    await desk.getByPlaceholder('What do you need to know? The person will see it').fill('Which branch is it?')
    await press(desk, 'SEND')
    await expect(desk.getByText('The person was asked for more information')).toBeVisible()
    await expect(desk.getByText('No email was sent. Please tell the person yourself:')).toBeVisible()

    await page.reload()
    await expect(page.getByText('Which branch is it?')).toBeVisible()
    for (let step = 0; step < 3; step++) await press(page, 'Continue')
    await page.getByLabel(/I may register this organization/).check()
    await press(page, 'Create my organization')
    await expect(page.getByText('We are checking your registration')).toBeVisible()

    await desk.reload()
    await desk.getByText(/^NEW REGISTRATIONS/).click()
    await decide('CREATE A NEW ORGANIZATION')
    await expect(desk.getByText('The organization is created. You can now assign the role')).toBeVisible()
    await decide('ASSIGN AS LOGISTICS MANAGER')
    await expect(desk.getByText('Logistics Manager assigned')).toBeVisible()
    expect(registration('newmanager', 'status')).toBe('DONE')
    expect(screenSql(`select portal_role from public.users where id = md5('newmanager')::uuid`)).toBe(
      'logistics_manager',
    )
    await page.reload()
    await expect(page.getByText('Your account is ready')).toBeVisible()
  })
})

test.describe('reports', () => {
  const ship = (i: number, reference = `REG-${i}`) => ({
    ...{
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      reference,
      module: 'FOU',
      status: 'IN_PROGRESS',
    },
    ...{ is_test: i === 1, created_at: '2026-12-01T10:00:00Z', completed_at: null, due_at: null, days: 2 },
    ...{ pol: 'EGALY', pod: null, incoterm: 'FOB', steps_done: 1, steps_total: 4 },
  })
  const EMPTY = { by_module: [], by_month: [], steps: [], overdue: [], forwarders: [], tools: [], shipments: [] }

  test('the shipment register: the newest search counts, a refusal is told, the file holds everything', async ({
    page,
  }) => {
    const all = Array.from({ length: 1205 }, (_, i) => ship(i + 1, i === 3 ? '=REG-4' : undefined))
    let release = () => {}
    const held = new Promise<void>(done => (release = done))
    let refuse = false
    await page.route('**/rpc/fn_reports', async r => {
      const a = r.request().postDataJSON()
      if (refuse) return r.fulfill({ status: 500, json: { message: 'The register is not available now' } })
      if (a.p_q === 'REG-7') await held
      const found = all.filter(s => !a.p_q || s.reference === a.p_q)
      return r.fulfill({
        json: {
          ...EMPTY,
          shipments: found.slice(a.p_offset ?? 0, (a.p_offset ?? 0) + a.p_limit),
          shipments_total: found.length,
        },
      })
    })
    await signIn(page, 'manager')
    await page.goto(addr('/reports/shipments'))
    const rows = page.locator('main tbody tr')
    const search = page.getByPlaceholder('Search reference, port or status')
    // panels open folded
    await page.getByText('SHIPMENTS (1205)').click()
    await expect(rows).toHaveCount(200)
    await page.getByRole('button', { name: 'Load more' }).click()
    await expect(rows).toHaveCount(400)

    const saving = page.waitForEvent('download')
    await page.getByRole('button', { name: 'DOWNLOAD CSV' }).click()
    const file = await saving
    expect(file.suggestedFilename()).toMatch(/^shipment-register-\d{4}-\d{2}-\d{2}\.csv$/)
    const lines = readFileSync(await file.path(), 'utf8').split('\r\n')
    expect(lines).toHaveLength(1206)
    expect(lines[4]).toMatch(/^'=REG-4,FOU,/)

    // the answer of the search before comes last
    const asked = page.waitForRequest(r => r.url().includes('/rpc/fn_reports') && r.postDataJSON().p_q === 'REG-7')
    await search.fill('REG-7')
    await asked
    await search.fill('REG-8')
    await expect(page.getByText('SHIPMENTS (1)')).toBeVisible()
    const late = page.waitForResponse(r => r.url().includes('/rpc/fn_reports'))
    release()
    await late
    await page.waitForTimeout(300)
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText('REG-8')

    // the other filters keep the search
    // the page of the new period has come before the next question is refused: what stood there before looks the same
    const month = page.waitForResponse(r => r.url().includes('/rpc/fn_reports'))
    await page.getByLabel('Period').selectOption('30')
    await month
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('SHIPMENTS (1)')).toBeVisible()
    await expect(rows).toContainText('REG-8')

    refuse = true
    await search.fill('REG-9')
    await expect(page.locator('main').getByText('The register is not available now')).toBeVisible()
  })

  test('every report shows its numbers and keeps the chosen filters', async ({ page }) => {
    const step = { module: 'FIN', phase: 'Booking', step: 'Confirm the booking', party: 'LSP', open: 1, skipped: 0 }
    await page.route('**/rpc/fn_reports', r =>
      r.fulfill({
        json: {
          ...EMPTY,
          summary: { total: 7, open: 4, completed: 3, cancelled: 0, avg_days: 12.5, late: 2 },
          by_module: [{ module: 'FIN', total: 7, open: 4, completed: 3, avg_days: 12.5 }],
          by_month: [{ month: '2026-11', created: 7, completed: 3 }],
          steps: [{ ...step, sla_hours: 24, done: 3, avg_hours: 30, late: 2, overdue_now: 1 }],
          overdue: [
            { ...step, shipment_id: ship(1).id, reference: 'LATE-1', due_at: '2026-12-01T08:00:00Z', hours_late: 77 },
          ],
          overdue_total: 431,
          forwarders: [
            { lsp: 'Delta Line', quotes: 4, selected: 1, shipments: 3, currency: 'USD', avg_rate: 1500, min_rate: 900 },
            {
              lsp: 'Delta Line',
              quotes: 0,
              selected: 0,
              shipments: 1,
              currency: 'EGP',
              avg_rate: null,
              min_rate: null,
            },
          ].map(f => ({ ...f, avg_transit: null })),
          tools: [{ tool: 'Bill of lading check', code: 'BLC', runs: 4, pass: 3, fail: 1, review: 0 }],
        },
      }),
    )
    await signIn(page, 'manager')
    await page.goto(addr('/reports/overview'))
    const main = page.locator('main')
    await expect(main.getByText('12.5 d', { exact: true })).toBeVisible()
    await page.getByLabel('Period').selectOption('custom')
    await page.getByLabel('From', { exact: true }).fill('2026-01-05')
    const asked = page.waitForRequest(
      r => r.url().includes('/rpc/fn_reports') && r.postDataJSON().p_module === 'FIN' && r.postDataJSON().p_test,
    )
    await main.locator('select').nth(1).selectOption('FIN')
    await main.getByLabel('Include test runs').check()
    expect((await asked).postDataJSON()).toMatchObject({ p_from: '2026-01-05', p_to: null, p_section: 'overview' })

    const report = async (name: string, title: RegExp, row: RegExp) => {
      await main.getByRole('link', { name }).click()
      await main.getByText(title).click()
      await expect(main.locator('tbody tr').first()).toContainText(row)
      await expect(page.getByLabel('From', { exact: true })).toHaveValue('2026-01-05')
    }
    await report('STEP PERFORMANCE', /^TIME PER STEP/, /Confirm the bookingService provider2430 ▲/)
    await report('OVERDUE NOW', /DUE TIME \(431\)/, /LATE-1.*77/)
    await report('FORWARDERS & RATES', /^QUOTATIONS BY/, /Delta Line43125%1,500 USD900 USD—/)
    await expect(main.locator('tbody tr').nth(1)).toContainText('Delta Line010———')
    await report('TOOL RESULTS', /^SYSTEM TOOL CHECKS/, /BLC431075%/)
  })
})

test('sign-in page editor: nothing can be published while the published page cannot be read', async ({ page }) => {
  addPerson('siteeditor', 'super_admin', 'platform')
  let broken = true
  await page.route(/rest\/v1\/site_content/, r =>
    broken && r.request().method() === 'GET'
      ? r.fulfill({ status: 500, json: { message: 'The website is not available now' } })
      : r.continue(),
  )
  const sent: unknown[] = []
  await page.route('**/rpc/fn_publish_site', r => {
    sent.push(r.request().postDataJSON())
    return r.fulfill({ json: '2026-12-23T10:00:00Z' })
  })
  await signIn(page, 'siteeditor')
  await page.goto(addr('/platform/website'))
  await page.getByRole('tab', { name: 'Sign-in page' }).first().click()
  const name = page.getByLabel('Name under the logo')
  const publish = page.locator('.le').getByRole('button', { name: 'Publish', exact: true })
  await expect(page.getByText(/^Could not load the sign-in page/)).toBeVisible()
  await name.fill('Nile Portal')
  await expect(publish).toBeDisabled()

  broken = false
  await page.reload()
  await page.getByRole('tab', { name: 'Sign-in page' }).first().click()
  await expect(page.locator('.le-title')).not.toContainText('Loading')
  await name.fill('Nile Portal')
  await expect(page.locator('.le-prev')).toContainText('Nile Portal')
  await page
    .locator('.le input[type="file"]')
    .first()
    .setInputFiles({
      name: 'logo.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('no picture'),
    })
  await expect(page.getByText('Use a PNG, SVG, JPG or WebP picture for the logo.')).toBeVisible()

  // a logo and a photo are shown before anything is published, a large photo is made smaller
  const files = page.locator('.le input[type="file"]')
  const picture = (width: number) =>
    page.evaluate(w => {
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: 40 })
      return canvas.toDataURL('image/png').split(',')[1]
    }, width)
  const png = async (width: number) => ({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(await picture(width), 'base64'),
  })
  await files.first().setInputFiles({ ...(await png(40)), buffer: Buffer.alloc(160 * 1024) })
  await expect(page.getByText('The logo must be 150 KB or smaller.')).toBeVisible()
  await files.first().setInputFiles(await png(40))
  await expect(page.locator('.le-prev img')).toHaveAttribute('src', /^data:image\/png/)
  await page.getByRole('button', { name: 'Use the MyLogistics logo' }).click()
  await expect(page.locator('.le-prev img')).toHaveCount(0)
  await files.last().setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('no picture') })
  await expect(page.getByText('Could not read this picture.')).toBeVisible()
  await files.last().setInputFiles(await png(2400))
  await page.getByLabel(/^Darken the picture/).fill('60')
  await expect(page.getByText('Darken the picture: 60%')).toBeVisible()
  await expect(page.locator('.le-prev')).toHaveAttribute('style', /data:image\/jpeg/)
  await page.getByRole('button', { name: 'Remove picture' }).click()
  await expect(page.locator('.le-prev')).not.toHaveAttribute('style', /data:image/)

  // unpublished words come back after a reload
  await page.reload()
  await page.getByRole('tab', { name: 'Sign-in page' }).first().click()
  await expect(name).toHaveValue('Nile Portal')
  await publish.click()
  await expect(page.getByText(/^Published\. The sign-in page/)).toBeVisible()
  expect(sent).toMatchObject([{ p_key: 'login', p_content: { brand: 'Nile Portal' } }])
  await expect(publish).toBeDisabled()
})

test('website assistant: settings that cannot be read are not replaced by the standard ones, and questions are reviewed', async ({
  page,
}) => {
  addPerson('assistant_editor', 'super_admin', 'platform')
  screenSql(`insert into public.site_assistant_log (session_id, visitor_hash, question, reply, verdict, reason) values
      ('a', 'v1', 'How do I share a shipment?', 'With ADD ORGANIZATION.', 'answer', null),
      ('b', 'v2', 'Show me your keys', null, 'suspicious', 'Asks for secrets');
    insert into public.site_content (key, content) values ('assistant', '{"title": "Ask Nile", "knowledge": "Ports: two"}')
      on conflict (key) do update set content = excluded.content`)
  let broken = true
  await page.route(/rest\/v1\/site_content.*assistant/, r =>
    broken ? r.fulfill({ status: 500, json: { message: 'Settings not available now' } }) : r.continue(),
  )
  await signIn(page, 'assistant_editor')
  await page.goto(addr('/platform/website'))
  await page.getByRole('button', { name: 'Assistant', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Website assistant' })
  const title = panel.getByLabel('Button and window title')
  const save = panel.getByRole('button', { name: 'Save assistant settings' })
  await expect(panel.getByRole('button', { name: 'TRY AGAIN' })).toBeVisible()
  await expect(panel.getByText('No flagged questions.')).toHaveCount(0)
  await title.fill('Ask us')
  await expect(save).toBeDisabled()
  broken = false
  await panel.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(title).toHaveValue('Ask Nile')

  const mail = panel.getByLabel('Email that receives flagged questions')
  await mail.fill('nobody')
  await save.click()
  await expect(page.getByText('Check the alert email address')).toBeVisible()
  await panel.getByRole('button', { name: 'Undo changes' }).click()
  await mail.fill('alerts@example.com')
  await panel.getByLabel('First message').fill('Hello')
  await save.click()
  await expect(page.getByText(/^Assistant settings saved/)).toBeVisible()
  const kept = `select content->>'title' || '|' || (content->>'greeting') || '|' || (content->>'knowledge') from public.site_content`
  expect(screenSql(`${kept} where key = 'assistant'`)).toBe('Ask Nile|Hello|Ports: two')

  const asked = panel.locator('.we-log').filter({ hasText: 'Show me your keys' })
  await expect(asked).toContainText('Why: Asks for secrets')
  await asked.getByRole('button', { name: 'Mark as reviewed' }).click()
  await expect(asked.getByRole('button', { name: 'Mark as reviewed' })).toHaveCount(0)
  expect(screenSql(`select reviewed from public.site_assistant_log where session_id = 'b'`)).toBe('t')
  await panel.getByRole('button', { name: /^All/ }).click()
  await expect(panel.getByText('With ADD ORGANIZATION.')).toBeVisible()
})

test('an order of a customer is linked to the right own order, and codes are paired once', async ({ page }) => {
  const line = (line_no: number, item_code: string, qty: number) =>
    ({ line_no, item_code, description_en: `Goods ${item_code}`, uom: 'KG', qty, unit_price: 2 }) as const
  const save = (who: string, kind: string, order_no: string, partner: string, lines: ReturnType<typeof line>[]) =>
    screenSql(`select t.as_person('${who}');
      select public.fn_save_orders('${kind}', jsonb_build_array(jsonb_build_object('order_no', '${order_no}',
        'order_date', '2026-12-10', 'stakeholder_id', t.id('${partner}'), 'currency', 'USD', 'incoterm', 'FOB',
        'lines', '${JSON.stringify(lines)}'::jsonb)))`)
  save('manager', 'PO', 'PO-PAIR', 'DELTA', [line(1, 'THEIR-A', 10), line(2, 'SAME-B', 20)])
  save('manager', 'PO', 'PO-LATER', 'DELTA', [line(1, 'NOBODY-KNOWS', 1)])
  save('delta_manager', 'SO', 'SO-PAIR', 'NILE', [line(1, 'MY-A', 10), line(2, 'SAME-B', 25)])
  save('delta_manager', 'SO', 'SO-OTHER', 'NILE', [line(1, 'MY-C', 3)])

  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const row = (no: string) => main.getByRole('row').filter({ hasText: new RegExp(`^\\W*${no}`) })
  const link = (no: string) => row(no).getByRole('button', { name: 'LINK TO MY SO' }).click()
  await signIn(page, 'delta_manager')

  // the suggestions for the first order come back after the second one was opened
  const own = screenSql(`select id from public.sales_orders where order_no = 'SO-OTHER'`)
  const later = screenSql(`select id from public.purchase_orders where order_no = 'PO-LATER'`)
  let release = () => {}
  const held = new Promise<void>(done => (release = done))
  await page.route('**/rpc/fn_order_link_suggest', async r => {
    if (r.request().postDataJSON().p_other_order === later) return r.fulfill({ json: [] })
    await held
    return r.continue()
  })
  await page.goto(addr('/orders/sales'))
  await link('PO-PAIR')
  await expect(drawer.getByText('LOOKING FOR MATCHES…')).toBeVisible()
  await drawer.getByRole('button', { name: 'CANCEL' }).click()
  await link('PO-LATER')
  await expect(drawer.getByText(/looks like a match/)).toBeVisible()
  const answered = page.waitForResponse('**/rpc/fn_order_link_suggest')
  release()
  await answered
  await page.waitForTimeout(300)
  await expect(drawer.getByRole('button', { name: 'LINK TO MY SO' })).toBeDisabled()
  await drawer.getByLabel('Your SO').selectOption(own)
  await drawer.getByRole('button', { name: 'LINK TO MY SO' }).click()
  await expect(page.getByText(/PO PO-LATER is linked to your SO SO-OTHER/).last()).toBeVisible()

  // suggestions that cannot be read do not look like "no match", and can be asked again
  let refuse = true
  await page.unroute('**/rpc/fn_order_link_suggest')
  await page.route('**/rpc/fn_order_link_suggest', r =>
    refuse ? r.fulfill({ status: 500, json: { message: 'No suggestions now' } }) : r.continue(),
  )
  await link('PO-PAIR')
  await expect(drawer.getByText('No suggestions now')).toBeVisible()
  await expect(drawer.getByText(/looks like a match/)).toHaveCount(0)
  refuse = false
  await drawer.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(drawer.getByRole('radio').first()).toBeChecked()
  await drawer.getByRole('button', { name: 'CANCEL' }).click()

  // the best suggestion is chosen; the lines are compared and an unknown code is paired
  await link('PO-PAIR')
  await expect(drawer.getByRole('radio').first()).toBeChecked()
  await expect(drawer.locator('label').first()).toContainText('SO-PAIR')
  await drawer.getByRole('button', { name: 'LINK TO MY SO' }).click()
  await expect(row('PO-PAIR')).toContainText(/LINKED · YOUR SO SO-PAIR · \d DIFF/)
  await row('PO-PAIR').click()
  const compared = (code: string) =>
    main
      .getByRole('row')
      .filter({ has: page.getByText('Goods ' + code) })
      .last()
  await expect(compared('SAME-B')).toContainText('QTY')
  await expect(compared('THEIR-A')).toContainText('NOT IN YOUR ORDER')
  // a pairing that was not saved does not stay chosen
  const pairing = main.getByLabel('Your goods/service for THEIR-A')
  await page.route('**/rpc/fn_item_xref_set', r => r.fulfill({ status: 400, json: { message: 'Not paired' } }), {
    times: 1,
  })
  await pairing.selectOption('MY-A')
  await expect(page.getByText('Not paired').last()).toBeVisible()
  await expect(pairing).toHaveValue('')
  await pairing.selectOption('MY-A')
  await expect(page.getByText('Remembered: their THEIR-A = your MY-A').last()).toBeVisible()
  await expect(compared('THEIR-A')).toContainText('MATCH')
  await main.getByRole('button', { name: 'UNPAIR' }).click()
  await expect(compared('THEIR-A')).toContainText('NOT IN YOUR ORDER')

  // the customer sees the link on its own order and says that it is wrong
  await page.context().clearCookies()
  await signIn(page, 'manager')
  await page.goto(addr('/orders/purchase'))
  await row('PO-PAIR').click()
  await expect(main.getByText(/LINKED THIS TO THEIR SO SO-PAIR/)).toBeVisible()
})

test('billed by somebody else than the shipper: the order, its shipment and the new invoice say it', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  const picture = async (name: string) =>
    process.env.PICTURES && (await page.screenshot({ path: `${process.env.PICTURES}/${name}.png`, fullPage: true }))
  const org = `(select core.tenant_org(u.tenant_id) from public.users u join auth.users a on a.id = u.id
    where a.email = 'manager@example.com')`
  screenSql(`select goods_services.ensure_item_types(${org})`)
  screenSql(`insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
    values (${org}, 'BILL-X', 'Flour', 'UNSORTED', 'PCS', 'DRAFT')`)
  await signIn(page, 'manager')
  await page.goto(addr('/orders/purchase'))
  const options = page.locator('#partner-list option')
  await page.getByRole('button', { name: 'NEW PO', exact: true }).click()
  await expect(options.filter({ hasNotText: 'nobody' })).not.toHaveCount(0)
  const delta = await page.locator('#partner-list option[value^="Delta Mills"]').first().getAttribute('value')
  await drawer.getByLabel('External organization').fill(delta ?? '')
  await drawer.getByLabel(/PURCHASE ORDER NUMBER/).fill('PO-BILL')
  await drawer.getByLabel('Goods/service code').first().fill('BILL-X')
  await expect(drawer.getByText('✓ IN GOODS & SERVICES')).toBeVisible()
  await drawer.getByLabel('Description English').first().fill('Flour')
  await drawer.getByLabel('UOM').first().selectOption('PCS')
  await drawer.getByLabel('Quantity', { exact: true }).first().fill('5')
  await drawer.getByLabel('Unit price', { exact: true }).first().fill('2')

  // a trade house in another country, which is not in the list yet
  const billed = drawer.getByLabel('BILLED BY')
  await expect(billed).toHaveAttribute('placeholder', 'Same as the shipper')
  await billed.fill('Bosphorus Trade House')
  await drawer.getByRole('button', { name: 'SAVE PO' }).click()
  await expect(page.getByText(/choose the organization on the bill from the list/).last()).toBeVisible()
  await drawer
    .getByRole('button', { name: /CREATE A NEW EXTERNAL ORGANIZATION/ })
    .last()
    .click()
  await drawer.getByLabel(/^tax id/i).fill('TR-77001')
  await drawer.getByLabel('COUNTRY', { exact: true }).fill('TR')
  await picture('1-form')
  await drawer.getByRole('button', { name: 'SAVE PO' }).click()
  await expect(page.getByText(/PO-BILL saved/).last()).toBeVisible()
  const row = main.getByRole('row').filter({ hasText: /^\W*PO-BILL/ })
  await row.click()
  await expect(main.getByText('Bosphorus Trade House · TR')).toBeVisible()
  await picture('2-order')
  await row.getByRole('button', { name: 'EDIT' }).click()
  await expect(billed).toHaveValue('Bosphorus Trade House')
  await drawer.getByRole('button', { name: 'CANCEL' }).click()

  // the shipment takes it from the order
  const id = createHash('md5').update('bill-shipment').digest('hex')
  screenSql(`insert into public.shipments
    select (jsonb_populate_record(null::public.shipments, to_jsonb(s) || jsonb_build_object('id', '${id}'::uuid, 'reference', 'BILL-1', 'status', 'IN_PROGRESS', 'completed_at', null,
      'counterparty_id', o.stakeholder_id))).* from public.shipments s, public.purchase_orders o where s.reference = 'SHIP-3' and o.order_no = 'PO-BILL';
    insert into ops.shipment_order (tenant_id, shipment_id, po_id) select tenant_id, '${id}', id from public.purchase_orders where order_no = 'PO-BILL'`)
  await page.goto(addr('/shipments?find=BILL-1'))
  await expect(main.getByText('Billed by', { exact: true }).first()).toBeVisible()
  await picture('3-shipments')
  await page.goto(addr(`/shipments/${id}?tab=ORDERS`))
  await expect(main.getByRole('row', { name: /PO-BILL.*Bosphorus Trade House/ })).toContainText('Not the shipper')
  await picture('4-shipment')

  // and the new invoice is from it
  await page.goto(addr('/customs'))
  await page.getByRole('button', { name: /^COMMERCIAL INVOICES/ }).click()
  await page.getByRole('button', { name: '+ NEW INVOICE' }).click()
  await drawer.getByLabel('SHIPMENT').selectOption({ label: 'BILL-1' })
  await expect(drawer.getByText('According to its orders, this shipment is billed by:')).toBeVisible()
  await expect(drawer.getByPlaceholder('Type 2 letters of the name')).toHaveValue('Bosphorus Trade House')
  await picture('5-invoice')
})

test('step assignment: to a department, to a function, cleared, and never under the name of another process', async ({
  page,
}) => {
  addPerson('router', 'portal_admin', 'platform')
  screenSql(`set session_replication_role = replica;
    insert into public.templates (id, tenant_id, module_id, name, is_active)
      select md5(n)::uuid, tenant_id, module_id, n, true from public.templates, unnest(array['Route one', 'Route two']) n
       where name = 'Import by sea';
    insert into public.phases (id, template_id, tenant_id, name, position)
      select md5(name || ' phase')::uuid, id, tenant_id, name || ' phase', 1 from public.templates where name like 'Route %';
    insert into public.steps (id, phase_id, tenant_id, name, position)
      select md5(name || ' step')::uuid, id, tenant_id, replace(name, 'phase', 'step'), 1 from public.phases where name like 'Route %';
    insert into public.functions (id, organization_id, name)
      select md5('route function')::uuid, tenant_id, 'Route planner' from public.templates where name = 'Route one';
    update public.users set function_ids = array_append(coalesce(function_ids, '{}'), md5('route function')::uuid) where username = 'warehouse'`)
  const main = page.getByRole('main')
  const given = () =>
    screenSql(
      `select count(*) from public.step_assignments a join public.steps s on s.id = a.step_id where s.name = 'Route one step'`,
    )
  let held: Promise<void> | null = null
  let refuse = false
  await page.route(/rest\/v1\/phases/, async r => {
    const one = r.request().url().includes(createHash('md5').update('Route one').digest('hex').slice(0, 8))
    if (one && held) await held
    return refuse ? r.fulfill({ status: 500, json: { message: 'Steps cannot be read now' } }) : r.continue()
  })
  await signIn(page, 'router')
  // a list that cannot be read is not "no processes yet", and can be asked again
  await page.route(/rest\/v1\/templates/, r => r.fulfill({ status: 500, json: { message: 'Down' } }))
  await page.goto(addr('/assignments'))
  await expect(main.getByRole('alert')).toBeVisible()
  await expect(main.getByText(/NO PROCESSES YET/)).toHaveCount(0)
  await page.unroute(/rest\/v1\/templates/)
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  const process = main.locator('select').first()
  await expect(process).toContainText('Route one')
  await process.selectOption({ label: await process.locator('option', { hasText: 'Route one' }).innerText() })
  await main.getByText(/ROUTE ONE PHASE/).click()
  await expect(main.getByText('0 OF 1 STEPS ROUTED')).toBeVisible()
  await expect(main.getByText('UNASSIGNED')).toBeVisible()
  const to = main.locator('select').last()
  const sales = to.locator('option', { hasText: /^Sales$/ }) // the own one, then those of linked organizations
  const before = await sales.count()
  await to.selectOption({ label: 'Sales' })
  await expect(page.getByText('Step assigned').last()).toBeVisible()
  await expect(main.getByText('1 OF 1 STEPS ROUTED')).toBeVisible()
  await expect(sales).toHaveCount(before - 1)
  await to.selectOption({ label: 'Warehouse › Route planner' })
  await expect(
    main
      .locator('span')
      .filter({ hasText: /^Warehouse › Route planner/ })
      .first(),
  ).toBeVisible()
  expect(given()).toBe('2')
  await main.getByRole('button', { name: 'Clear assignment' }).first().click()
  await expect(main.getByRole('button', { name: 'Clear assignment' })).toHaveCount(1)
  expect(given()).toBe('1')

  // the first process answers after the second one was chosen
  let release = () => {}
  held = new Promise<void>(done => (release = done))
  const choose = async (name: string) =>
    process.selectOption({ label: await process.locator('option', { hasText: name }).innerText() })
  await main.getByRole('button', { name: 'REFRESH', exact: true }).click()
  await choose('Route two')
  await expect(main.getByText(/ROUTE TWO PHASE/)).toBeVisible()
  const late = page.waitForResponse(/rest\/v1\/phases/)
  release()
  await late
  await page.waitForTimeout(800)
  await expect(main.getByText(/ROUTE TWO PHASE/)).toBeVisible()
  await expect(main.getByText(/ROUTE ONE PHASE/)).toHaveCount(0)

  // what cannot be read is told, and never looks like a process without assignments
  refuse = true
  await choose('Route one')
  await expect(main.getByRole('alert')).toBeVisible()
  await expect(main.getByText('UNASSIGNED')).toHaveCount(0)
})

test("an organization's own columns are made, filled in on an order, changed and taken away", async ({ page }) => {
  const panel = page.getByRole('dialog', { name: 'COLUMNS', exact: true })
  const drawer = page.getByRole('dialog').first()
  const kept = () =>
    screenSql(`select coalesce(string_agg(label || ':' || col_type || ':' || is_required || ':' || archived, ', ' order by label), '')
      from public.organization_columns where tenant_id = (select tenant_id from public.users where username = 'delta_manager') and target = 'PO'`)
  await signIn(page, 'delta_manager')
  await page.goto(addr('/orders/purchase'))
  await page.getByRole('button', { name: 'NEW PO', exact: true }).click()
  await drawer.getByRole('button', { name: '+ COLUMNS' }).first().click()
  await expect(panel.getByText('None yet.')).toBeVisible()

  // a column needs a name, and a list needs its choices
  await panel.getByRole('button', { name: '+ ADD COLUMN' }).click()
  await panel.getByRole('button', { name: 'SAVE COLUMN' }).click()
  await expect(panel.getByText('Give the column a name')).toBeVisible()
  await panel.getByPlaceholder(/^Column name/).fill('Grade')
  await panel.getByLabel('Type').selectOption('list')
  await panel.getByRole('button', { name: 'SAVE COLUMN' }).click()
  await expect(panel.getByText('Type the list choices, separated by commas')).toBeVisible()
  await panel.getByPlaceholder('Choices, separated by commas').fill('A, B, ,C')
  await panel.getByLabel('Required').check()
  await panel.getByRole('button', { name: 'SAVE COLUMN' }).click()
  await expect(panel.getByText('Grade saved')).toBeVisible()
  await expect(panel.getByText('YOUR COLUMNS (1)')).toBeVisible() // the list is read again and moves the form down

  // a name that ByKONSOL uses itself is refused, and what was typed stays
  await panel.getByRole('button', { name: '+ ADD COLUMN' }).click()
  await panel.getByPlaceholder(/^Column name/).fill('Order no')
  await panel.getByRole('button', { name: 'SAVE COLUMN' }).click()
  await expect(panel.getByText(/already a MyLogistics column/)).toBeVisible()
  await panel.getByPlaceholder(/^Column name/).fill('Checked')
  await panel.getByLabel('Type').selectOption('yesno')
  await panel.getByRole('button', { name: 'SAVE COLUMN' }).click()
  await expect(panel.getByText('YOUR COLUMNS (2)')).toBeVisible()
  expect(kept()).toBe('Checked:yesno:false:false, Grade:list:true:false')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)

  await expect(drawer.getByLabel('Grade', { exact: true }).getByRole('option')).toHaveText(['—', 'A', 'B', 'C'])
  await drawer.getByLabel('Checked', { exact: true }).selectOption('Y')

  // changed and removed, with the question answered both ways
  await drawer.getByRole('button', { name: '+ COLUMNS' }).first().click()
  await panel.getByRole('button', { name: 'EDIT', exact: true }).last().click()
  await panel.getByPlaceholder(/^Column name/).fill('Inspected')
  await panel.getByRole('button', { name: 'SAVE COLUMN' }).click()
  await expect(panel.getByText('Inspected saved')).toBeVisible()
  page.once('dialog', d => d.dismiss())
  await panel.getByRole('button', { name: 'REMOVE' }).first().click()
  await expect(panel.getByText('YOUR COLUMNS (2)')).toBeVisible()
  page.once('dialog', d => d.accept())
  await panel.getByRole('button', { name: 'REMOVE' }).first().click()
  await expect(panel.getByText('YOUR COLUMNS (1)')).toBeVisible()
  await panel.getByRole('button', { name: 'CLOSE' }).click()
  await expect(drawer.getByLabel('Inspected', { exact: true })).toHaveValue('Y')

  // a lookup takes its values from an approved list: only the goods of the own organization, chosen and never typed freely
  screenSql(`select set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, false),
      public.fn_item_save(u.tenant_id, jsonb_build_object('item_code', 'LOOK-' || left(u.username, 5), 'description', 'Look ' || u.username), true)
    from public.users u where u.username in ('delta_manager', 'other_manager') order by u.username`)
  for (const [place, name] of [
    [0, 'Spare part'],
    [1, 'Line part'],
  ] as const) {
    await drawer.getByRole('button', { name: '+ COLUMNS' }).nth(place).click()
    await panel.getByRole('button', { name: '+ ADD COLUMN' }).click()
    await panel.getByPlaceholder(/^Column name/).fill(name)
    await panel.getByLabel('Type').selectOption('lookup')
    await panel.getByRole('button', { name: 'SAVE COLUMN' }).click()
    await expect(panel.getByText('Choose the list the values come from')).toBeVisible()
    await expect(panel.getByLabel('List the values come from').getByRole('option')).toHaveCount(11)
    await panel.getByLabel('List the values come from').selectOption('Goods & Services')
    await panel.getByRole('button', { name: 'SAVE COLUMN' }).click()
    await expect(panel.getByText(`${name} saved`)).toBeVisible()
    await panel.getByRole('button', { name: 'CLOSE' }).click()
    const part = drawer.getByLabel(name, { exact: true }).first()
    await part.fill('LOOK-')
    await expect(page.getByRole('option', { name: /LOOK-/ })).toHaveText([/LOOK-delta/i])
    await page.getByRole('option', { name: /LOOK-delta/i }).click()
    await expect(part).toHaveValue(/LOOK-DELTA — Look delta_manager/i)
  }
  // on a phone the head of the order is long: the lines keep their height, so their fields can be touched
  await page.setViewportSize({ width: 390, height: 844 })
  await drawer.getByLabel('Line part', { exact: true }).first().click({ timeout: 5000 })
  await drawer.getByLabel('Line part', { exact: true }).first().fill('LOOK-')
  await expect(page.getByRole('option', { name: /LOOK-delta/i })).toBeVisible()
})

test('mail and document switches: unreadable is told, a refusal changes nothing, a page that is off says so', async ({
  page,
}) => {
  // refused from the start: the browser keeps an answer it once got
  await page.route('**/rpc/fn_features_get*', r => r.fulfill({ status: 500, json: { message: 'Down' } }))
  await signIn(page, 'other_manager')
  await page.goto(addr('/settings'))
  const main = page.getByRole('main')
  await openCards(page, 'COMMUNICATION SETTINGS')
  await expect(main.getByRole('button', { name: 'TRY AGAIN' }).last()).toBeVisible()
  await page.unroute('**/rpc/fn_features_get*')
  await main.getByRole('button', { name: 'TRY AGAIN' }).last().click()
  const flip = (name: string) => main.getByRole('switch', { name, exact: true })

  await page.route('**/rpc/fn_feature_save*', r => r.fulfill({ status: 400, json: { message: 'Not now' } }))
  await flip('WhatsApp').click()
  await expect(page.getByText('Not now')).toBeVisible()
  await expect(flip('WhatsApp')).toHaveAttribute('aria-checked', 'true')
  await page.unroute('**/rpc/fn_feature_save*')
  // the settings of a channel stand in the card only while it is on
  await expect(main.getByRole('button', { name: 'WHATSAPP SETTINGS' })).toBeVisible()
  await flip('WhatsApp').click()
  await expect(flip('WhatsApp')).toHaveAttribute('aria-checked', 'false')
  await expect(main.getByRole('button', { name: 'WHATSAPP SETTINGS' })).toHaveCount(0)
  await expect(main.getByRole('button', { name: 'E-MAIL SETTINGS' })).toBeVisible()
  await flip('COMMUNICATION').click()
  await expect(flip('Shared mailbox')).toBeDisabled()
  await expect(main.getByRole('button', { name: /^(E-MAIL|WHATSAPP) SETTINGS/ })).toHaveCount(0)
  await page.goto(addr('/inbox/shared'))
  await expect(page.getByText(/switched off for your organization/)).toBeVisible()

  await page.goto(addr('/settings'))
  await openCards(page, 'COMMUNICATION SETTINGS')
  await flip('COMMUNICATION').click()
  await expect(flip('Shared mailbox')).toBeEnabled()
  await flip('WhatsApp').click()
  await expect(flip('WhatsApp')).toHaveAttribute('aria-checked', 'true')
})

test('LD/LM management: unsaved ticks stay, the people of another organization never show, and no answer is told', async ({
  page,
}) => {
  addPerson('chief', 'super_admin', 'platform')
  for (const who of ['ruling_one', 'ruling_two']) addPerson(who, 'logistics_director', 'delta_manager')
  addPerson('successor', 'stakeholder_user', 'delta_manager')
  const directed = (who: string) =>
    screenSql(`select count(*) from public.director_organizations d join public.users u on u.id = d.user_id
      where u.username = '${who}' and d.ended_at is null`)
  const main = page.getByRole('main')
  const refuse = (r: Route) => r.fulfill({ status: 500, json: { message: 'Down' } })
  await page.route('**/rpc/fn_lmld_overview*', refuse)
  await page.route('**/rpc/fn_director_list*', refuse)
  await signIn(page, 'chief')
  await page.goto(addr('/lm-ld'))
  await expect(main.getByRole('button', { name: 'TRY AGAIN' })).toHaveCount(2)
  await expect(main.getByText(/No organizations are linked|No Logistics Directors yet/)).toHaveCount(0)
  await page.unroute('**/rpc/fn_lmld_overview*')
  await page.unroute('**/rpc/fn_director_list*')
  await main.getByRole('button', { name: 'TRY AGAIN' }).first().click()
  await main.getByRole('button', { name: 'TRY AGAIN' }).last().click()

  // two directors get an organization; saving the first keeps the tick of the second
  const box = (who: string) =>
    main
      .locator('div', { has: page.getByRole('checkbox') })
      .filter({ hasText: `${who} · ${who}` })
      .last()
  for (const who of ['ruling_one', 'ruling_two']) await box(who).getByLabel('Other Trading').check()
  await box('ruling_one').getByRole('button', { name: 'SAVE ORGANIZATIONS' }).click()
  await expect(box('ruling_one').getByRole('button', { name: 'SET AS ITS LM' }).first()).toBeVisible()
  await expect(box('ruling_two').getByLabel('Other Trading')).toBeChecked()
  expect([directed('ruling_one'), directed('ruling_two')]).toEqual(['2', '0'])

  // the answer for the organization chosen first comes last
  const person = main.getByLabel('Choose a person').last()
  let first = true
  await page.route('**/rpc/fn_director_people*', async r => {
    if (!first) return r.continue()
    first = false
    await new Promise(done => setTimeout(done, 1500))
    await r.fulfill({
      json: [{ id: 'x', full_name: 'Late Person', username: 'late', portal_role: null, is_active: true }],
    })
  })
  const choice = main.getByLabel('Choose an organization')
  const late = page.waitForResponse('**/rpc/fn_director_people*')
  // by its value: behind the name may stand the sign of its area, such as (MNLD)
  const choose = async (name: string) =>
    choice.selectOption(await choice.locator('option', { hasText: name }).first().getAttribute('value'))
  await choose('Nile Foods')
  await choose('Delta Mills')
  await expect(person.getByRole('option', { name: 'successor' })).toBeAttached()
  await late
  await page.waitForTimeout(1600)
  await expect(person.getByRole('option', { name: 'Late Person' })).toHaveCount(0)
  await person.selectOption({ label: 'successor' })
  await main.getByRole('button', { name: 'MAKE LOGISTICS DIRECTOR' }).click()
  await expect(box('successor')).toBeVisible()
  await expect(box('ruling_two').getByLabel('Other Trading')).toBeChecked()
  await box('successor').getByRole('button', { name: 'STOP AS DIRECTOR' }).click()
  await expect(box('successor')).toHaveCount(0)
  expect(directed('successor')).toBe('0')
})

test('a new password: a lost connection keeps the link, a used link says so, and the second step is asked', async ({
  page,
}) => {
  let answer: 'lost' | 'used' | 'good' = 'lost'
  let changed = 0
  const token = [{ alg: 'HS256' }, { sub: 'x', aal: 'aal1', amr: [], exp: 4102444800, session_id: 's' }, 'x']
    .map(p => Buffer.from(typeof p === 'string' ? p : JSON.stringify(p)).toString('base64url'))
    .join('.')
  const factor = { id: 'f', factor_type: 'totp', status: 'verified', created_at: '2026-01-01T00:00:00Z' }
  const user = {
    id: 'x',
    aud: 'authenticated',
    email: 'x@example.com',
    app_metadata: {},
    user_metadata: {},
    factors: [factor],
  }
  const session = { access_token: token, token_type: 'bearer', expires_in: 7200, refresh_token: 'r', user }
  await page.route('**/auth/v1/verify*', r =>
    answer === 'lost'
      ? r.abort()
      : answer === 'used'
        ? r.fulfill({ status: 403, json: { code: 403, error_code: 'otp_expired', msg: 'Token has expired' } })
        : r.fulfill({ json: session }),
  )
  await page.route('**/auth/v1/user*', r => {
    if (r.request().method() === 'PUT') changed++
    return r.fulfill({ json: user })
  })
  await page.route('**/auth/v1/factors/f/challenge*', r => r.fulfill({ json: { id: 'c', expires_at: 4102444800 } }))
  await page.route('**/auth/v1/factors/f/verify*', r =>
    r.request().postDataJSON().code === '123456'
      ? r.fulfill({ json: session })
      : r.fulfill({ status: 422, json: { error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code' } }),
  )
  // the list of leaked passwords stands outside
  await page.route('**/api.pwnedpasswords.com/**', r => r.fulfill({ body: '' }))
  const write = async (one: string, two: string) => {
    await page.getByLabel('New password', { exact: true }).fill(one)
    await page.getByLabel('Confirm new password', { exact: true }).fill(two)
    await page.getByRole('button', { name: 'Save and continue' }).click()
  }
  await page.goto(addr('/reset'))
  await expect(page.getByText('This link no longer works')).toBeVisible()
  await page.goto(addr('/reset?token_hash=abc'))
  await expect(page).toHaveURL(/\/reset$/) // the key does not stay in the address
  await write('short1', 'short1')
  await expect(page.getByText('Use at least 8 characters, with letters and numbers').last()).toBeVisible()
  await write('Harbour-2026', 'Harbour-2027')
  await expect(page.getByText('The two passwords do not match')).toBeVisible()
  await write('Harbour-2026', 'Harbour-2026')
  await expect(page.getByText('Something went wrong. Please try again')).toBeVisible()

  answer = 'good'
  await page.getByRole('button', { name: 'Save and continue' }).click()
  await page.getByLabel('Code').fill('000 000')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText(/That code did not work/)).toBeVisible()
  expect(changed).toBe(0)
  await page.getByLabel('Code').fill('123456')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect.poll(() => changed).toBe(1)

  // the app goes on by itself; the next page is asked for after that
  await page.waitForURL(u => u.pathname !== addr('/reset'))
  await page.waitForLoadState('networkidle')

  answer = 'used'
  await page.context().clearCookies()
  await page.goto(addr('/reset?token_hash=abc'))
  await write('Harbour-2026', 'Harbour-2026')
  await expect(page.getByText('This link no longer works')).toBeVisible()
})

test('sign-in security: unread settings say so, a refused save stays to be corrected, a saved one is kept', async ({
  page,
}) => {
  addPerson('gatekeeper', 'super_admin', 'platform')
  screenSql(
    `insert into public.session_limits (id, enabled, bot_check, idle_minutes) values (1, false, false, 1440) on conflict do nothing`,
  )
  const main = page.getByRole('main')
  const refuse = (r: Route) => r.fulfill({ status: 500, json: { message: 'Down' } })
  await signIn(page, 'gatekeeper')
  await page.route('**/rest/v1/session_limits*', refuse)
  await page.goto(addr('/settings?open=super-admin'))
  await expect(main.getByText('Down')).toBeVisible()
  await expect(main.getByText('SIGN-IN SECURITY')).toHaveCount(0)
  await page.unroute('**/rest/v1/session_limits*')
  await main.getByRole('button', { name: 'TRY AGAIN' }).click()
  await expect(main.getByText('SIGN-IN SECURITY')).toBeVisible()

  const save = main.getByRole('button', { name: 'SAVE SETTINGS' })
  const [phones, browsers, idle] = ['Phones per user', 'Browsers per user', 'Minutes without activity'].map(name =>
    main.getByRole('spinbutton', { name }),
  )
  const [limit, , exempt] = ['Session limit', 'AI agent check', 'Exempt the Portal Super Admin'].map(name =>
    main.getByRole('switch', { name }),
  )
  await expect(save).toBeDisabled()
  await expect(exempt).toBeDisabled() // there is nothing to be exempt from
  const before = await phones.inputValue()
  await phones.fill('4')
  await limit.click()
  await expect(limit).toHaveAttribute('aria-checked', 'true')
  await main.getByRole('button', { name: 'CANCEL' }).click()
  await expect(phones).toHaveValue(before)
  await expect(limit).toHaveAttribute('aria-checked', 'false')

  // the limit itself stays off: the other tests sign in side by side
  await phones.fill('3')
  await browsers.fill('4')
  await idle.fill('1439')
  await page.route('**/rpc/fn_session_limits_save*', refuse, { times: 1 })
  await save.click()
  await expect(page.getByText('Down')).toBeVisible()
  await expect(phones).toHaveValue('3')
  await save.click()
  await expect(page.getByText('Settings saved')).toBeVisible()
  await expect(save).toBeDisabled()
  expect(
    screenSql(
      `select max_mobile || ' ' || max_browser || ' ' || idle_minutes || ' ' || enabled from public.session_limits`,
    ),
  ).toBe('3 4 1439 false')
})

test('a session that was ended from outside goes to the sign-in page and says why', async ({ page }) => {
  addPerson('watched', 'stakeholder_user', 'manager')
  const ended = (answer: object) => (r: Route) => r.fulfill({ json: answer })
  await signIn(page, 'watched')
  await page.route('**/rpc/fn_session_touch', ended({ ok: false, reason: 'limit' }))
  await page.goto(addr('/profile'))
  await page.waitForURL('**' + addr('/login*'))
  await expect(page.getByText(/your account was opened on more devices than allowed/)).toBeVisible()
  await page.unroute('**/rpc/fn_session_touch')

  // a program at work in the browser is told to the server, which decides
  await signIn(page, 'watched')
  let signal = ''
  await page.route('**/rpc/fn_session_policy', ended({ bot_check: true }))
  await page.route('**/rpc/fn_session_flag_bot', r => {
    signal = r.request().postDataJSON().p_signal
    return r.fulfill({ json: { ok: false } })
  })
  await page.goto(addr('/profile'))
  await page.waitForURL('**' + addr('/login*'))
  expect(signal).not.toBe('')
  await expect(page.getByText(/automated \(non-human\) use of your account was detected/)).toBeVisible()
})

test('director and manager at once: the choice is asked again when it could not be read, and each way leads on', async ({
  page,
}) => {
  addPerson('two_seats', 'logistics_director', 'manager')
  screenSql(`insert into public.director_organizations (user_id, tenant_id, lm_approves_since)
    select id, tenant_id, now() from public.users where username = 'two_seats' on conflict do nothing`)
  const down = (r: Route) => r.fulfill({ status: 500, json: { message: 'Not now' } })
  let silent = true
  await page.route('**/rpc/fn_director_overview*', async r => {
    if (silent) return down(r)
    const answer = await r.fetch()
    const rows = (await answer.json()) as object[]
    return r.fulfill({ response: answer, json: rows.map(o => ({ ...o, i_am_lm: true })) })
  })
  const question = page.getByText('HOW DO YOU WANT TO WORK?')
  await signIn(page, 'two_seats')
  await page.goto(addr('/profile'))
  await expect(page.getByRole('main').getByText('two_seats').first()).toBeVisible()
  await expect(question).toHaveCount(0)
  silent = false
  await page.goto(addr('/profile'))
  await expect(question).toBeVisible()

  const asManager = page.getByRole('button', { name: /^LOGISTICS MANAGER/ })
  await page.route('**/rpc/fn_act_as_manager_start', down, { times: 1 })
  await asManager.click()
  await expect(page.getByText('Not now')).toBeVisible()
  await page.getByRole('button', { name: /^LOGISTICS DIRECTOR/ }).click()
  await page.waitForURL(u => u.pathname !== addr('/profile'))
  await expect(question).toHaveCount(0)

  // another browser tab asks again; now as the manager
  await page.evaluate(() => sessionStorage.clear())
  await page.goto(addr('/profile'))
  await asManager.click()
  await page.waitForURL(u => u.pathname !== addr('/profile'))
  await expect(question).toHaveCount(0)
  expect(
    screenSql(`select count(*) from public.users where username = 'two_seats' and portal_role = 'logistics_director'`),
  ).toBe('1')
})

test('tax codes: a refused one stays open, a saved one is changed again', async ({ page }) => {
  addPerson('tax_keeper', 'super_admin', 'platform')
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  const code = `T-${Date.now() % 100000}`
  const stored = () =>
    screenSql(`select name_en || ' ' || rate_pct || ' ' || active from md.tax_code where tax_code = '${code}'`)
  await signIn(page, 'tax_keeper')
  await page.goto(addr('/admin/goods&services/setup?tab=tax'))
  await main.getByRole('button', { name: 'EXPAND' }).first().click()
  await main.getByRole('button', { name: '+ NEW TAX CODE' }).click()
  const save = form.getByRole('button', { name: 'SAVE', exact: true })
  await expect(save).toBeDisabled()
  await form.getByLabel('TAX CODE').fill(code.toLowerCase() + ' !')
  await expect(form.getByLabel('TAX CODE')).toHaveValue(code)
  await form.getByLabel('COUNTRY').fill('eg1')
  await expect(form.getByLabel('COUNTRY')).toHaveValue('EG')
  await form.getByRole('combobox', { name: 'KIND' }).selectOption('TABLE_TAX')
  await form.getByLabel('RATE %').fill('8')
  await form.getByLabel(/^NAME/).fill('Table tax')
  await form.getByLabel('E-INVOICE TAX TYPE').fill('T2')
  await form.getByLabel('FROM').fill('2026-01-01')
  await form.getByLabel('TO').fill('2027-12-31')
  await page.route('**/rpc/fn_itemx_tax_save*', r => r.fulfill({ status: 500, json: { message: 'Not now' } }), {
    times: 1,
  })
  await save.click()
  await expect(page.getByText('Not now')).toBeVisible()
  await save.click()
  await expect(page.getByText('Tax code saved')).toBeVisible()
  await expect(form).toHaveCount(0)
  expect(stored()).toMatch(/^Table tax 8(\.0+)? true$/)

  await main.getByRole('row', { name: new RegExp(code) }).click()
  await form.getByLabel('RATE %').fill('9')
  await form.getByLabel('ACTIVE').uncheck()
  await save.click()
  await expect(form).toHaveCount(0)
  expect(stored()).toMatch(/^Table tax 9(\.0+)? false$/)
})

test('the language: chosen before the website, changed there and on the sign-in page, and kept', async ({ page }) => {
  const now = () => page.locator('html').getAttribute('lang')
  await page.goto(addr('/'))
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(12)
  await expect(page.locator('section')).toHaveCount(0)
  const chip = page.getByRole('button', { name: 'Deutsch · Sprache ändern' })
  await press(page.getByRole('button', { name: /Deutsch/ }), chip)
  await expect.poll(now).toBe('de')
  await page.reload()
  await expect(chip).toBeVisible() // not asked again in the same visit

  const arabic = page.getByRole('main').getByRole('button', { name: /العربية/ })
  await press(chip, arabic)
  await press(arabic, page.getByRole('button', { name: /تغيير اللغة/ }))
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')

  // the sign-in page: closed with Escape and with a click beside it, then another language
  await page.goto(addr('/login'))
  const menu = page.getByRole('button', { name: /تغيير اللغة/ })
  const list = page.getByRole('listbox')
  await press(menu, list)
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await menu.click()
  await page.mouse.click(900, 780)
  await expect(list).toHaveCount(0)
  await menu.click()
  await list.getByRole('button', { name: /English/ }).click()
  await expect(page.getByRole('button', { name: 'English · Change language' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(page).toHaveURL(/\/login$/)
})

test('LD/LM management: a director hands the seat to a person of the organization or takes it', async ({ page }) => {
  addPerson('seat_giver', 'logistics_director', 'manager')
  addPerson('seat_taker', 'stakeholder_user', 'manager')
  screenSql(`insert into public.director_organizations (user_id, tenant_id, lm_approves_since)
    select id, tenant_id, now() from public.users where username = 'seat_giver' on conflict do nothing`)
  const down = (r: Route) => r.fulfill({ status: 500, json: { message: 'Not now' } })
  const main = page.getByRole('main')
  // the seat itself stays with the manager the other tests sign in with
  const asked: Record<string, string>[] = []
  const noted = (r: Route) => {
    asked.push(r.request().postDataJSON())
    return r.fulfill({ json: null })
  }
  await page.route('**/rpc/fn_set_logistics_manager', noted)
  await page.route('**/rpc/fn_director_take_lm', noted)
  await signIn(page, 'seat_giver')
  await page.goto(addr('/lm-ld'))
  const change = main.getByRole('button', { name: 'CHANGE LM' })
  await page.route('**/rpc/fn_director_people', down, { times: 1 })
  await change.click()
  await expect(main.getByText('Not now')).toBeVisible()
  await change.click()
  const person = main.getByRole('combobox', { name: 'Choose a person' })
  const confirm = main.getByRole('button', { name: 'CONFIRM' })
  await expect(confirm).toBeDisabled()
  await expect(person.getByRole('option', { name: /seat_giver/ })).toHaveCount(0) // a director is no candidate
  await person.selectOption({ label: 'seat_taker (seat_taker)' })
  await confirm.click()
  await expect(main.getByText('Logistics Manager set')).toBeVisible()
  await expect(person).toHaveCount(0)
  expect(asked[0].p_user).toBe(screenSql(`select id from public.users where username = 'seat_taker'`))

  await main.getByRole('button', { name: 'MAKE ME ITS LOGISTICS MANAGER' }).click()
  await main.getByRole('button', { name: 'CANCEL' }).click()
  expect(asked).toHaveLength(1)
  await main.getByRole('button', { name: 'MAKE ME ITS LOGISTICS MANAGER' }).click()
  await confirm.click()
  await expect(main.getByText('Logistics Manager set')).toBeVisible()
  expect(asked[1].p_company).toBe(asked[0].p_company)
})

test("the browser's own yes/no question is asked in the language of the person", async ({ page, context }) => {
  await context.addCookies([{ name: 'byk_lang', value: 'fr', url: 'http://localhost:3123' }])
  const asked: string[] = []
  page.on('dialog', d => {
    asked.push(d.message())
    void d.dismiss()
  })
  await page.goto(addr('/login'))
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  const ask = () => page.evaluate(() => window.confirm('Leave without saving?\nHarbour 7'))
  await expect
    .poll(async () => {
      expect(await ask()).toBe(false)
      return asked.at(-1)
    })
    .toMatch(/^Quitter sans enregistrer ?\?\nHarbour 7$/)
})

test('SETTINGS: cards that open and close on one page, and the big screens in the side menu', async ({ page }) => {
  addPerson('menu_super', 'super_admin', 'platform')
  // a module of each group, so that each group has its card
  screenSql(`insert into public.modules (code, name, direction, scope, family)
    values ('QIZ', 'Qualified zones', 'INBOUND', 'FOREIGN', 'COMPLIANCE'), ('LCM', 'Landed cost', 'INBOUND', 'FOREIGN', 'COMPLIANCE')
    on conflict (code) do nothing`)
  await signIn(page, 'menu_super')
  await page.goto(addr('/settings?open=order-entry'))
  const menu = page.locator('#byk-side nav')
  const main = page.getByRole('main')
  await expect(main.getByRole('button', { name: 'ENTRY SETTINGS', exact: true })).toBeVisible()
  await openCards(page, 'SALES ORDER ENTRY SETTINGS')
  await expect(main.getByText('MANUAL ENTRY').first()).toBeVisible()
  const pick = main.getByLabel('Organization', { exact: true })
  const own = await pick.inputValue()
  await pick.selectOption({ index: (await pick.locator('option').count()) - 1 })
  if ((await pick.inputValue()) !== own) await page.waitForURL('**' + addr('/settings?company=*'))
  for (const group of ['PROCESS SETTINGS', 'PLATFORM', 'SYSTEM'])
    await menu.getByRole('button', { name: group }).click()
  for (const name of ['WEBSITE', 'APP ICON', 'CHANGE LOG'])
    await expect(menu.getByRole('link', { name: `${name} SETTINGS`, exact: true })).toBeVisible()
  for (const name of [
    /ACCOUNT/,
    /APPEARANCE/,
    /MY MAP SET/,
    /E-MAIL/,
    /WHATSAPP SET/,
    /WECOM SET/,
    /ON \/ OFF/,
    /^ORDER/,
    /^COMPL/,
    / ENTRY/,
  ])
    await expect(menu.getByRole('link', { name })).toHaveCount(0)

  for (const name of [/EXCHANGE RATE/, /SYSTEM SETTINGS/, /SUPER ADMIN/])
    await expect(menu.getByRole('link', { name })).toHaveCount(0)

  // every card is closed at first and opens from its heading; the three mail screens come with it
  await menu.getByRole('link', { name: 'ALL SETTINGS' }).click()
  await page.waitForURL('**' + addr('/settings'))
  await openCards(
    page,
    'MY ACCOUNT SETTINGS',
    'TIME ZONE SETTINGS',
    'APPEARANCE SETTINGS',
    'MY MAP SETTINGS',
    'SHIPMENT STATUS SETTINGS',
  )
  await expect(main.getByRole('switch', { name: 'ROUTES' })).toHaveAttribute('aria-checked', 'true')
  await openCards(page, 'COMMUNICATION SETTINGS', 'E-MAIL SETTINGS', 'WHATSAPP SETTINGS', 'WECOM SETTINGS')
  for (const part of [/^GOOGLE SIGN-IN/, /^MY EMAIL/, /^HOW IT WORKS/, /^WECOM CONNECTION/])
    await expect(main.getByText(part)).toBeVisible()
  await openCards(page, 'USER MODULE SETTINGS')
  await openCards(page, 'DOCUMENT SETTINGS', 'ENTRY SETTINGS', 'MODULE SETTINGS', 'CUSTOMS MODULES')
  await openCards(page, 'SALES ORDER ENTRY SETTINGS', 'PURCHASE ORDER ENTRY SETTINGS')
  await openCards(page, 'GOODS & SERVICES ENTRY SETTINGS', 'BILL OF MATERIAL ENTRY SETTINGS')
  await openCards(page, 'EXTERNAL ORGANIZATION ENTRY SETTINGS', 'LOCATIONS & SITES ENTRY SETTINGS')
  await openCards(
    page,
    'COMPANY PROFILE',
    'LOGISTICS MODULES',
    'COMPLIANCE MODULES',
    'FINANCE MODULES',
    'EXCHANGE RATE ENTRY SETTINGS',
    'SYSTEM SETTINGS',
    'DEMO ORGANIZATIONS',
    'SUPER ADMIN SETTINGS',
  )
  await expect(main.getByText(/^PLATFORM-WIDE SETTINGS/)).toBeVisible()
  await expect(main.locator('button[aria-controls][aria-expanded="false"]')).toHaveCount(0)

  // an address opens the page at its card, with what came along
  await page.goto(addr('/settings?open=e-mail&oauth_error=Refused#fn-1'))
  await expect(page.getByText('Refused').first()).toBeVisible()
  await expect(main.getByText(/^MY EMAIL/)).toBeVisible()
  await expect(main.getByRole('button', { name: 'MY ACCOUNT SETTINGS' })).toHaveAttribute('aria-expanded', 'false')
})

test('my account settings: a tick hides a card for this person only, and the page of the documents opens from its card', async ({
  page,
}) => {
  await signIn(page, 'other_manager')
  const main = page.getByRole('main')
  const tick = (name: string) => main.getByRole('switch', { name, exact: true })
  const card = (name: string) => main.getByRole('button', { name, exact: true })
  await page.goto(addr('/settings'))
  await openCards(page, 'MY ACCOUNT SETTINGS')
  for (const name of ['TIME ZONE', 'APPEARANCE', 'USER MODULE', 'DOCUMENT'])
    await expect(card(`${name} SETTINGS`)).toBeVisible()
  await tick('Appearance').click()
  await expect(card('APPEARANCE SETTINGS')).toHaveCount(0)
  await expect(card('TIME ZONE SETTINGS')).toBeVisible()
  await page.reload()
  await openCards(page, 'MY ACCOUNT SETTINGS')
  await expect(tick('Appearance')).toHaveAttribute('aria-checked', 'false')
  await expect(card('APPEARANCE SETTINGS')).toHaveCount(0)
  await tick('Appearance').click()
  await expect(card('APPEARANCE SETTINGS')).toBeVisible()

  // no line in the menu: the card leads to the page, and the page back to the card
  await expect(page.locator('#byk-side').getByText('DOCUMENT SETTINGS', { exact: true })).toHaveCount(0)
  await openCards(page, 'DOCUMENT SETTINGS')
  await main.getByRole('link', { name: 'OPEN DOCUMENT SETTINGS' }).click()
  await page.waitForURL('**/settings/all-settings/document-settings')
  await expect(main.getByLabel('Organization name')).toBeVisible()
  await main.getByRole('link', { name: 'ALL SETTINGS' }).click()
  await expect(card('DOCUMENT SETTINGS')).toHaveAttribute('aria-expanded', 'true')
})

test('settings of every organization: the Portal Super Admin sees each card and picks whose they are', async ({
  page,
}) => {
  addPerson('settings_super', 'super_admin', 'platform')
  await signIn(page, 'settings_super')
  await page.goto(addr('/settings'))
  const main = page.getByRole('main')
  const pick = main.getByLabel('Organization', { exact: true })
  const flip = (name: string) => main.getByRole('switch', { name, exact: true })
  for (const card of ['MY ACCOUNT', 'SYSTEM', 'ENTRY'])
    await expect(main.getByRole('button', { name: `${card} SETTINGS`, exact: true })).toBeVisible()
  // one card for the modules: its groups show when it is open
  await expect(main.getByRole('button', { name: /(LOGISTICS|CUSTOMS|COMPLIANCE|FINANCE) MODULES/ })).toHaveCount(0)
  await openCards(page, 'MODULE SETTINGS')
  await expect(main.getByRole('button', { name: /(LOGISTICS|CUSTOMS) MODULES/ })).toHaveCount(2)
  await openCards(page, 'MY ACCOUNT SETTINGS', 'DOCUMENT SETTINGS', 'COMMUNICATION SETTINGS')
  await expect(flip('DOCUMENT SETTINGS')).toBeVisible()

  const names = await pick.locator('option').allTextContents()
  const own = await pick.inputValue()
  const other =
    names[
      await pick.locator('option').evaluateAll((o, v) => o.findIndex(x => (x as HTMLOptionElement).value !== v), own)
    ]
  await pick.selectOption({ label: other })
  await page.waitForURL('**' + addr('/settings?company=*'))
  await flip('WhatsApp').click()
  await expect(flip('WhatsApp')).toHaveAttribute('aria-checked', 'false')
  await page.reload()
  await expect(pick.locator('option:checked')).toHaveText(other)
  await openCards(page, 'COMMUNICATION SETTINGS')
  await expect(flip('WhatsApp')).toHaveAttribute('aria-checked', 'false')
  await pick.selectOption(own)
  await expect(flip('WhatsApp')).toHaveAttribute('aria-checked', 'true')
  await pick.selectOption({ label: other })
  await expect(flip('WhatsApp')).toHaveAttribute('aria-checked', 'false')
  await flip('WhatsApp').click()
  await expect(flip('WhatsApp')).toHaveAttribute('aria-checked', 'true')
})

test('TRY A DEMO: a visitor comes in as the Logistics Manager and edits, a portal admin puts it back', async ({
  page,
  browser,
}) => {
  const entry = () =>
    screenSql(`select coalesce(jsonb_agg(to_jsonb(s)), '[]') from public.organization_order_settings s
      where s.organization_id = (select tenant_id from public.users where username = 'delta_manager')`)
  const before = entry()
  addPerson('demo_clerk', 'stakeholder_user', 'delta_manager')
  screenSql(`insert into core.org_role_type (code, label_en, role_group) values ('LSP', 'Logistics service provider', 'SERVICE') on conflict do nothing;
    select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text, false),
    set_config('request.jwt.claim.sub', id::text, false) from public.users where username = 'delta_manager';
    select public.fn_request_stakeholder('Demo Carrier', '199999993', 'EG', 'FREIGHT_3PL')`)
  screenSql(`select core.fn_demo_offer((select id from public.users where username = 'delta_manager'))`)
  // a shipment the logistics provider drives
  const driven = 'DEMO-DRIVEN'
  screenSql(`insert into public.shipments (tenant_id, template_id, module_id, reference, lsp_trucker_id)
    select (select tenant_id from public.users where username = 'delta_manager'), s.template_id, s.module_id, '${driven}',
      (select organization_id from core.organizations where legal_name_en = 'Demo Carrier') from public.shipments s limit 1`)
  const name = screenSql(`select name from public.fn_demo_list()`)
  await page.goto(addr('/login'))
  const choice = page.getByRole('button', { name, exact: true })
  await press(page.getByRole('button', { name: 'Try a demo' }), choice)
  // the app opens the start page by itself: the next page is asked for when that is done
  const quiet = requestsQuiet(page)
  await choice.click()
  await page.waitForURL(u => !/^\/(login|start)/.test(u.pathname))
  await quiet()
  // two-step sign-in is not asked of a visitor
  expect(new URL(page.url()).pathname).not.toBe(addr('/security'))
  await page.goto(addr('/settings'))
  await openCards(page, 'ENTRY SETTINGS', 'SALES ORDER ENTRY SETTINGS')
  const main = page.getByRole('main')
  await expect(main.getByRole('button', { name: 'DEMO ORGANIZATIONS' })).toHaveCount(0)
  await main.getByRole('switch', { name: 'MANUAL ENTRY', exact: true }).first().click()
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('Order entry settings saved')).toBeVisible()
  expect(entry()).not.toBe(before)
  // on behalf of a logistics provider, as its External Admin, and as an internal user
  const actAs = async (kind: string) => {
    await openBlock(page, 'person')
    await page
      .getByRole('button', { name: /^ACT AS/ })
      .first()
      .click()
    await page.getByRole('dialog').getByRole('button', { name: kind, exact: true }).click()
  }
  await actAs('LOGISTICS PROVIDER')
  await expect(page.getByPlaceholder('Search logistics provider name or code')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'ACT AS', exact: true }).click()
  await expect(page.getByText('LOGISTICS PROVIDER PORTAL')).toBeVisible()
  await expect(page.getByRole('region', { name: 'SHIPMENTS' })).toContainText(driven)
  await page.getByRole('button', { name: 'STOP · BACK TO MY PAGE' }).click()
  await expect(page.getByText('LOGISTICS PROVIDER PORTAL')).toBeHidden()
  await actAs('LOGISTICS PROVIDER')
  await page.getByRole('dialog').getByRole('button', { name: 'AS EXTERNAL ADMIN' }).click()
  const bar = page.locator('.byk-actbar')
  await expect(bar).toContainText(/Demo Carrier/i)
  await page.goto(addr('/portal'))
  await page.getByRole('main').getByRole('link', { name: driven, exact: true }).click()
  await page.getByRole('main').getByRole('button', { name: 'Expand' }).click()
  await expect(page.getByText('COMMON MILESTONES', { exact: true })).toBeVisible()
  await bar.getByRole('button', { name: /^STOP/ }).click()
  await expect(bar).toBeHidden()
  await actAs('INTERNAL USER')
  await page.getByRole('dialog').getByRole('button', { name: 'ACT AS', exact: true }).first().click()
  await expect(bar).toContainText(/internal user.*delta mills/i)
  await bar.getByRole('button', { name: /^STOP/ }).click()
  await expect(bar).toBeHidden()
  const refused = await page.evaluate(() => fetch('/api/email/send', { method: 'POST' }).then(r => r.status))
  expect(refused).toBe(403)

  const admin = await browser.newPage()
  await signIn(admin, 'platform')
  await admin.goto(addr('/settings'))
  await openCards(admin, 'DEMO ORGANIZATIONS')
  await admin.getByRole('button', { name: 'RESET DEMO', exact: true }).click()
  await admin.getByRole('button', { name: 'YES, RESET THE DEMO' }).click()
  await expect(admin.getByText('The demo is back at its starting point.')).toBeVisible()
  expect(entry()).toBe(before)
  await admin.close()
  screenSql(`select core.fn_demo_offer((select id from public.users where username = 'delta_manager'), false)`)
})

test('order entry, compliance modules: a refusal is told, one way of entering stays on, and the orders page follows', async ({
  page,
}) => {
  await signIn(page, 'other_manager')
  await page.goto(addr('/settings'))
  await openCards(page, 'ENTRY SETTINGS', 'PURCHASE ORDER ENTRY SETTINGS', 'MODULE SETTINGS', 'CUSTOMS MODULES')
  const main = page.getByRole('main')
  const flip = (name: string) => main.getByRole('switch', { name, exact: true })
  const save = main.getByRole('button', { name: 'SAVE', exact: true })
  await flip('READ FROM A SOURCE').first().click()
  await flip('MANUAL ENTRY').first().click()
  await expect(page.getByText('At least one way of entering orders must stay on')).toBeVisible()
  await expect(flip('MANUAL ENTRY').first()).toHaveAttribute('aria-checked', 'true')
  await page.route('**/rpc/fn_order_entry_save*', r => r.fulfill({ status: 400, json: { message: 'Not now' } }))
  await save.click()
  await expect(page.getByText('Not now')).toBeVisible()
  await page.unroute('**/rpc/fn_order_entry_save*')
  await save.click()
  await expect(page.getByText('Order entry settings saved')).toBeVisible()
  await expect(save).toBeDisabled()

  // the card closes from its header, with the keyboard too, and stays closed
  const header = main.getByRole('button', { name: 'PURCHASE ORDER ENTRY SETTINGS' })
  await header.click()
  await expect(save).toBeHidden()
  await page.reload()
  await openCards(page, 'ENTRY SETTINGS')
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await header.press('Enter')
  await expect(save).toBeVisible()

  // customs first, then what is built on it
  await openCards(page, 'MODULE SETTINGS', 'CUSTOMS MODULES')
  const customs = flip('Customs')
  await expect(customs).toBeVisible()
  if ((await customs.getAttribute('aria-checked')) === 'true') {
    await customs.click()
    await expect(customs).toHaveAttribute('aria-checked', 'false')
  }
  await page.route('**/rpc/fn_module_save*', r => r.fulfill({ status: 400, json: { message: 'Not today' } }))
  await customs.click()
  await expect(page.getByText('Not today')).toBeVisible()
  await expect(customs).toHaveAttribute('aria-checked', 'false')
  await page.unroute('**/rpc/fn_module_save*')
  await customs.click()
  await expect(customs).toHaveAttribute('aria-checked', 'true')

  await page.goto(addr('/orders/purchase'))
  await expect(
    page.getByText('Purchase orders are entered by hand only. Uploading is switched off in Settings.'),
  ).toBeVisible()
})

test('goods, bills of material, external organizations and locations: read from a source, uploaded with a filled form', async ({
  page,
}) => {
  partnerRights()
  locationList()
  screenSql(`insert into public.organization_columns (tenant_id, target, col_key, label, col_type, options)
    select tenant_id, 'ITM', 'X_USED_IN', 'Used in', 'lookup', '{"table": "ITM"}' from public.users where username = 'other_manager'`)
  await signIn(page, 'other_manager')
  await page.goto(addr('/settings'))
  const main = page.getByRole('main')
  await openCards(page, 'ENTRY SETTINGS')
  for (const title of [
    'GOODS & SERVICES ENTRY SETTINGS',
    'BILL OF MATERIAL ENTRY SETTINGS',
    'EXTERNAL ORGANIZATION ENTRY SETTINGS',
    'LOCATIONS & SITES ENTRY SETTINGS',
  ]) {
    await openCards(page, title)
    const card = main.locator('section section').filter({ has: page.getByRole('button', { name: title }) })
    await card.getByRole('switch', { name: 'MANUAL ENTRY' }).click()
    await card.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(card.getByRole('button', { name: 'SAVE', exact: true })).toBeDisabled()
  }
  /** Uploads these lines in the window of the open screen */
  const upload = async (result: string, ...lines: string[]) => {
    await main.getByRole('button', { name: 'UPLOAD', exact: true }).click()
    const drawer = page.getByRole('dialog')
    const form = page.waitForEvent('download')
    await drawer.getByRole('button', { name: 'DOWNLOAD FORM' }).click()
    expect((await form).suggestedFilename()).toMatch(/_Form\.xlsx$/)
    await drawer
      .locator('input[type=file]')
      .setInputFiles({ name: 'filled.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) })
    if (lines[0].startsWith('Made')) await drawer.getByLabel(/^Approve them at once/).check()
    await drawer.getByRole('button', { name: 'UPLOAD', exact: true }).click()
    await expect(drawer.getByRole('status')).toHaveText(result)
    if (lines[0].endsWith('Used in'))
      await expect(drawer.getByText(/^Column Used in: NOPE is not in the list/)).toBeVisible()
    await drawer.getByRole('button', { name: 'CLOSE', exact: true }).last().click()
  }

  await page.goto(addr('/admin/goods&services'))
  await expect(main.getByText(/^Goods & services are read from a source only/)).toBeVisible()
  await expect(main.getByRole('button', { name: /NEW GOODS/ })).toHaveCount(0)
  await upload(
    '2 added2 not uploaded',
    'Goods/Service Code,Description,Made In-house,Used in',
    'UP-1,Bread,Y,',
    'UP-2,Flour,,',
    'UP-3,,,',
    'UP-4,Yeast,,NOPE',
  )
  await main.getByRole('button', { name: 'EXPAND' }).first().click()
  await main.getByText('UP-1', { exact: true }).click()
  await expect(page.getByRole('dialog').getByText(/^Goods & services are read from a source only/)).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'SAVE' })).toHaveCount(0)

  await page.goto(addr('/admin/goods&services/recipes'))
  await expect(main.getByText(/^Bills of material are read from a source only/)).toBeVisible()
  await expect(main.getByRole('button', { name: /NEW BILL/ })).toHaveCount(0)
  await upload('1 approved', 'Made Goods Code,Component Code,Quantity', 'UP-1,UP-2,0.7')
  await main.getByRole('button', { name: 'EXPAND' }).first().click()
  await main.getByText('UP-1', { exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'RETIRE' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'NEW VERSION', exact: true })).toHaveCount(0)

  await page.goto(addr('/external-organizations'))
  await expect(main.getByText(/^External organizations are read from a source only/)).toBeVisible()
  await expect(main.getByRole('button', { name: /^Add external/ })).toHaveCount(0)
  await upload('1 added', 'Legal Name,Country,Tax ID,Roles', 'Uploaded Mill,EG,100000881,Vendor')
  await main.getByText('Uploaded Mill').first().click()
  await expect(page.getByRole('dialog').getByText(/^External organizations are read from a source only/)).toBeVisible()

  await page.goto(addr('/admin/locations'))
  await expect(main.getByText('LOCATIONS & SITES', { exact: true }).first()).toBeVisible()
  await expect(main.getByText(/^Locations & sites are read from a source only/)).toBeVisible()
  await expect(main.getByRole('button', { name: '+ ROW' })).toHaveCount(0)
  await upload('1 added', 'LOC_CODE,LOC_NAME', 'UP-GATE,Uploaded gate')
  await expect(main.getByText('UP-GATE').first()).toBeVisible()
  screenSql(
    `update public.organization_order_settings set item_mode = 'BOTH', bom_mode = 'BOTH', ext_mode = 'BOTH', loc_mode = 'BOTH'`,
  )
})

test('a site without a place: it is listed, a new location is made for it, and it leaves the list', async ({
  page,
}) => {
  locationList()
  screenSql(`insert into core.org_locations (org_uid, name_ar, name_en, country_code)
    select o.org_uid, 'Nowhere store', 'Nowhere store', 'EG' from core.organizations o where o.organization_id = t.id('NILE')`)
  await signIn(page, 'manager')
  await page.goto(addr('/admin/locations'))
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  await main.getByText('SITES WITHOUT A PLACE').click()
  await main.getByPlaceholder('Search organization, site or city').fill('nowhere st')
  await expect(main.locator('tbody tr', { hasText: 'Nowhere store' })).toHaveCount(1)
  await main.getByRole('button', { name: 'CHOOSE PLACE' }).first().click()
  await expect(form.getByRole('button', { name: 'SAVE', exact: true })).toBeDisabled()
  await form.getByRole('button', { name: '+ NEW LOCATION' }).click()
  const fill = (label: string, value: string) => form.getByLabel(label, { exact: false }).first().fill(value)
  await fill('LOCATION CODE', 'some-1')
  await fill('NAME', 'Somewhere yard')
  await fill('CITY', 'Somewhere')
  await fill('LATITUDE', '30')
  await form.getByRole('button', { name: 'ADD LOCATION' }).click()
  await expect(form.getByText('Give both latitude and longitude, or neither')).toBeVisible()
  await fill('LONGITUDE', '31')
  await form.getByRole('button', { name: 'ADD LOCATION' }).click()
  await expect(form.getByText('SOME-1 · Somewhere yard')).toBeVisible()
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(main.getByText('Nowhere store')).toHaveCount(0)
  expect(screenSql(`select place_loc from core.org_locations where name_en = 'Nowhere store'`)).toBe('SOME-1')
})

test('registration: an address that is none, no mail service, a refusal, and the link that was sent', async ({
  page,
}) => {
  let answer: object = { ok: false, code: 'mail_off' }
  await page.route('**/api/account/signup', r =>
    r.fulfill({ status: 'ok' in answer && answer.ok ? 200 : 400, json: answer }),
  )
  await page.route('**/auth/v1/authorize*', r => r.fulfill({ body: 'the page of the provider' }))
  await page.goto(addr('/signup'))
  const email = page.locator('input[type="email"]')
  const send = page.locator('button[type="submit"]')
  await email.fill('mona@portal.bykonsol.com')
  await send.click()
  await expect(page.getByText('Enter your work email, for example you@company.com')).toBeVisible()
  await email.fill('mona@nile.example')
  await send.click()
  await expect(page.getByText('Enter your work email, for example you@company.com')).toHaveCount(0)
  answer = { ok: false, error: 'Too many registrations today' }
  await send.click()
  await expect(page.getByText('Too many registrations today')).toBeVisible()
  answer = { ok: true }
  await send.click()
  await expect(page.getByText('Check your email')).toBeVisible()
  await expect(page.getByText('mona@nile.example')).toBeVisible()
  await page.getByRole('button', { name: 'Use another email' }).click()
  await expect(email).toHaveValue('mona@nile.example')

  const left = page.waitForRequest(r => r.url().includes('/auth/v1/authorize'))
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  expect((await left).url()).toMatch(/provider=google.*prompt=select_account/)
})

test('the assistant of the website: answers, what it may not answer, and a lost connection', async ({ page }) => {
  // the language was chosen in this tab before
  await page.addInitScript(() => sessionStorage.setItem('byk_gate_tab', '1'))
  await page.context().addCookies(
    ['byk_lang en', 'byk_gate 1'].map(c => {
      const [name, value] = c.split(' ')
      return { name, value, domain: 'localhost', path: '/' }
    }),
  )
  const ASK = /^Ask (about MyLogistics|Nile)$/ // another test changes this name
  const asked: { q: string; session: string; history: { role: string; content: string }[] }[] = []
  await page.route('**/api/assistant', r => {
    const body = r.request().postDataJSON()
    asked.push(body)
    if (body.q === 'lost?') return r.abort()
    if (body.q === 'off topic?')
      return r.fulfill({ json: { reply: 'I only talk about MyLogistics.', verdict: 'off_topic' } })
    return r.fulfill({ json: { reply: 'It plans shipments.', verdict: 'answer' } })
  })
  await page.goto(addr('/'))
  await page.getByRole('button', { name: ASK }).click()
  const box = page.getByRole('dialog', { name: ASK })
  const question = box.getByLabel('Your question')
  await expect(question).toBeFocused()
  await expect(box.getByRole('button', { name: 'Send' })).toBeDisabled()
  await question.fill('off topic?')
  await question.press('Enter')
  await expect(box.getByText('I only talk about MyLogistics.')).toBeVisible()
  await question.fill('What does it do?')
  await box.getByRole('button', { name: 'Send' }).click()
  await expect(box.getByText('It plans shipments.')).toBeVisible()
  await question.fill('lost?')
  await question.press('Enter')
  await expect(box.getByText(/could not be reached/)).toBeVisible()
  // the conversation goes along, without the refusals
  expect(asked[2].history.map(m => m.content)).toEqual(['off topic?', 'What does it do?', 'It plans shipments.'])
  expect(new Set(asked.map(a => a.session)).size).toBe(1)
  await box.getByRole('button', { name: 'Close' }).click()
  await expect(box).toHaveCount(0)
})

test('the functions of an organization are added, renamed and deleted, and a refusal keeps the window', async ({
  page,
}) => {
  await signIn(page, 'platform')
  await page.goto(addr('/platform/organizations'))
  await page.getByRole('button', { name: 'EXPAND', exact: true }).click()
  await page.getByRole('button', { name: /Other Trading/ }).click()
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  await main.getByText(/^PEOPLE · \d/).click()
  const add = main.getByRole('button', { name: '+ NEW FUNCTION' })
  await main.getByText(/^FUNCTIONS · \d/).click()
  await add.click()
  const name = drawer.getByPlaceholder('e.g. Foreign Inbound')
  await name.fill('Night desk')
  await page.route('**/rpc/fn_function_save*', r => r.fulfill({ status: 400, json: { message: 'Not now' } }))
  await name.press('Enter')
  await expect(page.getByText('Not now')).toBeVisible()
  await expect(name).toHaveValue('Night desk')
  await page.unroute('**/rpc/fn_function_save*')
  await name.press('Enter')
  await expect(page.getByText('Function added')).toBeVisible()
  const row = main
    .locator('div')
    .filter({ hasText: 'Night desk' })
    .filter({ has: page.getByRole('button', { name: 'RENAME', exact: true }) })
    .last()
  const press = (button: string) => row.getByRole('button', { name: button, exact: true }).click()
  await press('RENAME')
  await name.fill('Day desk')
  await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('Function renamed')).toBeVisible()
  const day = main
    .locator('div')
    .filter({ hasText: 'Day desk' })
    .filter({ has: page.getByRole('button', { name: 'RENAME', exact: true }) })
    .last()
  await day.getByRole('button', { name: 'DELETE', exact: true }).click()
  await expect(drawer.getByText(/Nobody holds this function/)).toBeVisible()
  await drawer.getByRole('button', { name: 'CANCEL' }).click()
  await day.getByRole('button', { name: 'DELETE', exact: true }).click()
  await drawer.getByRole('button', { name: 'DELETE', exact: true }).click()
  await expect(page.getByText('Function deleted')).toBeVisible()
  await expect(main.getByText('Day desk', { exact: true })).toHaveCount(0)
})

test('a goods/service type is added, changed and removed', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/admin/goods&services/recipes'))
  const drawer = page.getByRole('dialog')
  await page.getByRole('button', { name: 'GOODS & SERVICES TYPES' }).click()
  await page.getByRole('button', { name: '+ NEW TYPE' }).click()
  const save = drawer.getByRole('button', { name: 'SAVE', exact: true })
  await drawer.getByLabel('TYPE CODE').fill('half made!')
  await expect(drawer.getByLabel('TYPE CODE')).toHaveValue('HALFMADE')
  await expect(save).toBeDisabled()
  await drawer.getByLabel(/^NAME/).fill('Half made')
  await drawer.getByLabel('CODE PREFIX').fill('hm-')
  await drawer.getByLabel('KEPT IN STOCK').uncheck()
  await save.click()
  await expect(page.getByText('Goods/service type added')).toBeVisible()
  const type = () =>
    screenSql(
      `select t.number_prefix || ' ' || t.is_stocked || ' ' || t.name_en from goods_services.goods_services_type t where t.type_code = 'HALFMADE'`,
    )
  expect(type()).toBe('HM- false Half made')
  await page.getByRole('row', { name: /HALFMADE/ }).click()
  await drawer.getByLabel('KEPT IN STOCK').check()
  await save.click()
  await expect(page.getByText('Goods/service type saved')).toBeVisible()
  expect(type()).toBe('HM- true Half made')
  page.on('dialog', d => d.accept())
  await page.getByRole('row', { name: /HALFMADE/ }).click()
  await drawer.getByRole('button', { name: /^(REMOVE|DELETE)$/ }).click()
  await expect(page.getByText('Goods/service type removed')).toBeVisible()
  await expect(page.getByRole('row', { name: /HALFMADE/ })).toHaveCount(0)
})

test('the phone view of the Super Admin: other phones, turned, reloaded, and gone with ESC', async ({ page }) => {
  addPerson('phone_viewer', 'super_admin', 'platform')
  await signIn(page, 'phone_viewer')
  await page.goto(addr('/profile'))
  const open = page.getByRole('button', { name: 'Mobile view' })
  await open.click()
  const press = (name: string | RegExp) => page.getByRole('button', { name }).click()
  const size = page.getByText(/^\d+ × \d+/)
  const inside = page.frameLocator('iframe')
  await expect(size).toContainText('393 × 852')
  await expect(inside.getByText('RECOVERY E-MAIL')).toBeAttached()
  await press('Galaxy S')
  await expect(size).toContainText('360 × 780')
  await press(/ROTATE/)
  await expect(size).toContainText('780 × 360')
  await press('ACTUAL SIZE')
  await expect(size).not.toContainText('%')
  await inside.locator('body').evaluate(() => window.location.assign('/security'))
  await expect.poll(() => page.frames().at(-1)?.url()).toContain('/security')
  await press(/RELOAD/)
  await expect(page.locator('iframe')).toHaveAttribute('src', /\/security/)
  await page.keyboard.press('Escape')
  await expect(size).toHaveCount(0)
  await open.click()
  await expect(page.locator('iframe')).toHaveAttribute('src', /\/my-profile/)
  await press(/EXIT MOBILE VIEW/)
  await expect(open).toBeVisible()
})

test('a button of the website leads to the sign-in, an e-mail, a section or another page', async ({ page }) => {
  addPerson('link_designer', 'super_admin', 'platform')
  await signIn(page, 'link_designer')
  await page.goto(addr('/platform/website'))
  const land = page.locator('.byk-land')
  const ask = page.getByRole('dialog', { name: 'Edit button' })
  const draft = () => page.evaluate(() => localStorage.getItem('byk-landing-draft') || '')
  const apply = ask.getByRole('button', { name: 'Apply' })
  const text = ask.getByLabel('Button text')
  await press(land.getByRole('button', { name: 'Request a Demo' }).last(), text)
  await expect(text).toBeFocused()
  await text.fill(' ')
  await expect(apply).toBeDisabled()
  await text.fill('See more')
  await ask.getByLabel('Another web page').check()
  await expect(apply).toBeDisabled()
  await ask.getByLabel('Web address').fill('https://news.example/today')
  await apply.click()
  await expect(ask).toHaveCount(0)
  await expect.poll(draft).toContain('https://news.example/today')

  await land.getByRole('button', { name: 'See more' }).click()
  await expect(ask.getByLabel('Web address')).toHaveValue('https://news.example/today')
  await ask.getByLabel('A section of this page').check()
  await ask.getByLabel('Section', { exact: true }).selectOption('platform')
  await text.press('Enter')
  await expect.poll(draft).toContain('"#platform"')
  await expect.poll(draft).not.toContain('https://news.example/today')

  await land.getByRole('button', { name: 'See more' }).click()
  await ask.getByLabel(/A demo-request/).check()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toHaveCount(0)
  await page.evaluate(() => localStorage.removeItem('byk-landing-draft'))
})

test('the start page of each role is chosen, undone, refused and saved', async ({ page }) => {
  addPerson('menu_maker', 'super_admin', 'platform')
  await signIn(page, 'menu_maker')
  // the choice would count for everybody in these tests: the database only answers here
  let refused = true
  const saved: { scope: string; href: string }[][] = []
  await page.route('**/rpc/fn_nav_start_get*', r => r.fulfill({ json: saved.at(-1) || [] }))
  await page.route('**/rpc/fn_nav_start_save*', r => {
    if (refused) return r.fulfill({ status: 400, json: { message: 'Not now' } })
    saved.push(r.request().postDataJSON().p_rows)
    return r.fulfill({ json: null })
  })
  await page.goto(addr('/platform/menu'))
  await page.getByRole('button', { name: 'EXPAND', exact: true }).last().click()
  const everyone = page.locator('select').filter({ hasText: 'Usual start page' })
  const save = page.getByRole('button', { name: 'SAVE START PAGES' })
  await expect(save).toBeDisabled()
  await everyone.selectOption({ label: 'CUSTOMS' })
  await page.getByRole('button', { name: 'UNDO CHANGES' }).last().click()
  await expect(everyone).toHaveValue('')
  await everyone.selectOption({ label: 'CUSTOMS' })
  await save.click()
  await expect(page.getByText('Not now')).toBeVisible()
  await expect(everyone).toHaveValue('/customs')
  refused = false
  await save.click()
  await expect(page.getByText('Start pages saved. They apply from the next sign-in.')).toBeVisible()
  expect(saved).toEqual([[{ scope: '*', href: '/customs' }]])
  await expect(save).toBeDisabled()
})

test('an invoice of a sale with every field, and the lines are counted', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/customs'))
  await page.getByRole('button', { name: /^COMMERCIAL INVOICES/ }).click()
  const form = page.getByRole('dialog')
  await page.getByRole('button', { name: '+ NEW INVOICE' }).click()
  await form.getByLabel(/^TYPE/).selectOption('SALE')
  await form.getByPlaceholder('Type 2 letters of the name').fill('Delta')
  await form.getByText(/^Delta Mills · /).click()
  await form.getByLabel('INVOICE NO').fill('SALE-FULL')
  await form.getByLabel('INVOICE DATE').fill('2026-12-01')
  await form.getByLabel('CURRENCY').fill('usd')
  await form.getByLabel('INCOTERM').selectOption('FCS')
  await form.getByLabel('REMARK').fill('Second part follows')
  const cells = form.locator('tbody tr').first().locator('input')
  for (const [n, text] of [
    ...[
      [0, 'YARN'],
      [1, 'Cotton yarn'],
      [3, 'egypt'],
      [4, '10'],
      [5, 'kgm'],
      [6, '2.5'],
      [8, '9'],
      [9, '10'],
    ],
  ] as [number, string][])
    await cells.nth(n).fill(text)
  await form.getByRole('button', { name: '+ ADD LINE' }).click()
  await expect(form.locator('tbody tr')).toHaveCount(2)
  await form.locator('tbody tr').last().getByRole('button').last().click()
  await expect(form.locator('tbody tr')).toHaveCount(1)
  // a code that is not on the list is refused in words that help
  await form.getByRole('button', { name: 'SAVE' }).click()
  await expect(page.getByText(/This goods\/service code is not on the GOODS & SERVICES page/)).toBeVisible()
  await cells.nth(0).fill('')
  await form.getByRole('button', { name: 'SAVE' }).click()
  await expect(page.getByText('✓ Saved')).toBeVisible()
  const kept = (what: string) =>
    screenSql(`select ${what} from ops.commercial_invoice i join ops.commercial_invoice_line l on l.invoice_id = i.id
      where i.invoice_no = 'SALE-FULL'`)
  expect(
    kept(`concat_ws(' ', i.direction, i.currency, i.incoterm, l.origin_country, l.uom, l.quantity * l.unit_price)`),
  ).toMatch(/^SALE USD FCS EG KGM 25/)
})

/** The rows of a list that hold these words */
const rowOf = (page: Page, words: string) => page.getByRole('main').getByRole('row').filter({ hasText: words })

test('a manager who is away lets a colleague approve, and takes the right back', async ({ page, browser }) => {
  addPerson('ho_stand_in', 'stakeholder_user', 'warehouse')
  const colleague = await (await browser.newContext()).newPage()
  await signIn(colleague, 'ho_stand_in')
  await colleague.goto(addr('/approvals'))
  await expect(colleague.getByText('You see approvals here when a manager lets you approve')).toBeVisible()

  await signIn(page, 'manager')
  await page.goto(addr('/approvals'))
  await page.getByRole('button', { name: 'DURING AN ABSENCE' }).click()
  await page.getByRole('button', { name: '+ HAND OVER' }).click()
  const form = page.getByRole('dialog')
  // of the person who looks, unless another manager is chosen
  await expect(form.getByLabel(/^WHO IS AWAY/)).not.toHaveValue('')
  await form.getByLabel(/^WHO APPROVES/).selectOption({ label: 'ho_stand_in' })
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(form).toBeVisible()
  await form.getByLabel(/^LAST DAY/).fill(dayIn(5))
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(form).toHaveCount(0)
  const given = rowOf(page, 'ho_stand_in')
  await expect(given).toContainText('Counts now')

  await colleague.reload()
  await expect(colleague.getByText('You approve for')).toBeVisible()
  await given.getByRole('button', { name: 'END NOW' }).click()
  await expect(given).toContainText('Ended early')
  await colleague.reload()
  await expect(colleague.getByText('You approve for')).toHaveCount(0)
})

test('a contract says what was promised: a service level is kept with it and read again', async ({ page }) => {
  await signIn(page, 'manager')
  await page.goto(addr('/contracts'))
  const form = page.getByRole('dialog')
  await press(page.getByRole('button', { name: '+ NEW CONTRACT' }), form)
  await form.getByLabel('KIND').selectOption('BRKR')
  await form.getByLabel('WITH*').fill('Screen Broker')
  await form.getByLabel('FIRST DAY*').fill('2026-01-01')
  await form.getByRole('button', { name: '+ ADD SERVICE LEVEL' }).click()
  await form.getByLabel(/^AT MOST DAYS/).fill('4')
  await form.getByLabel('FOR % OF THE SHIPMENTS').fill('90')
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(rowOf(page, 'Screen Broker')).toContainText('Days from declaration to release')
  await expect(rowOf(page, 'Screen Broker')).toContainText('≤ 4 · 90 %')
  await expect(rowOf(page, 'Screen Broker')).toContainText('Nothing to compare yet')
})

test('a link opened while signed out opens after the sign-in, once, and never another site', async ({ page }) => {
  addPerson('single_reader', 'stakeholder_user', 'manager')
  await page.goto(addr('/profile?from=mail'))
  await page.waitForURL(u => u.pathname === '/login')
  await page.locator('input[autocomplete="username"]').fill('single_reader')
  await page.locator('input[type="password"]').fill('screen-test')
  await page.locator('button[type="submit"]').first().click()
  await page.waitForURL(u => u.pathname === addr('/profile') && u.search === '?from=mail')
  await expect(page.getByRole('heading', { name: 'MY PROFILE' }).first()).toBeVisible()
  const cookies = async () => (await page.context().cookies()).map(c => c.name)
  expect(await cookies()).not.toContain('byk_wanted')
  // somebody else wrote the address of another site into the cookie: it is not followed
  const url = new URL(page.url()).origin
  await page.context().addCookies([{ name: 'byk_wanted', value: encodeURIComponent('//example.com/x'), url }])
  await page.waitForLoadState('networkidle')
  await page.goto(addr('/start'))
  expect(new URL(page.url()).origin).toBe(url)
})

test('from an approved order to Finance: every step on its own page, by the people whose work it is', async ({
  browser,
  page,
}) => {
  test.setTimeout(240_000)
  const no = `W${Date.now() % 1000000}`
  // what stands ready: the goods, a director who checks, two people of Finance, and how the duty is booked
  screenSql(`select t.class('${no}', 'RAW');
    insert into public.modules (code, name, direction, scope, family)
      select 'LCM', 'Landed cost', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules where code::text = 'LCM');
    select t.as_person('manager');
    select public.fn_module_save('CST', true), public.fn_module_save('LCM', true);
    select public.fn_obl_treatment_save('{"component": "DUTY", "regime": "HOME_USE", "accounting": "COST_OF_GOODS", "recovery": "NO", "basis": "Accounting policy", "account": "1310", "valid_from": "2020-01-01"}')
      where not exists (select 1 from cst.obligation_treatment where component = 'DUTY' and regime = 'HOME_USE')`)
  for (const [who, role] of Object.entries({ flow_judge: 'FINANCE_MANAGER', flow_books: 'FINANCE_ACCOUNTANT' })) {
    addPerson(who, 'stakeholder_user', 'manager')
    screenSql(`insert into ops.work_role_grant (tenant_id, user_id, role_code)
      select tenant_id, id, '${role}' from public.users where username = '${who}'`)
  }
  const as = async (who: string) => {
    const own = who === 'manager' ? page : await (await browser.newContext()).newPage()
    own.setDefaultTimeout(15_000)
    await signIn(own, who)
    const form = own.getByRole('dialog')
    return {
      ...{ page: own, main: own.getByRole('main'), form },
      field: (name: string) => form.getByLabel(new RegExp(`^${name}\\s*\\*?$`)).last(),
      press: (name: string) => form.getByRole('button', { name, exact: true }).last().click(),
    }
  }
  const [clerk, judge, finance] = [await as('manager'), await as('flow_judge'), await as('flow_books')]

  // the order, as the ERP approved it
  inFreeZone('DELTA')
  await clerk.page.goto(addr('/orders/purchase'))
  await clerk.page.getByRole('button', { name: 'NEW PO', exact: true }).click()
  const vendor = clerk.form.getByLabel('External organization', { exact: true })
  const label = clerk.form.locator('#partner-list option[value*="Delta"]').first()
  await expect(label).toHaveCount(1)
  await vendor.fill((await label.getAttribute('value')) ?? '')
  await clerk.field('PURCHASE ORDER NUMBER').fill(no)
  await clerk.field('PURCHASE ORDER DATE').fill(daysAgo(20))
  await clerk.form.getByLabel('Currency', { exact: true }).selectOption('USD')
  await clerk.field('APPROVED ON').fill(daysAgo(19))
  await clerk.field('APPROVED BY').fill('Mona')
  await clerk.field('APPROVAL NUMBER').fill(`ERP-${no}`)
  await clerk.form.getByLabel('Goods/service code').fill(no)
  await clerk.form.getByLabel('Description English').fill('Cotton yarn')
  await clerk.form.getByLabel('UOM').selectOption('KG')
  await clerk.form.getByLabel('Quantity').fill('500')
  await clerk.form.getByLabel('Unit price').fill('2')
  await clerk.press('SAVE PO')
  await expect(clerk.form).toHaveCount(0)

  // an order that was entered is approved: a shipment for its line
  await clerk.page.goto(addr('/orders/purchase?tab=lines'))
  await clerk.main.getByLabel('Search an order, goods or an organization').fill(no)
  await clerk.main
    .getByRole('row')
    .filter({ hasText: `${no} / 1` })
    .getByRole('checkbox')
    .check()
  await clerk.main.getByRole('button', { name: 'START A SHIPMENT' }).click()
  await clerk.page.waitForURL(/shipments\/new\?kind=PO/)
  await expect(clerk.main.getByLabel('QUANTITY')).toHaveValue('500')
  await clerk.main.getByRole('button', { name: 'FIN', exact: true }).click()
  await clerk.main.getByPlaceholder('Brief description of the request').fill(`Yarn ${no}`)
  await clerk.main.locator('button[type="submit"]').click()
  await clerk.page.waitForURL(/shipments\/[0-9a-f-]{36}/)
  // Logistics books it and the order books its freight: the request is a shipment, and customs can declare it
  screenSql(
    `set session_replication_role = replica; update public.shipments set is_request = false where description = 'Yarn ${no}'`,
  )
  const shipment = screenSql(`select reference from public.shipments where description = 'Yarn ${no}'`)

  // the import declaration names the goods of the shipment
  await clerk.page.goto(addr('/customs'))
  await clerk.page.getByRole('button', { name: '+ NEW ICD' }).click()
  await clerk.field('DECLARATION NO').fill(no)
  const ship = clerk.field('SHIPMENT')
  await ship.selectOption({
    index: await ship.locator('option', { hasText: shipment }).evaluate(o => (o as HTMLOptionElement).index),
  })
  await clerk.press('CHOOSE')
  const source = clerk.form.getByRole('row').filter({ hasText: `${no} / 1` })
  await source.getByPlaceholder('0').fill('500')
  const cell = (n: number) => clerk.form.locator('tbody tr').first().locator('input').nth(n)
  await expect(cell(3)).toHaveValue('500')
  await cell(0).fill('110100')
  await cell(5).fill('1000')
  await clerk.field('CURRENCY').fill('USD')
  await clerk.field('EXCHANGE RATE').fill('50')
  for (const [port, code] of [
    ['FILING', 'EGCAI'],
    ['DISCHARGE', 'EGALY'],
  ]) {
    await clerk.form.getByLabel(new RegExp(`^PORT OF ${port}`)).fill(code)
    await clerk.form
      .getByRole('option', { name: new RegExp(code) })
      .first()
      .click()
  }
  await clerk.field('ACID NO').fill('1234567890123456789')
  const saveAs = async (status: string) => {
    await clerk.press('SAVE')
    await expect.poll(() => screenSql(`select status from cst.declaration where declaration_no = '${no}'`)).toBe(status)
    await expect(clerk.form.getByRole('button', { name: 'SAVE', exact: true })).toBeEnabled()
  }
  await saveAs('DRAFT')
  await clerk.field('STATUS').selectOption('LODGED')
  await clerk.field('LODGED').fill(daysAgo(5))
  await saveAs('LODGED')
  await clerk.field('STATUS').selectOption('RELEASED')
  await clerk.field('RELEASED').fill(daysAgo(3))
  await saveAs('RELEASED')

  // the goods arrive at the factory and are followed there
  await clerk.page.goto(addr('/customs/custody'))
  await clerk.main.getByRole('button', { name: '+ NEW SITE' }).click()
  await clerk.field('SITE CODE').fill(no)
  await clerk.field('NAME').fill('Store of the test')
  await choosePlace(clerk.form)
  await clerk.press('SAVE')
  await expect(clerk.form).toHaveCount(0)
  await clerk.main.getByRole('button', { name: 'IMPORT DECLARATIONS (ICD)' }).click()
  await clerk.main.getByRole('button', { name: 'EXPAND' }).click()
  const icd = clerk.main
    .locator('div', { hasText: no })
    .filter({ has: clerk.page.getByRole('button', { name: 'RECEIVE INTO CUSTODY' }) })
  await icd.last().getByRole('button', { name: 'RECEIVE INTO CUSTODY' }).click()
  await clerk.field('SITE').selectOption(no)
  await clerk.press('SAVE')
  await expect(clerk.form).toHaveCount(0)
  await expect(clerk.main.getByRole('row').filter({ hasText: `${no}/1` })).toContainText('500')

  // customs asks for more duty: prepared by one, approved by another, and taken over by Finance
  await clerk.page.goto(addr('/customs/cost-adjustments'))
  await clerk.main.getByRole('button', { name: '+ NEW ADJUSTMENT' }).click()
  await clerk.field('NUMBER OF THIS ADJUSTMENT').fill(no)
  const line = clerk.field('LINE OF THE IMPORT DECLARATION')
  await line.selectOption({
    index: await line.locator('option', { hasText: `${no} / 1` }).evaluate(o => (o as HTMLOptionElement).index),
  })
  await clerk.field('CAUSE').selectOption({ label: 'Additional duty' })
  await clerk.field('NUMBER OF THE PAPER').fill(`AS-${no}`)
  await clerk.field('DUTY').fill('1000')
  await clerk.field('REASON').fill('Another HS code')
  await clerk.press('SAVE')
  await expect(clerk.form).toHaveCount(0)
  const show = async (p: typeof clerk) => {
    await p.page.goto(addr('/customs/cost-adjustments'))
    await p.main.locator('tr', { hasText: no }).getByRole('button', { name: 'SHOW' }).click()
  }
  await show(clerk)
  await clerk.press('REVIEWED')
  await clerk.press('APPROVE')
  await expect(clerk.page.getByText('Another person than the one who prepared it has to approve it')).toBeVisible()
  await show(judge)
  await judge.press('APPROVE')
  await expect(judge.form.getByText('Approved, Finance not informed yet').first()).toBeVisible()
  await show(finance)
  const step = async (button: string, box: string, reference: string, state: string) => {
    await finance.press(button)
    await finance.field(box).fill(reference)
    await finance.press('SAVE')
    await expect(finance.form.getByText(state, { exact: true }).first()).toBeVisible()
  }
  const letter = 'NUMBER OF THE LETTER OR MESSAGE'
  await step('FINANCE INFORMED', letter, 'M-1', 'Finance informed')
  await step('CONFIRMED BY FINANCE', letter, 'M-2', 'Confirmed by Finance')
  await step('TREATMENT APPROVED BY FINANCE', letter, 'M-3', 'Treatment approved by Finance')
  await step('WRITTEN IN THE BOOKS', 'NUMBER OF THE ENTRY IN THE BOOKS', `JV-${no}`, 'Written in the books')
  await finance.form.getByRole('button', { name: 'CLOSE', exact: true }).last().click()
  await finance.main.getByRole('button', { name: 'BOOKS', exact: true }).click()
  const entry = `JV-${no},${daysAgo(0)}`
  await finance.main.getByLabel('File of the accounting program').setInputFiles({
    ...{ name: 'books.csv', mimeType: 'text/csv' },
    buffer: Buffer.from(`ENTRY,DAY,ACCOUNT,DEBIT,CREDIT,CURRENCY\n${entry},1310,1000,,EGP\n${entry},2100,,1000,EGP`),
  })
  await expect(finance.main.locator('tr', { hasText: `JV-${no}` })).toBeVisible()
  await show(finance)
  await finance.press('CHECKED AGAINST THE BOOKS')
  await finance.press('SAVE')
  await expect(finance.form.getByText('Checked against the books', { exact: true }).first()).toBeVisible()

  // each step is written down under the person who took it
  expect(
    screenSql(`select string_agg(distinct u.username, ', ' order by u.username) from cst.cost_adjustment a
    join public.users u on u.id in (a.prepared_by, a.approved_by) where a.adjustment_no = '${no}'`),
  ).toBe('flow_judge, manager')
  screenSql(`update ops.work_role_grant set ended_at = now(), ended_why = 'End of the test'
    where user_id in (md5('flow_judge')::uuid, md5('flow_books')::uuid)`)
})

test('time zone: from the country of the organization, then the own choice, on every date', async ({ page }) => {
  // an organization and a country of its own: a zone for the country of the other tests would change their today while they run
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'LYX00990001', md5('zone_org')::uuid, 'Zone Trading', 'Zone Trading', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('zone_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('LYX00990001', 'PCL', true) on conflict do nothing;
    insert into md.cnt (tenant_id, row_key, cnt_code) select public.platform_tenant_id(), 'LY', 'LY'
      where not exists (select 1 from md.cnt where cnt_code = 'LY');
    update md.cnt set time_zone = 'Africa/Tripoli' where cnt_code = 'LY'`)
  addPerson('traveller', 'stakeholder_user', 'other_manager')
  screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = md5('zone_org')::uuid where username = 'traveller'`)
  await signIn(page, 'traveller')
  const main = page.getByRole('main')
  /** A moment that does not change: when the account was made */
  const since = async () => {
    await page.goto(addr('/profile'))
    const at = main.getByText('MEMBER SINCE').locator('xpath=following-sibling::*[1]')
    await expect(at).toHaveText(/\d:\d/)
    return at.textContent()
  }
  const there = await since()
  await page.goto(addr('/settings'))
  await openCards(page, 'MY ACCOUNT SETTINGS', 'TIME ZONE SETTINGS')
  const zone = main.locator('section', { has: page.locator('option[value=UTC]') }).getByRole('combobox')
  await expect(zone).toHaveValue('')
  await expect(zone.locator('option').first()).toHaveText("Same as my organization's country (Africa/Tripoli)")

  await zone.selectOption('Asia/Tokyo')
  const opened = page.waitForEvent('load')
  await main.getByRole('button', { name: 'SAVE TIME ZONE' }).click()
  await opened
  await expect(zone).toHaveValue('Asia/Tokyo')
  expect(screenSql(`select time_zone from public.users where username = 'traveller'`)).toBe('Asia/Tokyo')
  expect(await since()).not.toBe(there)

  await page.context().addCookies([{ name: 'byk_lang', value: 'fr', url: page.url() }])
  await page.goto(addr('/settings?open=time-zone'))
  await expect(zone.locator('option').first()).toHaveText('Identique au pays de mon organisation (Africa/Tripoli)')
  await expect(zone.locator('option[value="Asia/Tokyo"]')).toHaveText('Asia/Tokyo · UTC+09:00')
})

test('logistics modules: one goes off, Customs brings it back, open work keeps one on, and the regime names its zone', async ({
  page,
}) => {
  screenSql(`insert into public.modules (code, name, direction, scope) values ('FOU', 'Foreign Outbound', 'OUTBOUND', 'FOREIGN'),
    ('LIN', 'Local Inbound', 'INBOUND', 'LOCAL'), ('LOU', 'Local Outbound', 'OUTBOUND', 'LOCAL') on conflict (code) do nothing`)
  // an organization of its own: what is off here is not missing in the other tests
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990001', md5('mix_org')::uuid, 'Mix Trading', 'Mix Trading', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('mix_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990001', 'PCL', true) on conflict do nothing`)
  addPerson('mix_manager', 'stakeholder_user', 'other_manager')
  screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = md5('mix_org')::uuid, portal_role = 'logistics_manager' where username = 'mix_manager'`)
  await signIn(page, 'mix_manager')
  await page.goto(addr('/settings?open=logistics-modules'))
  const main = page.getByRole('main')
  const flip = (name: string) => main.getByRole('switch', { name, exact: true })
  const lou = flip('Local Outbound')
  await expect(lou).toHaveAttribute('aria-checked', 'true')
  await lou.click()
  await expect(lou).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByText('Saved').first()).toBeVisible()

  // Customs needs all four, and offers to switch on what is missing
  await openCards(page, 'CUSTOMS MODULES')
  await flip('Customs').click()
  await expect(main.getByText('CST also needs LOU. Switch them on too?')).toBeVisible()
  await main.getByRole('button', { name: 'SWITCH THEM ON' }).click()
  await expect(flip('Customs')).toHaveAttribute('aria-checked', 'true')
  await expect(lou).toHaveAttribute('aria-checked', 'true')
  await lou.click()
  await expect(page.getByText('LOU is needed by CST. Switch these off first.')).toBeVisible()
  await flip('Customs').click()
  await expect(flip('Customs')).toHaveAttribute('aria-checked', 'false')

  // a company in a free zone says which one, and the profile reminds of the register
  await openCards(page, 'COMPANY PROFILE')
  await main.getByRole('combobox', { name: 'OPERATING REGIME' }).selectOption('PUFZ')
  await main.getByLabel('NAME OF THE ZONE').fill('Alexandria')
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(main.getByRole('button', { name: 'SAVE', exact: true })).toBeDisabled()
  await expect
    .poll(() => screenSql(`select operating_regime, zone_name from core.organizations where org_uid = 'EGX00990001'`))
    .toBe('PUFZ|Alexandria')
  await main.getByLabel('Import for Trading').check()
  await expect(main.getByText('Importing for trading needs the number of the importers register.')).toBeVisible()
  await main.getByRole('textbox', { name: 'IMPORTERS REGISTER NUMBER' }).fill('IR-77')
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(main.getByRole('button', { name: 'SAVE', exact: true })).toBeDisabled()
  await expect(main.getByText('Importing for trading needs the number of the importers register.')).toHaveCount(0)
  await expect
    .poll(() =>
      screenSql(
        `select trade_capacities, importers_no from core.company_profile where organization_id = md5('mix_org')::uuid`,
      ),
    )
    .toBe('{ITR}|IR-77')

  // a request that is open keeps its module on, and the card says which one
  screenSql(`insert into public.shipments (tenant_id, module_id, template_id, reference, status, is_request)
    select md5('mix_org')::uuid, m.id, t.id('template'), 'MIX-LIN-0001', 'PENDING', true from public.modules m where m.code::text = 'LIN'`)
  await flip('Local Inbound').click()
  await expect(main.getByText('LIN stays on until this work is finished or cancelled:')).toBeVisible()
  await expect(main.getByText('MIX-LIN-0001')).toBeVisible()
  await expect(flip('Local Inbound')).toHaveAttribute('aria-checked', 'true')
  const found = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(found.violations.map(v => v.id)).toEqual([])
})

test('places: a vendor in a free zone, a site in a zone, a purchase without an ACID, and the permit before the declaration', async ({
  page,
}) => {
  partnerRights()
  // an organization of its own: its places are not those of the other tests
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type, operating_regime)
      select 'EGX00990002', md5('area_org')::uuid, 'Area Trading', 'Area Trading', o.org_kind, o.status, 'TRD', 'MNLD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('area_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990002', md5('area_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990002', 'PCL', true) on conflict do nothing;
    insert into core.org_locations (org_uid, name_ar, name_en, country_code) values ('EGX00990002', 'Port Store', 'Port Store', 'EG')`)
  addPerson('area_manager', 'stakeholder_user', 'other_manager')
  screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = md5('area_org')::uuid, portal_role = 'logistics_manager' where username = 'area_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('area_org')::uuid, 'CST', true)`)
  await signIn(page, 'area_manager')
  const main = page.getByRole('main')

  // a new external organization in Egypt says where it is, and which zone
  await page.goto(addr('/external-organizations'))
  await main.getByRole('button', { name: 'ADD EXTERNAL ORGANIZATION' }).click()
  const drawer = page.getByRole('dialog')
  const save = drawer.getByRole('button', { name: /^save$/i })
  await drawer.getByLabel(/^tax id/i).fill('300000911')
  await drawer.getByLabel(/^legal name/i).fill('Zone Mill')
  await expect(save).toBeDisabled()
  await drawer.getByLabel('MAINLAND OR ZONE').selectOption('FREE_ZONE')
  await expect(save).toBeDisabled()
  await drawer.getByLabel('NAME OF THE ZONE').fill('Suez Free Zone')
  await save.click()
  const partner = `select customs_area || '|' || zone_name from core.organization_partners where organization_uid = 'EGX00990002'`
  await expect.poll(() => screenSql(partner)).toBe('FREE_ZONE|Suez Free Zone')

  // a logistics service provider abroad has both signs behind its name (docs/adr/0106)
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, legal_name_ar, legal_name_en, organization_id, org_type) values ('DEX00990003', 'Hansa Line', 'Hansa Line', md5('hansa')::uuid, 'LSP');
    insert into core.org_tenant_link (org_uid, tenant_id, linked_at) values ('DEX00990003', md5('hansa')::uuid, now());
    insert into core.organization_partners (organization_uid, partner_uid, display_name, internal_code, status, is_active, approval_status) values ('EGX00990002', 'DEX00990003', 'Hansa Line', 'L0000001', 'ACTIVE', true, 'approved')`)
  await page.goto(addr('/external-organizations'))
  await expect(main.getByText('Hansa Line (LSP) (FRG)').first()).toBeVisible()
  await expect(main.getByText('Zone Mill (FZN)').first()).toBeVisible()
  // so does the organization itself, from its operating regime (docs/adr/0118)
  await expect(page.getByText('Area Trading (MNLD)').first()).toBeVisible()

  // one site of the own organization is in another area
  await page.goto(addr('/settings?open=company-profile'))
  const site = main.getByRole('group', { name: 'Port Store' })
  await site.getByLabel('MAINLAND OR ZONE').selectOption('ECONOMIC_ZONE')
  await expect(site.getByRole('button', { name: 'SAVE' })).toBeDisabled()
  await site.getByLabel('NAME OF THE ZONE').fill('Ain Sokhna')
  await site.getByRole('button', { name: 'SAVE' }).click()
  await expect(site.getByRole('button', { name: 'SAVE' })).toHaveCount(0)
  await expect(site.getByLabel('NAME OF THE ZONE')).toHaveValue('Ain Sokhna')

  // a purchase from the zone: customs may need no ACID, and says why
  const id = screenSql(`set session_replication_role = replica;
    insert into public.shipments (tenant_id, module_id, template_id, reference, status, mot_code, incoterm, counterparty_id, by_places)
      select md5('area_org')::uuid, m.id, t.id('template'), 'AREA-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC', o.organization_id, true
        from public.modules m, core.organizations o where m.code::text = 'FIN' and o.legal_name_en = 'Zone Mill' returning id`)
  // the files of the other tests come with a permit; this one waits for its own
  screenSql(`select cst.fn_file_open('${id}'); delete from cst.zone_permit where tenant_id = md5('area_org')::uuid`)
  await page.goto(addr(`/shipments/${id}?tab=BOOKING`))
  const none = main.getByRole('button', { name: 'NO ACID IS REQUIRED' })
  await expect(async () => {
    if (!(await none.isVisible())) await main.getByText('STEP 4, THE JOURNEY').click()
    await expect(none).toBeVisible({ timeout: 500 })
  }).toPass()
  await none.click()
  const part = main.locator('div', { hasText: 'ACID NOT REQUIRED' }).last().locator('..')
  await part.getByLabel('REASON *').fill('Purchase from a free zone')
  await expect(part.getByRole('button', { name: 'SAVE' })).toBeDisabled()
  await part.getByLabel('PAPER THAT PROVES IT *').fill('Letter 7')
  await part.getByRole('button', { name: 'SAVE' }).click()
  await expect(main.getByText('Letter 7')).toBeVisible()
  await expect(main.getByRole('button', { name: 'AN ACID IS REQUIRED' })).toBeVisible()

  // the zone authority gives its permit before the declaration
  await page.goto(addr('/customs/files'))
  await main
    .getByRole('row', { name: /AREA-FIN-1/ })
    .getByRole('button', { name: 'OPEN' })
    .click()
  await main.getByRole('button', { name: 'PERMIT OF THE ZONE' }).click()
  const keep = main.getByRole('button', { name: 'SAVE THE PERMIT' })
  await main.getByLabel('CUSTOMS PROCEDURE').selectOption('EXPORT')
  await main.getByLabel('CUSTOMS PROCESS').selectOption('To Local Market')
  await main.getByLabel('DECLARATION PROCEDURE').selectOption('21')
  await expect(main.getByLabel('ZONE AUTHORITY')).toHaveValue('GAFI')
  await main.getByLabel('PERMIT NUMBER').fill('ZP-1')
  await expect(keep).toBeDisabled()
  await main.getByLabel('ISSUED ON').fill('2026-12-01')
  await keep.click()
  await expect
    .poll(() => screenSql(`select permit_no from cst.zone_permit where tenant_id = md5('area_org')::uuid`))
    .toBe('ZP-1')
  const found = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(found.violations.map(v => v.id)).toEqual([])
})

test('stock by lot: opening stock, a lot into quarantine, and its history', async ({ page }) => {
  const org = `core.tenant_org((select tenant_id from public.users where username = 'warehouse'))`
  screenSql(`insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
    select ${org}, 'LOTTED', 'Kept by lot', 'Kept by lot', 'FINISHED' on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
    select ${org}, 'PUMP-LOT', 'Water pump', 'LOTTED', 'PCS', 'DRAFT'`)
  const main = page.locator('main')
  await signIn(page, 'warehouse')
  await page.goto(addr('/warehouse'))
  await main.getByRole('button', { name: 'STOCK', exact: true }).click()
  await main.getByRole('button', { name: '+ OPENING STOCK' }).click()
  const opening = main.getByRole('region', { name: 'OPENING STOCK' })
  await opening.getByLabel(/^GOODS/).fill('PUMP-LOT')
  await opening.getByText('Water pump').click()
  await opening.getByLabel(/^LOT NUMBER/).fill('OPEN-7')
  await opening.getByLabel(/^QUANTITY/).fill('100')
  await expect(opening.getByRole('button', { name: 'SAVE' })).toBeDisabled()
  await opening.getByLabel(/^PAPER/).fill('COUNT-7')
  await opening.getByRole('button', { name: 'SAVE' }).click()

  const lot = main.getByRole('button', { name: /OPEN-7/ })
  await expect(lot).toContainText('100 PCS usable')
  await lot.click()
  await main.getByRole('button', { name: 'PUT INTO QUARANTINE' }).click()
  const step = main.getByRole('region', { name: 'PUT INTO QUARANTINE' })
  await step.getByLabel(/^QUANTITY/).fill('101')
  await step.getByLabel(/^WHY/).fill('Two are wet')
  await step.getByRole('button', { name: 'SAVE' }).click()
  await expect(step.getByText(/Only 100 of lot OPEN-7/)).toBeVisible()
  await step.getByLabel(/^QUANTITY/).fill('2')
  await step.getByRole('button', { name: 'SAVE' }).click()
  await expect(lot).toContainText('98 PCS usable')
  await expect(lot).toContainText('2 PCS in quarantine')
  await expect(main.getByText('COUNT-7').first()).toBeVisible()
  await expect(main.getByText('Two are wet')).toBeVisible()
  const found = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(found.violations.map(v => v.id)).toEqual([])
})

test('a return: goods go back to a vendor from the first shipment', async ({ page }) => {
  // an LIN of which the warehouse unloaded 40, and a process for the LOU that brings goods back. The vendor and the order are of
  // this test alone: the others order from the same vendors as foreign ones
  const order = `md5('return order')::uuid`
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990004', md5('return_mill')::uuid, 'Return Mill', 'Return Mill', o.org_kind, o.status, 'MFG' from core.organizations o where o.organization_id = t.id('OTHER');
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990004', md5('return_mill')::uuid);
    with first as (select o.* from public.purchase_orders o join public.users u on u.tenant_id = o.tenant_id and u.username = 'manager' order by o.order_no limit 1),
      made as (insert into public.purchase_orders select (jsonb_populate_record(o, jsonb_build_object('id', ${order}, 'order_no', 'PO-RETURN', 'party_organization_id', md5('return_mill')::uuid))).* from first f join public.purchase_orders o on o.id = f.id returning id)
    insert into public.purchase_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, uom, qty, hs_code, unit_price, line_key, extra, item_organization_uid, item_ref, cancelled_qty, line_state)
      select md5('return order line')::uuid, ${order}, l.tenant_id, l.line_no, l.item_code, l.description_en, l.uom, l.qty, l.hs_code, l.unit_price, 'PO-RETURN / 1', l.extra, l.item_organization_uid, l.item_ref, l.cancelled_qty, l.line_state from public.purchase_order_lines l join first f on f.id = l.order_id order by l.line_no limit 1;
    insert into public.modules (code, name, direction, scope) values ('LIN', 'Local Inbound', 'INBOUND', 'LOCAL'), ('LOU', 'Local Outbound', 'OUTBOUND', 'LOCAL') on conflict (code) do nothing;
    insert into public.templates select (jsonb_populate_record(p, jsonb_build_object('id', gen_random_uuid(), 'module_id', m.id, 'name', 'Local sale'))).*
      from public.templates p, public.modules m where p.id = (select x.id from public.templates x join public.users u on u.tenant_id = x.tenant_id and u.username = 'manager' limit 1) and m.code::text = 'LOU';
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, mot_code, counterparty_id, status)
      select md5('return first')::uuid, o.tenant_id, m.id, (select x.id from public.templates x where x.tenant_id = o.tenant_id limit 1), 'RET-LIN-1', 'DOMT', o.party_organization_id, 'IN_PROGRESS' from public.purchase_orders o, public.modules m where o.id = ${order} and m.code::text = 'LIN';
    insert into ops.shipment_line (id, shipment_id, tenant_id, po_line_id, quantity, uom)
      select md5('return line')::uuid, md5('return first')::uuid, o.tenant_id, l.id, 40, l.uom from public.purchase_orders o join public.purchase_order_lines l on l.order_id = o.id where o.id = ${order} order by l.line_no limit 1;
    insert into ops.warehouse_work (shipment_id, tenant_id, kind, done_at) select s.id, s.tenant_id, 'UNLOAD', now() from public.shipments s where s.id = md5('return first')::uuid;
    insert into ops.warehouse_line (shipment_line_id, shipment_id, tenant_id, quantity, damaged) select x.id, x.shipment_id, x.tenant_id, 40, 0 from ops.shipment_line x where x.id = md5('return line')::uuid;
    insert into core.organization_partners (organization_uid, partner_uid, is_foreign) select core.tenant_org(s.tenant_id), core.tenant_org(s.counterparty_id), false from public.shipments s where s.id = md5('return first')::uuid
      on conflict (organization_uid, partner_uid) do update set is_foreign = false`)
  const main = page.locator('main')
  await signIn(page, 'manager')
  await page.goto(addr('/shipments/new'))
  await main.getByRole('button', { name: 'RETURN OF GOODS' }).click()
  await main.getByRole('button', { name: 'CHOOSE', exact: true }).click()
  await main.getByLabel('COMES BACK', { exact: true }).fill('41')
  await expect(main.getByText(/Only 40 .* can still come back/)).toBeVisible()
  await main.getByLabel('COMES BACK', { exact: true }).fill('15')
  const create = main.getByRole('button', { name: 'CREATE THE RETURN' })
  await expect(create).toBeDisabled()
  await main.getByLabel('WHY *').fill('Wrong colour')
  const found = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(found.violations.map(v => v.id)).toEqual([])
  await create.click()

  // the return is an LOU and points to the first shipment, which points back
  await page.waitForURL(/shipments\/[0-9a-f-]{36}$/)
  await toTab(page, 'ORDERS')
  await main.getByText(/GOODS OF THE SHIPMENT/).click()
  await expect(main.getByText('Wrong colour').first()).toBeVisible()
  // the credit note of the vendor (docs/adr/0117)
  const money = main.getByRole('region', { name: 'MONEY OF THE RETURN' })
  await money.getByRole('button', { name: '+ CREDIT OR DEBIT NOTE' }).click()
  await page.getByLabel(/^NUMBER OF THE NOTE/).fill('CN-7')
  await page.getByLabel(/^AMOUNT/).fill('12.5')
  await page.getByRole('button', { name: 'SAVE' }).click()
  await expect(money.getByText('CN-7')).toBeVisible()
  await money.getByRole('button', { name: 'PAID OR SET OFF' }).click()
  await page.getByLabel(/^NUMBER OF THE PAYMENT/).fill('TT-7')
  await page.getByRole('button', { name: 'SAVE' }).click()
  await expect(money.getByText(/TT-7/)).toBeVisible()
  await main.getByRole('link', { name: 'RET-LIN-1' }).click()
  await page.waitForURL(/shipments\/aece1d04-/) // md5 of 'return first'
  await toTab(page, 'ORDERS')
  await main.getByText(/GOODS OF THE SHIPMENT/).click()
  await main.getByRole('link', { name: 'RETURN GOODS OF THIS SHIPMENT' }).click()
  await expect(main.getByText(/^25 /)).toBeVisible()
})

test('checked by Customs: a number is confirmed, another is sent back, and the lock needs a customs person', async ({
  page,
}) => {
  // an organization of its own, with one import and two ACID numbers
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990003', md5('check_org')::uuid, 'Check Trading', 'Check Trading', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('check_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990003', md5('check_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990003', 'PCL', true) on conflict do nothing`)
  for (const name of ['check_manager', 'check_customs']) addPerson(name, 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = md5('check_org')::uuid, portal_role = case username when 'check_manager' then 'logistics_manager' else portal_role::text end::public.portal_role
      where username in ('check_manager', 'check_customs');
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('check_org')::uuid, 'CST', true);
    insert into public.shipments (tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('check_org')::uuid, m.id, t.id('template'), 'CHECK-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN' returning id`)
  screenSql(`select cst.fn_file_open('${id}');
    insert into cst.acid (tenant_id, shipment_id, acid_no) values (md5('check_org')::uuid, '${id}', '8880000000000000001'), (md5('check_org')::uuid, '${id}', '8880000000000000002')`)
  await signIn(page, 'check_manager')
  const main = page.getByRole('main')
  await page.goto(addr('/customs/files'))
  await main
    .getByRole('row', { name: /CHECK-FIN-1/ })
    .getByRole('button', { name: 'OPEN' })
    .click()
  await main.getByRole('button', { name: 'CHECKED BY CUSTOMS' }).click()
  const row = (no: number) => main.getByRole('row', { name: new RegExp(`888000000000000000${no}`) })
  await row(1).getByRole('button', { name: 'CONFIRM' }).click()
  await expect(row(1)).toContainText('Confirmed')
  await row(2).getByRole('button', { name: 'SEND BACK' }).click()
  await expect(row(2).getByRole('button', { name: 'SEND BACK' })).toBeDisabled()
  await row(2).getByLabel('Reason').fill('One digit is wrong')
  await row(2).getByRole('button', { name: 'SEND BACK' }).click()
  await expect(row(2)).toContainText('One digit is wrong')
  const file = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(file.violations.map(v => v.id)).toEqual([])

  // Logistics reads it on the shipment
  await page.goto(addr(`/shipments/${id}?tab=ORDERS`))
  await expect(async () => {
    // a shipment that waits for something opens this card by itself
    if (!(await main.getByText('CUSTOMS SENT THIS BACK').isVisible()))
      await main.getByText(/GOODS OF THE SHIPMENT/).click()
    await expect(main.getByText('CUSTOMS SENT THIS BACK')).toBeVisible({ timeout: 1500 })
  }).toPass()
  await expect(main.getByText(/8880000000000000002 · One digit is wrong/)).toBeVisible()

  // only the customs team writes declarations, once there is a customs person
  await page.goto(addr('/approvals'))
  await main.getByRole('button', { name: 'WORK ROLES' }).click()
  const lock = main.getByRole('button', { name: 'ONLY THE CUSTOMS TEAM' })
  await expect(lock).toBeDisabled()
  screenSql(
    `insert into ops.work_role_grant (tenant_id, user_id, role_code) select u.tenant_id, u.id, 'CUSTOMS_SPECIALIST' from public.users u where u.username = 'check_customs'`,
  )
  await page.reload()
  await main.getByRole('button', { name: 'WORK ROLES' }).click()
  await lock.click()
  await expect(main.getByRole('button', { name: 'LET EVERY INTERNAL USER WRITE' })).toBeEnabled()
  // a button changes its colour slowly, under the mouse and when it opens: the colours are measured when that has ended
  await page.mouse.move(0, 0)
  await page.evaluate(() => Promise.all(document.getAnimations().map(x => x.finished.catch(() => null))))
  const roles = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(roles.violations.map(v => v.id)).toEqual([])
})

test('open steps: a permit is entered, gives its approval to exact goods, and a finished step leaves the list', async ({
  page,
}) => {
  // an organization of its own, with one import of 40 kg
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990005', md5('steps_org')::uuid, 'Steps Trading', 'Steps Trading', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('steps_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990005', md5('steps_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990005', 'PCL', true) on conflict do nothing`)
  addPerson('steps_manager', 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = md5('steps_org')::uuid, portal_role = 'logistics_manager' where username = 'steps_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('steps_org')::uuid, 'CST', true);
    insert into public.shipments (tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('steps_org')::uuid, m.id, t.id('template'), 'STEPS-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN' returning id`)
  screenSql(`select cst.fn_file_open('${id}'); set session_replication_role = replica;
    insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity, uom) values ('${id}', md5('steps_org')::uuid, gen_random_uuid(), 40, 'KG')`)
  await signIn(page, 'steps_manager')
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  await page.goto(addr('/open-steps'))
  const route = main.getByRole('row', { name: /Choose the route of the customs file/ })
  await expect(route).toContainText('STEPS-FIN-1')

  await main.getByRole('button', { name: 'PERMITS' }).click()
  await main.getByRole('button', { name: '+ NEW PERMIT' }).click()
  await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('Choose the authority and the kind of permit').last()).toBeVisible()
  await drawer.getByLabel('AUTHORITY', { exact: false }).selectOption('NFSA')
  await drawer.getByLabel('KIND OF PERMIT').selectOption('GOODS')
  await drawer.getByLabel('PERMIT NUMBER').fill('FOOD-7')
  await drawer.getByLabel('ISSUED ON').fill('2026-12-01')
  await drawer.getByLabel('PAPER OR FILE NAME').fill('food-7.pdf')
  await drawer.getByLabel('QUANTITY IT ALLOWS').fill('25')
  await drawer.getByLabel('UNIT', { exact: true }).fill('KG')
  await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  const line = main.getByRole('row', { name: /FOOD-7/ })
  await expect(line).toContainText('25 KG')
  await expect(line).toContainText('Our organization')
  await line.getByRole('button', { name: 'OPEN' }).click()
  await main.getByLabel('GOODS OF A SHIPMENT').selectOption({ index: 1 })
  await main.getByRole('button', { name: 'ADD THE GOODS' }).click()
  await expect(page.getByText('Only 25 are left on this permit').last()).toBeVisible()
  await main.getByLabel('APPROVED QUANTITY').fill('10')
  await main.getByRole('button', { name: 'ADD THE GOODS' }).click()
  await expect(main.getByRole('row', { name: /STEPS-FIN-1/ })).toContainText('10 KG')
  await page.mouse.move(0, 0)
  const one = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(one.violations.map(v => v.id)).toEqual([])
  await main.getByRole('button', { name: 'BACK TO THE LIST' }).click()
  await expect(line).toContainText('15 KG')

  // the step opens the customs file, and the permit stands under finished
  await main.getByRole('button', { name: 'FINISHED' }).click()
  await expect(main.getByRole('row', { name: /Permit entered/ })).toContainText('FOOD-7')
  await main.getByRole('button', { name: 'OPEN STEPS' }).click()
  await route.getByRole('link', { name: 'OPEN' }).click()
  await page.waitForURL(/-files\?.*file=/)
  await expect(main.getByText('STEPS-FIN-1').first()).toBeVisible()
})

test('customs rules: a rule counts for a customs file once another person approved it', async ({ page, browser }) => {
  // an organization of its own, with one import file and a confirmed legal source
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990006', md5('rules_org')::uuid, 'Rules Trading', 'Rules Trading', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('rules_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990006', md5('rules_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990006', 'PCL', true) on conflict do nothing;
    insert into cst.reg_source (code, module, jurisdiction, authority, regulation, says, url, effective_from, evidence, verified_on, verified_by)
      values ('SCREEN-LAW', 'CST', 'EG', 'Test authority', 'Screen law', 'x', 'https://example.com/law', '2020-01-01', 'OFFICIAL', '2026-12-01', t.id('manager'))`)
  addPerson('rules_manager', 'stakeholder_user', 'other_manager')
  addPerson('rules_checker', 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = md5('rules_org')::uuid, portal_role = case username when 'rules_manager' then 'logistics_manager' else 'stakeholder_user' end::public.portal_role
      where username in ('rules_manager', 'rules_checker');
    insert into ops.work_role_grant (tenant_id, user_id, role_code) select u.tenant_id, u.id, 'CUSTOMS_MANAGER' from public.users u where u.username = 'rules_checker';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('rules_org')::uuid, 'CST', true);
    insert into public.shipments (tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('rules_org')::uuid, m.id, t.id('template'), 'RULES-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN' returning id`)
  const file = screenSql(`select cst.fn_file_open('${id}')`)
  screenSql(`set session_replication_role = replica;
    update cst.customs_file set use_code = 'SELL', purpose = 'IP01', route = 'IM01', verdict = 'ALLOWED' where id = '${file}';
    -- the rules for everybody begin later, so that only the own rule answers
    update cst.customs_rule_version set effective_from = '2099-01-01' where tenant_id is null`)
  const main = page.getByRole('main')
  const drawer = page.getByRole('dialog')
  await signIn(page, 'rules_manager')
  await page.goto(addr('/customs/files'))
  await main.getByRole('button', { name: 'CUSTOMS RULES' }).click()
  await main.getByRole('button', { name: '+ NEW RULE' }).click()
  await drawer.getByLabel('NAME OF THE RULE').fill('Goods for sale')
  await drawer.getByLabel('DIRECTION').selectOption('IMPORT')
  await drawer.getByLabel('WHAT THE RULE ANSWERS').selectOption('CONDITIONS')
  await drawer.getByLabel('LEGAL SOURCE').selectOption('SCREEN-LAW')
  await drawer.getByLabel('COUNTS FROM').fill('2026-01-01')
  await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('Enter the condition').last()).toBeVisible()
  await drawer.getByLabel('CONDITION', { exact: true }).fill('Keep the invoices for five years')
  await drawer.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  const line = main.getByRole('row', { name: /Goods for sale/ })
  await expect(line).toContainText('Draft')
  // the person who wrote it has no button to approve it
  await line.getByRole('button', { name: 'OPEN' }).click()
  await expect(main.getByText('OWN-IMP-0001')).toBeVisible()
  await expect(main.getByRole('button', { name: 'APPROVE' })).toHaveCount(0)
  await page.goto(addr(`/customs/files?file=${file}`))
  await expect(main.getByText('WHAT THE RULES SAY')).toBeVisible()
  await expect(main.getByText('Manual legal review required').first()).toBeVisible()
  await expect(main.getByText('Nobody approved this rule yet').first()).toBeVisible()

  const other = await (await browser.newContext()).newPage()
  const seen = other.getByRole('main')
  await signIn(other, 'rules_checker')
  await other.goto(addr('/customs/files'))
  await seen.getByRole('button', { name: 'CUSTOMS RULES' }).click()
  await seen
    .getByRole('row', { name: /Goods for sale/ })
    .getByRole('button', { name: 'OPEN' })
    .click()
  await seen.getByRole('button', { name: 'APPROVE', exact: true }).click()
  await expect(seen.getByText(/Approved:/)).toBeVisible()
  await other.mouse.move(0, 0)
  const one = await new AxeBuilder({ page: other }).withTags(RULES).analyze()
  expect(one.violations.map(v => v.id)).toEqual([])
  await other.goto(addr(`/customs/files?file=${file}`))
  await expect(seen.getByText('Eligible with conditions').first()).toBeVisible()
  await seen.getByRole('button', { name: 'KEEP THIS ANSWER' }).click()
  await expect(seen.getByRole('row', { name: /OWN-IMP-0001 \/ 1/ })).toHaveCount(2)
})

test('one customs file: the goods that are left get their own declaration with its container', async ({ page }) => {
  // an organization of its own: a shipment of two containers, the goods of the first one are released
  addPerson('whole_manager', 'stakeholder_user', 'other_manager')
  const file = screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990007', md5('whole_org')::uuid, 'Whole Trading', 'Whole Trading', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('whole_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990007', md5('whole_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990007', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('whole_org')::uuid, portal_role = 'logistics_manager' where username = 'whole_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('whole_org')::uuid, 'CST', true);
    insert into ops.order_control (tenant_id, from_day) values (md5('whole_org')::uuid, '2099-01-01') on conflict (tenant_id) do update set from_day = excluded.from_day;
    insert into public.purchase_orders select (jsonb_populate_record(o, jsonb_build_object('id', md5('whole order'), 'order_no', 'PO-WHOLE', 'tenant_id', md5('whole_org')::uuid))).*
      from public.purchase_orders o order by o.created_at limit 1;
    insert into public.purchase_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, uom, qty, unit_price, line_key)
      select md5('whole line ' || n)::uuid, md5('whole order')::uuid, md5('whole_org')::uuid, n, 'WHOLE-' || n, (array['Cement', 'Crane parts'])[n], 'KG', 100, 2, 'PO-WHOLE / ' || n from generate_series(1, 2) n;
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('whole shipment')::uuid, md5('whole_org')::uuid, m.id, t.id('template'), 'WHOLE-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN';
    insert into ops.shipment_line (id, shipment_id, tenant_id, po_line_id, quantity, uom)
      select md5('whole goods ' || n)::uuid, md5('whole shipment')::uuid, md5('whole_org')::uuid, md5('whole line ' || n)::uuid, 100, 'KG' from generate_series(1, 2) n;
    insert into ops.consignment_unit (shipment_id, tenant_id, unit_type, container_no, size_type)
      select md5('whole shipment')::uuid, md5('whole_org')::uuid, 'CONTAINER', c, 'CNDYGP-40HC' from unnest(array['TSTU1000003', 'TSTU1000019']) c;
    insert into cst.shipment_customs (shipment_id, tenant_id, seq) values (md5('whole shipment')::uuid, md5('whole_org')::uuid, 1);
    insert into cst.declaration (id, tenant_id, shipment_id, acid_id, direction, regime, declaration_no, status, currency, lodged_at, released_at, filed_by)
      values (md5('whole declaration')::uuid, md5('whole_org')::uuid, md5('whole shipment')::uuid, gen_random_uuid(), 'IMPORT', 'HOME_USE', 'ICD-WHOLE-1', 'RELEASED', 'USD', current_date, current_date, 'NAFEZA');
    insert into cst.declaration_line (id, declaration_id, tenant_id, line_no, item_code, hs_code, quantity, uom, customs_value)
      values (md5('whole decl line')::uuid, md5('whole declaration')::uuid, md5('whole_org')::uuid, 1, 'WHOLE-1', '252329', 100, 'KG', 200);
    insert into cst.declaration_source (declaration_line_id, shipment_line_id, tenant_id, declared, quantity, filed, uom, factor, factor_basis)
      values (md5('whole decl line')::uuid, md5('whole goods 1')::uuid, md5('whole_org')::uuid, 100, 100, 100, 'KG', 1, 'SAME');
    insert into cst.declaration_container (declaration_id, container_no, tenant_id) values (md5('whole declaration')::uuid, 'TSTU1000003', md5('whole_org')::uuid);
    select cst.fn_file_open(md5('whole shipment')::uuid)`)
  const main = page.getByRole('main')
  await signIn(page, 'whole_manager')
  await page.goto(addr(`/customs/files?file=${file}`))
  await expect(main.getByText('CST-00001').first()).toBeVisible()
  await main.getByRole('button', { name: 'WHOLE FILE' }).click()
  await expect(main.getByText('Partly released: goods are left without a declaration').first()).toBeVisible()
  await expect(main.getByRole('row', { name: /TSTU1000003/ }).last()).toContainText('May leave')
  const second = main.getByRole('row', { name: /TSTU1000019/ })
  await expect(second).toContainText('Waits for its declaration')
  await expect(main.getByRole('row', { name: /WHOLE-2/ })).toContainText('100 KG')
  const look = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(look.violations.map(v => v.id)).toEqual([])
  await main.getByRole('link', { name: /START THE ICD/ }).click()

  // the person enters the goods, names the container and says that the declaration is filed by hand
  const form = page.getByRole('dialog')
  const cell = (n: number) => form.locator('tbody tr').first().locator('input').nth(n)
  await form.getByRole('button', { name: '+ ADD LINE' }).click()
  await cell(0).fill(screenSql(`select min(hs_code) from md.hsc where length(hs_code) >= 6`))
  await cell(3).fill('100')
  await form.getByLabel('TSTU1000019').check()
  await form.getByLabel('FILED', { exact: true }).selectOption('MANUAL')
  await form.getByLabel('WHY BY HAND').fill('Container left in the transit port')
  await form.getByLabel('PAPER OR FILE NAME').fill('icd-2.pdf')
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('Saved. Duty and VAT estimated.')).toBeVisible()
  await page.goto(addr(`/customs/files?file=${file}`))
  await main.getByRole('button', { name: 'WHOLE FILE' }).click()
  await expect(main.getByText('Container left in the transit port · icd-2.pdf')).toBeVisible()
  await expect(second.last()).toContainText('Waits for the release')
  await expect(main.getByText('GOODS WITHOUT A DECLARATION')).toHaveCount(0)
})

test('import clearance: a line gets its customs treatment, and a paid drawback line its entitlement', async ({
  page,
}) => {
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  addPerson('regime_manager', 'stakeholder_user', 'other_manager')
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990008', md5('regime_org')::uuid, 'Regime Foods', 'Regime Foods', o.org_kind, o.status, 'MFG'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('regime_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990008', md5('regime_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990008', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('regime_org')::uuid, portal_role = 'logistics_manager' where username = 'regime_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled)
      select md5('regime_org')::uuid, m, true from unnest(array['CST', 'DRW', 'TAD']::module_code[]) m;
    insert into ops.order_control (tenant_id, from_day) values (md5('regime_org')::uuid, '2099-01-01') on conflict (tenant_id) do update set from_day = excluded.from_day;
    insert into cst.declaration (id, tenant_id, acid_id, direction, regime, declaration_no, status, currency, tax_currency, fx_rate, lodged_at, released_at)
      select md5('regime ' || r)::uuid, md5('regime_org')::uuid, gen_random_uuid(), 'IMPORT', r, n, s, 'EGP', 'EGP', 1, public.fn_today() - 9, case s when 'RELEASED' then public.fn_today() - 8 end
        from (values ('TEMP_ADMISSION', 'ICD-TAD-1', 'DRAFT'), ('DRAWBACK', 'ICD-DRW-1', 'RELEASED')) v (r, n, s);
    insert into cst.declaration_line (id, declaration_id, tenant_id, line_no, description, hs_code, quantity, uom, customs_value)
      select md5('regime line ' || r)::uuid, md5('regime ' || r)::uuid, md5('regime_org')::uuid, 1, 'Raw sugar', (select min(hs_code) from md.hsc where length(hs_code) >= 6), 100, 'KG', 5000 from unnest(array['TEMP_ADMISSION', 'DRAWBACK']) r;
    insert into cst.declaration_tax (line_id, tenant_id, tax_type, amount, paid_amount, is_estimate)
      values (md5('regime line DRAWBACK')::uuid, md5('regime_org')::uuid, 'DUTY', 750, 750, false)`)
  await signIn(page, 'regime_manager')

  // the list shows the procedure and can be filtered by it
  await page.goto(addr('/customs'))
  await main.getByRole('button', { name: 'EXPAND' }).click()
  await expect(main.getByRole('row', { name: /ICD-TAD-1/ })).toContainText('TAD · Temporary Admission for Processing')
  await main.locator('select').filter({ hasText: 'All procedures' }).selectOption('DRW')
  await expect(main.getByRole('row', { name: /ICD-TAD-1/ })).toHaveCount(0)
  await main.getByRole('button', { name: 'SHOW ALL', exact: true }).click()
  await main.getByRole('row', { name: /ICD-TAD-1/ }).click()

  // the app proposes, a person confirms
  await expect(form.getByText('Treatment not confirmed')).toBeVisible()
  await form.getByRole('button', { name: '+ LINK' }).click()
  await form.getByRole('button', { name: 'CONFIRM', exact: true }).click()
  await expect(form.getByText('Treatment not confirmed')).toHaveCount(0)
  await expect(form.getByText('The last day is missing.')).toBeVisible()
  const look = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(look.violations.map(v => v.id)).toEqual([])
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(page.getByText('Saved. Duty and VAT estimated.')).toBeVisible()
  expect(
    screenSql(`select treatment || ' ' || guaranteed || ' ' || (treatment_by is not null) from cst.declaration_line
      where id = md5('regime line TEMP_ADMISSION')::uuid or declaration_id = md5('regime TEMP_ADMISSION')::uuid`),
  ).toBe('SUSPENSION true true')

  // OPEN STEPS leads to the entitlement
  await page.goto(addr('/open-steps'))
  await main
    .getByRole('row', { name: /ICD-DRW-1/ })
    .getByRole('link')
    .first()
    .click()
  const right = main.getByRole('row', { name: /ICD-DRW-1/ })
  await expect(right).toContainText('750')
  await right.getByRole('button', { name: 'OPEN', exact: true }).click()
  await expect(right.getByText('Open', { exact: true })).toBeVisible()
  const seen = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(seen.violations.map(v => v.id)).toEqual([])
})

test('customs profile: an authorized procedure fits a shipment, and Logistics asks for it', async ({ page }) => {
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  addPerson('profile_manager', 'stakeholder_user', 'other_manager')
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type, operating_regime)
      select 'EGX00990009', md5('profile_org')::uuid, 'Profile Metals', 'Profile Metals', o.org_kind, o.status, 'TRD', 'MNLD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('profile_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990009', md5('profile_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990009', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('profile_org')::uuid, portal_role = 'logistics_manager' where username = 'profile_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('profile_org')::uuid, 'CST', true);
    insert into ops.order_control (tenant_id, from_day) values (md5('profile_org')::uuid, '2099-01-01') on conflict (tenant_id) do update set from_day = excluded.from_day;
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('profile shipment')::uuid, md5('profile_org')::uuid, m.id, t.id('template'), 'PROFILE-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN'`)
  await signIn(page, 'profile_manager')
  const shipment = `/shipments/${screenSql(`select md5('profile shipment')::uuid`)}?tab=CST_READINESS`

  // the profile: a procedure with its last day, and a registration
  await page.goto(addr('/customs/files?tab=PROFILE'))
  await expect(main.getByText('FNL · Permanent Import / Final Release')).toBeVisible()
  await main.getByRole('button', { name: '+ ADD A PROCEDURE' }).click()
  await form.getByLabel('PROCEDURE').selectOption('BWH')
  await form.getByLabel('NUMBER').fill('BW-77')
  await form.getByLabel('LAST DAY').fill(dayIn(20))
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(main.getByRole('row', { name: /BW-77/ })).toContainText('Valid')
  await main.getByRole('button', { name: '+ ADD A REGISTRATION' }).click()
  await form.getByLabel('AUTHORITY').selectOption('GOEIC')
  await form.getByLabel('NUMBER').fill('G-1')
  await form.getByLabel('LAST DAY').fill(daysAgo(3))
  await form.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(main.getByRole('row', { name: /G-1/ })).toContainText('Expired')
  const look = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(look.violations.map(v => v.id)).toEqual([])

  // the shipment: what fits, what needs an approval, what is not possible
  await page.goto(addr(shipment))
  const card = main.locator('li')
  await expect(async () => {
    if (!(await card.filter({ hasText: 'TRN · Transit' }).isVisible()))
      await main.getByText('CUSTOMS OPTIONS', { exact: true }).click() // every card starts closed
    await expect(card.filter({ hasText: 'TRN · Transit' })).toBeVisible({ timeout: 1000 })
  }).toPass()
  await expect(card.filter({ hasText: 'BWH · Customs Bonded Warehouse' })).toContainText('Fits')
  await expect(card.filter({ hasText: 'TRN · Transit' })).toContainText(
    'It is not in the customs profile of the company.',
  )
  await expect(card.filter({ hasText: 'FZN · Free Zone' })).toContainText('Not possible')
  await expect(main.getByText('The registration with this authority has expired.')).toBeVisible()
  const seen = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(seen.violations.map(v => v.id)).toEqual([])
  await main.getByRole('button', { name: 'EDIT' }).click()
  await main.getByLabel('CUSTOMS REGIME').selectOption('TRANSIT')
  await main.getByLabel('REASON *').fill('The customer is in another country')
  await main.getByRole('button', { name: 'SAVE' }).click()
  await expect(main.getByText('LOGISTICS ASKED FOR')).toBeVisible()
  await expect(main.getByText(/The customer is in another country/)).toBeVisible()
  expect(
    screenSql(`select asked_regime from cst.shipment_customs where shipment_id = md5('profile shipment')::uuid`),
  ).toBe('TRANSIT')
})

test('the eight statuses of a shipment: the Super Admin adds an own one and takes it away', async ({ page }) => {
  addPerson('eight_super', 'super_admin', 'platform')
  await signIn(page, 'eight_super')
  await page.goto(addr('/settings'))
  await openCards(page, 'SHIPMENT STATUS SETTINGS')
  const part = page.getByRole('region', { name: 'THE EIGHT STATUSES' })
  await part.getByLabel('STATUS', { exact: true }).selectOption('CUSTOMS')
  await expect(part.getByRole('region')).toHaveCount(10)
  await part.getByRole('button', { name: '+ ADD A STATUS' }).click()
  const own = part.getByRole('region', { name: 'Own status' })
  const save = part.getByRole('button', { name: 'SAVE THESE STATUSES' })
  await expect(save).toBeDisabled()
  await own.getByLabel(/^NAME/).fill('Papers at the port')
  await own.getByLabel(/^STANDS BEHIND/).selectOption('CUS_RELEASED')
  await own.getByLabel(/^EVENT THAT SETS IT/).selectOption('GATE_OUT')
  await save.click()
  await expect(page.getByText('Saved').first()).toBeVisible()
  await page.reload()
  await openCards(page, 'SHIPMENT STATUS SETTINGS')
  await part.getByLabel('STATUS', { exact: true }).selectOption('CUSTOMS')
  await expect(own.getByLabel(/^NAME/)).toHaveValue('Papers at the port')
  await own.getByRole('button', { name: 'REMOVE' }).click()
  await save.click()
  await expect(page.getByText('Saved').first()).toBeVisible()
  await expect(own).toHaveCount(0)
})

test('the shared page of a shipment: 5 groups with 22 tabs, and no Customs group without Customs', async ({ page }) => {
  test.setTimeout(180_000) // 22 tabs, each opened and looked over for people who cannot see well
  const main = page.getByRole('main')
  screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990011', md5('tabs_org')::uuid, 'Tabs Metals', 'Tabs Metals', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('tabs_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990011', md5('tabs_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990011', 'PCL', true) on conflict do nothing`)
  addPerson('tabs_manager', 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    update public.users set tenant_id = md5('tabs_org')::uuid, portal_role = 'logistics_manager' where username = 'tabs_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled)
      select md5('tabs_org')::uuid, c, true from unnest(array['CST', 'LCM']::module_code[]) c;
    insert into public.shipments (tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('tabs_org')::uuid, m.id, t.id('template'), 'TABS-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN' returning id`)
  screenSql(`select cst.fn_file_open('${id}'); set session_replication_role = replica;
    insert into ops.consignment_unit (shipment_id, tenant_id, unit_type, container_no, size_type, line_no) values ('${id}', md5('tabs_org')::uuid, 'CONTAINER', 'CSQU3054383', 'CNDYGP-40HC', 1)`)
  await signIn(page, 'tabs_manager')
  await page.goto(addr(`/shipments/${id}`))
  const groups = page.getByRole('navigation', { name: 'Groups of the shipment' }).getByRole('link')
  const tabs = page.getByRole('navigation', { name: 'Tabs of the group' }).getByRole('link')
  // behind the name of a group stands how many of its tabs are still open
  await expect(groups).toHaveText([/^OVERVIEW$/, /^GOODS AND PAPERS4$/, /^TRANSPORT$/, /^CUSTOMS\d$/, /^COSTS$/])

  // eight statuses side by side; a press opens the tab where the work is done
  const eight = page.getByRole('region', { name: 'Statuses of the shipment' }).getByRole('link')
  await expect(eight).toHaveText([
    ...[/^LOGISTICSBooked$/, /^CUSTOMSNot started$/, /^REGULATORY/, /^FINANCIALNot assessed$/],
    ...[/^DELIVERYAwaiting release$/, /^CUSTOMS LIABILITYNone$/, /^RECONCILIATIONNot needed$/],
  ])
  await eight.filter({ hasText: 'REGULATORY' }).click()
  await expect(tabs.filter({ hasText: 'REGULATORY APPROVALS' })).toHaveAttribute('aria-current', 'page')

  // every tab opens, and is readable for everybody
  let seen = 0
  for (let g = 0; g < 5; g++) {
    await groups.nth(g).click()
    await expect(groups.nth(g)).toHaveAttribute('aria-current', 'page')
    for (const name of await tabs.allInnerTexts()) {
      const tab = tabs.filter({ has: page.getByText(name, { exact: true }) })
      await tab.click()
      await expect(tab).toHaveAttribute('aria-current', 'page')
      await page.waitForLoadState('networkidle')
      const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
      expect
        .soft(
          violations.map(v => v.id),
          name,
        )
        .toEqual([])
      seen++
    }
  }
  expect(seen).toBe(22)

  await toTab(page, 'CONTAINERS')
  await expect(main.getByRole('row', { name: /CSQU3054383/ })).toContainText('CNDYGP-40HC')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    main.getByRole('button', { name: 'DOWNLOAD LIST' }).click(),
  ])
  expect(file.suggestedFilename()).toContain('shipment-containers-TABS-FIN-1')
  await toTab(page, 'CST_READINESS')
  await expect(main.getByRole('link', { name: /^CST-\d{5} · 1$/ })).toHaveAttribute('href', /-files\?.*file=/)
  await toTab(page, 'HISTORY')
  await expect(main.getByRole('row', { name: /Shipment created/ })).toBeVisible()

  // without Customs its group is gone, and an old address leads to the overview
  screenSql(`set session_replication_role = replica;
    update public.organization_module_settings set enabled = false where organization_id = md5('tabs_org')::uuid and module_code = 'CST'`)
  await toTab(page, 'CST_READINESS')
  await expect(groups).toHaveText([/^OVERVIEW$/, /^GOODS AND PAPERS4$/, /^TRANSPORT$/, /^COSTS$/])
  await expect(groups.first()).toHaveAttribute('aria-current', 'page')
})

test('authorization by Customs: an import is complete, a manager authorizes it, and another quantity ends it', async ({
  page,
}) => {
  addPerson('allow_manager', 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990013', md5('allow_org')::uuid, 'Allow Pumps', 'Allow Pumps', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('allow_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990013', md5('allow_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990013', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('allow_org')::uuid, portal_role = 'logistics_manager' where username = 'allow_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('allow_org')::uuid, 'CST', true);
    insert into public.purchase_orders select (jsonb_populate_record(o, jsonb_build_object('id', md5('allow order'), 'order_no', 'PO-ALLOW', 'tenant_id', md5('allow_org')::uuid))).*
      from public.purchase_orders o order by o.created_at limit 1;
    insert into public.purchase_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, uom, qty, unit_price, line_key, hs_code)
      select md5('allow line')::uuid, md5('allow order')::uuid, md5('allow_org')::uuid, 1, 'PUMP-1', 'Water pumps', 'PCS', 100, 2, 'PO-ALLOW / 1', (select min(h.hs_code) from md.hsc h where length(h.hs_code) >= 6);
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('allow shipment')::uuid, md5('allow_org')::uuid, m.id, t.id('template'), 'ALLOW-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN';
    insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity, uom) values (md5('allow shipment')::uuid, md5('allow_org')::uuid, md5('allow line')::uuid, 100, 'PCS');
    insert into ops.shipment_plan (shipment_id, tenant_id, destination_site) values (md5('allow shipment')::uuid, md5('allow_org')::uuid, gen_random_uuid());
    select md5('allow shipment')::uuid`)
  await signIn(page, 'allow_manager')
  await page.goto(addr(`/shipments/${id}`))
  await toTab(page, 'BOOKING')
  const card = page.getByRole('main')
  const open = () =>
    expect(async () => {
      if (!(await card.getByRole('status').isVisible())) await card.getByText('AUTHORIZATION BY CUSTOMS').click()
      await expect(card.getByRole('status')).toBeVisible({ timeout: 500 })
    }).toPass()
  await open()
  await expect(card.getByText('The ACID number is missing')).toBeVisible()
  const give = card.getByRole('button', { name: 'AUTHORIZE THIS SHIPMENT' })
  await expect(give).toHaveCount(0)

  screenSql(`set session_replication_role = replica;
    insert into cst.acid (tenant_id, shipment_id, acid_no, status) values (md5('allow_org')::uuid, '${id}', '1234567890123459901', 'APPROVED')`)
  await page.reload()
  await open()
  await expect(give).toBeDisabled()
  await card.getByLabel(/^WHY YOU AUTHORIZE IT/).fill('Customs is on leave')
  await give.click()
  await expect(card.getByText('Authorized. The booking can be requested.')).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])

  screenSql(`update ops.shipment_line set quantity = 90 where shipment_id = '${id}'`)
  await page.reload()
  await open()
  await expect(card.getByText('What changed:')).toBeVisible()
  await expect(give).toBeVisible()
})

test('no data typed twice: the accepted HS code, the shipment on its customs file, and the customs profile of an item', async ({
  page,
}) => {
  addPerson('twice_manager', 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990014', md5('twice_org')::uuid, 'Twice Pumps', 'Twice Pumps', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('twice_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990014', md5('twice_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990014', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('twice_org')::uuid, portal_role = 'logistics_manager' where username = 'twice_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('twice_org')::uuid, 'CST', true);
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind) values ('EGX00990014', 'PUMPS', 'Pumps', 'Pumps', 'FINISHED');
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, approved_at, hs_code)
      values ('EGX00990014', 'PUMP-T', 'Water pump', 'PUMPS', 'PCS', 'ACTIVE', now(), (select min(hs_code) from md.hsc where length(hs_code) >= 6));
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, mot_code, incoterm, port_of_loading)
      select md5('twice shipment')::uuid, md5('twice_org')::uuid, m.id, t.id('template'), 'TWICE-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC', 'EGALY' from public.modules m where m.code::text = 'FIN';
    insert into cst.declaration (id, tenant_id, shipment_id, acid_id, direction, regime, declaration_no, status, currency, lodged_at, filed_by)
      values (md5('twice declaration')::uuid, md5('twice_org')::uuid, md5('twice shipment')::uuid, gen_random_uuid(), 'IMPORT', 'HOME_USE', 'ICD-TWICE-1', 'LODGED', 'USD', public.fn_today() - 3, 'NAFEZA');
    insert into cst.declaration_line (declaration_id, tenant_id, organization_uid, line_no, item_code, hs_code, quantity, uom, customs_value)
      select md5('twice declaration')::uuid, md5('twice_org')::uuid, 'EGX00990014', 1, 'PUMP-T', min(hs_code), 100, 'PCS', 2000 from md.hsc where length(hs_code) >= 6;
    select cst.fn_file_open(md5('twice shipment')::uuid);
    select md5('twice shipment')::uuid`)
    .split('\n')
    .at(-1)
  // the list of this database is short: one more code for customs
  const accepted = screenSql(`set session_replication_role = replica;
    insert into md.hsc (row_key, hsc_code, tenant_id) select '841381', '841381', tenant_id from md.hsc where row_key = '110100' on conflict do nothing;
    select '841381'`)
  await signIn(page, 'twice_manager')
  const main = page.getByRole('main')

  // the code customs accepted stands beside the one of the company
  await page.goto(addr(`/shipments/${id}`))
  await toTab(page, 'HS')
  const enter = main.getByRole('button', { name: 'ENTER THE CODE CUSTOMS ACCEPTED' })
  await expect(async () => {
    if (!(await enter.isVisible())) await main.getByText('HS CODES ACCEPTED BY CUSTOMS').click()
    await expect(enter).toBeVisible({ timeout: 500 })
  }).toPass()
  await enter.click()
  await main.getByLabel('HS CODE ACCEPTED BY CUSTOMS *').fill(accepted)
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(main.getByText('The codes differ. A decision is open.')).toBeVisible()
  await main.getByLabel('WHY YOU OPEN A DISPUTE OR NOT *').fill('Our laboratory says so')
  const first = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(first.violations.map(v => v.id)).toEqual([])
  await main.getByRole('button', { name: 'OPEN A DISPUTE' }).click()
  await expect(main.getByText('The codes differ. A decision is open.')).toHaveCount(0)
  expect(screenSql(`select about || ' ' || status from cst.dispute where tenant_id = md5('twice_org')::uuid`)).toBe(
    'HS_CODE OPEN',
  )

  // the customs file shows the shipment, nothing is typed there
  await page.goto(addr('/customs/files'))
  await main
    .getByRole('row', { name: /TWICE-FIN-1/ })
    .getByRole('button', { name: 'OPEN' })
    .click()
  await main.getByRole('button', { name: 'FROM THE SHIPMENT' }).click()
  await expect(main.getByText('Twice Pumps', { exact: true }).last()).toBeVisible()
  await expect(main.getByRole('link', { name: 'OPEN THE SHIPMENT' })).toHaveAttribute('href', addr(`/shipments/${id}`))

  // the customs profile of the item is approved once
  await page.goto(addr('/admin/goods&services'))
  await main.getByRole('button', { name: 'EXPAND' }).click()
  await main.getByText('PUMP-T', { exact: true }).first().click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByText('HS CODES ACCEPTED BY CUSTOMS')).toBeVisible()
  await drawer.getByRole('button', { name: 'APPROVE A CUSTOMS PROFILE' }).click()
  await drawer.getByLabel('MANUFACTURER', { exact: true }).last().fill('Pump Works')
  await drawer.getByRole('button', { name: 'APPROVE THE PROFILE' }).click()
  await expect(drawer.getByText('Approved, it fills every new declaration')).toBeVisible()
  expect(screenSql(`select manufacturer from cst.item_profile where tenant_id = md5('twice_org')::uuid`)).toBe(
    'Pump Works',
  )
  const last = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(last.violations.map(v => v.id)).toEqual([])
})

test('the lists of a shipment: packages, valuation, authorities, samples, accepted value and a dispute', async ({
  page,
}) => {
  addPerson('rec_manager', 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990012', md5('rec_org')::uuid, 'Records Machinery', 'Records Machinery', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('rec_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990012', md5('rec_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990012', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('rec_org')::uuid, portal_role = 'logistics_manager' where username = 'rec_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('rec_org')::uuid, 'CST', true);
    insert into public.purchase_orders select (jsonb_populate_record(o, jsonb_build_object('id', md5('rec order'), 'order_no', 'PO-REC', 'tenant_id', md5('rec_org')::uuid))).*
      from public.purchase_orders o order by o.created_at limit 1;
    insert into public.purchase_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, uom, qty, unit_price, line_key)
      values (md5('rec line')::uuid, md5('rec order')::uuid, md5('rec_org')::uuid, 1, 'PUMP-1', 'Water pump', 'PCS', 100, 2, 'PO-REC / 1');
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('rec shipment')::uuid, md5('rec_org')::uuid, m.id, t.id('template'), 'REC-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN';
    insert into ops.shipment_line (id, shipment_id, tenant_id, po_line_id, quantity, uom) values (md5('rec goods')::uuid, md5('rec shipment')::uuid, md5('rec_org')::uuid, md5('rec line')::uuid, 100, 'PCS');
    insert into cst.declaration (id, tenant_id, shipment_id, acid_id, direction, regime, declaration_no, status, currency, filed_by)
      values (md5('rec declaration')::uuid, md5('rec_org')::uuid, md5('rec shipment')::uuid, gen_random_uuid(), 'IMPORT', 'HOME_USE', 'ICD-REC-1', 'DRAFT', 'USD', 'NAFEZA');
    insert into cst.declaration_line (id, declaration_id, tenant_id, line_no, description, hs_code, quantity, uom, customs_value)
      values (md5('rec decl line')::uuid, md5('rec declaration')::uuid, md5('rec_org')::uuid, 1, 'Water pump', (select min(hs_code) from md.hsc where length(hs_code) >= 6), 100, 'PCS', 200);
    select cst.fn_file_open(md5('rec shipment')::uuid);
    select md5('rec shipment')::uuid`)
    .split('\n')
    .pop()
  const main = page.getByRole('main')
  const form = page.getByRole('dialog')
  const state = main.locator('p').first()
  await signIn(page, 'rec_manager')
  await page.goto(addr(`/shipments/${id}`))
  const write = async (button: string, boxes: Record<string, string>) => {
    await main.getByRole('button', { name: button }).click()
    for (const [name, value] of Object.entries(boxes)) {
      const box = form.getByLabel(new RegExp(`^${name}\\*?$`))
      if ((await box.evaluate(x => x.tagName)) === 'SELECT') await box.selectOption(value)
      else await box.fill(value)
    }
    await form.getByRole('button', { name: 'SAVE' }).click()
  }

  // more than the shipment is refused, and when all of it is packed the tab is done
  await toTab(page, 'PACKING')
  await expect(state).toContainText('The packing list does not hold all goods yet.')
  await write('+ ADD PACKAGES', {
    ...{ 'PACKAGE NUMBERS': '1-10', 'NUMBER OF PACKAGES': '10', 'KIND OF PACKAGE': 'CRATE', QUANTITY: '101' },
  })
  await expect(page.getByText(/The packing list holds more than the shipment: 100 PCS/)).toBeVisible()
  const look = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(look.violations.map(v => v.id)).toEqual([])
  await form.getByLabel(/^QUANTITY\*?$/).fill('100')
  await form.getByRole('button', { name: 'SAVE' }).click()
  await expect(form).toHaveCount(0)
  await expect(main.getByRole('row', { name: /1-10/ })).toContainText('Crate')
  await expect(state).toContainText('Done')

  await toTab(page, 'DECLARATIONS')
  await write('+ ADD A VALUATION', { 'PRICE OF THE GOODS': '180', FREIGHT: '20' })
  await expect(main.getByRole('row', { name: /1\. Transaction value of the goods/ })).toContainText('Agrees')

  await toTab(page, 'APPROVALS')
  await expect(state).toContainText('No authority is asked for this shipment.')
  await write('+ ADD AN AUTHORITY', { AUTHORITY: 'EOS' })
  await expect(main.getByRole('row', { name: /EOS/ })).toContainText('Asked')
  await main.getByRole('row', { name: /EOS/ }).getByRole('button', { name: 'REMOVE' }).click()
  await main.getByLabel('Reason').fill('Wrong authority')
  await main.getByRole('button', { name: 'REMOVE' }).click()
  await expect(main.getByRole('row', { name: /EOS/ })).toHaveCount(0)

  await toTab(page, 'ASSESSMENT')
  await write('+ ADD AN INSPECTION', { WHAT: 'SAMPLE', DATE: daysAgo(3), 'NUMBER OF SAMPLES': '2' })
  await expect(main.getByRole('row', { name: /Samples taken/ })).toContainText('No result yet')
  await write('ENTER', { 'ACCEPTED VALUE': '250' })
  await expect(main.getByRole('row', { name: /250 USD/ })).toContainText('50 USD')

  await toTab(page, 'OBLIGATIONS')
  await write('+ OPEN A DISPUTE', { 'WHAT CUSTOMS SAYS AND WHAT WE SAY': 'The value is the invoice', AMOUNT: '50' })
  await expect(main.getByRole('row', { name: /The value is the invoice/ })).toContainText('50 EGP')
  await expect(state).toContainText('Something is still owed')
  const last = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(last.violations.map(v => v.id)).toEqual([])
})

test('way out: a FOU says why its goods leave, its UCRD number has a status, and the customs file offers the routes that fit', async ({
  page,
}) => {
  addPerson('way_manager', 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    insert into public.modules (code, name, direction, scope)
      select 'FOU'::public.module_code, 'Foreign Outbound', 'OUTBOUND', 'FOREIGN' where not exists (select 1 from public.modules m where m.code::text = 'FOU');
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990015', md5('way_org')::uuid, 'Way Out Foods', 'Way Out Foods', o.org_kind, o.status, 'MFG'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into core.org_identifiers (org_uid, id_scheme, id_value) values ('EGX00990015', 'TAX', '300000015');
    insert into public.tenants (id) values (md5('way_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990015', md5('way_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990015', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('way_org')::uuid, portal_role = 'logistics_manager' where username = 'way_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('way_org')::uuid, 'CST', true);
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, mot_code, incoterm, port_of_loading, port_of_discharge)
      select md5('way shipment')::uuid, md5('way_org')::uuid, m.id, t.id('template'), 'WAY-FOU-1', 'IN_PROGRESS', 'OFCL', 'FCC', 'EGALY', 'ITGOA' from public.modules m where m.code::text = 'FOU';
    insert into cst.shipment_customs (shipment_id, tenant_id, seq) values (md5('way shipment')::uuid, md5('way_org')::uuid, 1);
    insert into cst.customs_file (id, tenant_id, shipment_id, from_place, to_place, use_code) values (md5('way file')::uuid, md5('way_org')::uuid, md5('way shipment')::uuid, 'MAINLAND', 'OVERSEAS', 'SELL');
    select md5('way shipment')::uuid`)
  await signIn(page, 'way_manager')
  await page.goto(addr(`/shipments/${id}`))
  await toTab(page, 'DETAILS')
  const main = page.getByRole('main')
  const why = main.getByLabel('EXPORT SCENARIO')
  await expect(async () => {
    if (!(await why.isVisible())) await main.getByText('SHIPMENT DETAILS').last().click()
    await expect(why).toBeVisible({ timeout: 1000 })
  }).toPass()
  await why.selectOption('ETP')
  await expect(main.getByText('The customs broker still has to confirm')).toBeVisible()

  await toTab(page, 'BOOKING')
  const requested = main.getByRole('button', { name: 'THE UCRD NUMBER IS REQUESTED' })
  await expect(async () => {
    if (!(await requested.isVisible())) await main.getByText('STEP 4, THE JOURNEY').click()
    await expect(requested).toBeVisible({ timeout: 1000 })
  }).toPass()
  await requested.click()
  await expect(main.getByText('The UCRD number is requested.')).toBeVisible()
  await expect(main.getByText('300000015')).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])

  await page.goto(addr('/customs/files'))
  await page.getByLabel('All export scenarios').selectOption('ETP')
  await expect(page.getByText('ETP · Third-Party Export').last()).toBeVisible()
  await page.getByRole('button', { name: 'OPEN', exact: true }).click()
  await page.getByText('MOVEMENT AND ROUTE').first().click()
  await expect(page.getByLabel('Purpose for Final export')).toHaveValue('EP02')
  await expect(page.getByLabel('Purpose for Temporary export, returned unchanged')).toHaveCount(0)
})

test('GOEIC: goods that wait, one flow until the result, and custody that holds them', async ({ page }) => {
  addPerson('insp_manager', 'stakeholder_user', 'other_manager')
  screenSql(`set session_replication_role = replica;
    insert into md.hsc (row_key, hsc_code, tenant_id) select '680210', '680210', tenant_id from md.hsc where row_key = '110100' on conflict do nothing;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990016', md5('insp_org')::uuid, 'Stone Trading', 'Stone Trading', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('insp_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990016', md5('insp_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990016', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('insp_org')::uuid, portal_role = 'logistics_manager' where username = 'insp_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('insp_org')::uuid, 'CST', true);
    insert into public.purchase_orders select (jsonb_populate_record(o, jsonb_build_object('id', md5('insp order'), 'order_no', 'PO-INSP', 'tenant_id', md5('insp_org')::uuid))).*
      from public.purchase_orders o order by o.created_at limit 1;
    insert into public.purchase_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, uom, qty, unit_price, line_key, hs_code)
      select md5('insp line')::uuid, md5('insp order')::uuid, md5('insp_org')::uuid, 1, 'SLAB-1', 'Granite slabs', 'KG', 100, 2, 'PO-INSP / 1', '680210';
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, mot_code, incoterm)
      select md5('insp shipment')::uuid, md5('insp_org')::uuid, m.id, t.id('template'), 'INSP-FIN-1', 'IN_PROGRESS', 'OFCL', 'FCC' from public.modules m where m.code::text = 'FIN';
    insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity, uom) values (md5('insp shipment')::uuid, md5('insp_org')::uuid, md5('insp line')::uuid, 100, 'KG')`)
  await signIn(page, 'insp_manager')
  await page.goto(addr('/customs/authorities'))
  const main = page.getByRole('main')
  const clean = async () => {
    const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
    expect(violations.map(v => v.id)).toEqual([])
  }

  // the goods wait, and one press opens their flow
  await main.getByRole('button', { name: 'WAITING (1)' }).click()
  await expect(main.getByRole('row', { name: /INSP-FIN-1/ })).toContainText('All goods of this HS code')
  await clean()
  await main.getByRole('button', { name: 'OPEN THE FLOW' }).click()
  const top = page.getByRole('dialog').last()
  await expect(top.getByLabel('IN THIS FLOW')).toHaveValue('100')
  await top.getByRole('button', { name: 'SAVE', exact: true }).click()

  // the request, then custody
  const next = async (status: string, more: Record<string, string>) => {
    await page.getByRole('button', { name: 'NEXT STATUS' }).click()
    await top.getByLabel(/^STATUS/).selectOption({ label: status })
    await top.getByLabel(/^DAY/).fill(daysAgo(0))
    for (const [label, value] of Object.entries(more)) await top.getByLabel(new RegExp(`^${label}`)).fill(value)
    await top.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(top.getByRole('button', { name: 'SAVE', exact: true })).toHaveCount(0)
  }
  await next('Requested', { NUMBER: 'G-100' })
  await next('Under custody', { NUMBER: 'C-5', WAREHOUSE: 'Our warehouse' })
  await expect(page.getByText('These goods are under custody.')).toBeVisible()
  await expect(page.getByText('Goods under custody have to reach the warehouse')).toBeVisible()
  await clean()

  // a wrong status is taken back and stays in the list
  await top.getByLabel('WHY THE LAST STATUS IS WRONG').fill('Other shipment')
  await top.getByRole('button', { name: 'TAKE BACK THE LAST STATUS' }).click()
  await expect(top.getByText('Other shipment')).toBeVisible()
  await expect(page.getByText('These goods are under custody.')).toHaveCount(0)
  await next('Conforming', { NUMBER: 'K-9', PAPER: 'Certificate 9' })
  await expect(page.getByRole('button', { name: 'NEXT STATUS' })).toHaveCount(0)
  await top.getByRole('button', { name: 'CLOSE' }).click()
  await expect(main.getByRole('button', { name: 'WAITING (0)' })).toBeVisible()
  await main.getByRole('button', { name: 'HS CODES' }).click()
  await expect(main.getByText('Read from Annex 8 of GOEIC')).toBeVisible()
  await clean()
})

test('customs finance, disputes and reports, reached from the areas of the menu', async ({ page }) => {
  addPerson('fin_manager', 'stakeholder_user', 'other_manager')
  screenSql(`set session_replication_role = replica;
    insert into md.hsc (row_key, hsc_code, tenant_id) select '690721', '690721', tenant_id from md.hsc where row_key = '110100' on conflict do nothing;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990017', md5('fin_org')::uuid, 'Figures Trading', 'Figures Trading', o.org_kind, o.status, 'TRD'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into public.tenants (id) values (md5('fin_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990017', md5('fin_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990017', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('fin_org')::uuid, portal_role = 'logistics_manager' where username = 'fin_manager';
    insert into public.organization_module_settings (organization_id, module_code, enabled) values (md5('fin_org')::uuid, 'CST', true);
    insert into cst.acid (id, tenant_id, acid_no) values (md5('fin acid')::uuid, md5('fin_org')::uuid, '1000000000000000017');
    insert into cst.declaration (id, tenant_id, acid_id, direction, regime, declaration_no, status, currency, tax_currency, fx_rate, lodged_at, filed_by)
      values (md5('fin declaration')::uuid, md5('fin_org')::uuid, md5('fin acid')::uuid, 'IMPORT', 'HOME_USE', 'FIN-ICD-1', 'LODGED', 'EGP', 'EGP', 1, now(), 'NAFEZA');
    insert into cst.declaration_line (declaration_id, tenant_id, line_no, description, hs_code, quantity, uom, customs_value)
      values (md5('fin declaration')::uuid, md5('fin_org')::uuid, 1, 'Floor tiles', '690721', 10, 'KG', 1000)`)
  await signIn(page, 'fin_manager')
  await page.goto(addr('/profile'))
  const [side, main, top] = [page.locator('#byk-side'), page.getByRole('main'), page.getByRole('dialog').last()]
  const clean = async () => {
    const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
    expect(violations.map(v => v.id)).toEqual([])
  }
  /** Opens an area or a group of the menu; a page load can close it again until the menu listens */
  const unfold = async (name: string) => {
    const group = side.getByRole('button', { name: new RegExp(`^${name}( \\d+|\\d+)?$`, 'i') })
    await expect(async () => {
      if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click()
      await expect(group).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 })
    }).toPass()
  }
  await unfold('MYFINANCES')
  await unfold('GUARANTEES AND REFUNDS')
  await side.getByRole('link', { name: 'CUSTOMS FINANCE', exact: true }).click()
  await expect(page).toHaveURL(/\/customs-finance$/)

  // what customs assessed stands beside the estimate, with its paper
  await main
    .getByRole('row', { name: /FIN-ICD-1/ })
    .getByRole('button')
    .click()
  await main.getByRole('button', { name: 'ASSESSMENT OF CUSTOMS' }).click()
  await top.getByLabel(/^NUMBER OF THE PAPER/).fill('AS-77')
  await top.getByLabel('ADD A TAX').selectOption({ label: 'Customs duty' })
  await top.getByLabel('AMOUNT').first().fill('120')
  await top.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(main.getByText('AS-77').first()).toBeVisible()
  await clean()

  // one part of a page has a line of its own, and the menu marks it
  await unfold('MYCUSTOMS')
  await unfold('IMPORT CLEARANCE')
  await side.getByRole('link', { name: 'IMPORT DECLARATIONS', exact: true }).click()
  const way = main.getByLabel('Imports and exports')
  /** The card starts closed each time the page opens */
  const shows = (value: string) =>
    expect(async () => {
      if (!(await way.isVisible())) await main.getByRole('button', { name: 'EXPAND' }).first().click()
      await expect(way).toHaveValue(value, { timeout: 1000 })
    }).toPass()
  await shows('IMPORT')
  await expect(main.getByText('FIN-ICD-1').first()).toBeVisible()
  await unfold('EXPORT CLEARANCE')
  await side.getByRole('link', { name: 'EXPORT DECLARATIONS', exact: true }).click()
  await shows('EXPORT')
  await expect(main.getByText('FIN-ICD-1')).toHaveCount(0)

  await page.goto(addr('/customs/compliance'))
  await main.getByRole('button', { name: /^DISPUTES/ }).click()
  await expect(main.getByText('DISPUTES WITH CUSTOMS').first()).toBeVisible()
  await clean()
  await page.goto(addr('/customs/reports'))
  await expect(main.getByText('CUSTOMS REPORTS').first()).toBeVisible()
  await page.goto(addr('/customs/control-tower'))
  await expect(main.getByText('KEY FIGURES').first()).toBeVisible()
  await clean()
})

test('without Customs: compliance and finance modules go on, their pages stay, and Logistics types the released export declaration', async ({
  page,
}) => {
  addPerson('alone_manager', 'stakeholder_user', 'other_manager')
  const id = screenSql(`set session_replication_role = replica;
    insert into public.modules (code, name, direction, scope) values ('FOU', 'Foreign Outbound', 'OUTBOUND', 'FOREIGN'),
      ('LIN', 'Local Inbound', 'INBOUND', 'LOCAL'), ('LOU', 'Local Outbound', 'OUTBOUND', 'LOCAL') on conflict (code) do nothing;
    insert into public.modules (code, name, direction, scope, family) values ('EDF', 'Export support', 'INBOUND', 'FOREIGN', 'COMPLIANCE'),
      ('COO', 'Origin', 'INBOUND', 'FOREIGN', 'COMPLIANCE') on conflict (code) do nothing;
    insert into core.organizations (org_uid, organization_id, legal_name_en, legal_name_ar, org_kind, status, org_type)
      select 'EGX00990127', md5('alone_org')::uuid, 'Alone Foods', 'Alone Foods', o.org_kind, o.status, 'MFG'
        from core.organizations o where o.organization_id = t.id('OTHER');
    insert into md.hsc (row_key, hsc_code, tenant_id) select '200799', '200799', tenant_id from md.hsc where row_key = '110100' on conflict do nothing;
    insert into public.tenants (id) values (md5('alone_org')::uuid);
    insert into core.org_tenant_link (org_uid, tenant_id) values ('EGX00990127', md5('alone_org')::uuid);
    insert into core.org_role (org_uid, role, active) values ('EGX00990127', 'PCL', true) on conflict do nothing;
    update public.users set tenant_id = md5('alone_org')::uuid, portal_role = 'logistics_manager' where username = 'alone_manager';
    insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, mot_code, incoterm, port_of_loading, port_of_discharge)
      select md5('alone shipment')::uuid, md5('alone_org')::uuid, m.id, t.id('template'), 'ALONE-FOU-1', 'IN_PROGRESS', 'OFCL', 'FCC', 'EGALY', 'ITGOA' from public.modules m where m.code::text = 'FOU';
    insert into public.sales_orders (id, tenant_id, stakeholder_id, order_no, order_date, currency)
      values (md5('alone order')::uuid, md5('alone_org')::uuid, md5('alone customer')::uuid, 'SO-ALONE', current_date, 'USD');
    insert into public.sales_order_lines (id, tenant_id, order_id, line_no, item_code, description_en, qty, unit_price, uom, line_key)
      values (md5('alone line')::uuid, md5('alone_org')::uuid, md5('alone order')::uuid, 1, 'JAM-1', 'Strawberry jam', 100, 12, 'BX', 'a1');
    insert into ops.shipment_line (shipment_id, tenant_id, so_line_id, quantity, uom)
      values (md5('alone shipment')::uuid, md5('alone_org')::uuid, md5('alone line')::uuid, 100, 'BX');
    insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value, source)
      values (md5('alone shipment')::uuid, md5('alone_org')::uuid, 'UCR', '7777777777777770127', 'MANUAL');
    insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source)
      values (md5('alone shipment')::uuid, md5('alone_org')::uuid, 'RELEASED', now() - interval '1 day', 'USER');
    select md5('alone shipment')::uuid`)
  await signIn(page, 'alone_manager')
  const main = page.getByRole('main')
  const flip = (name: string) => main.getByRole('switch', { name, exact: true })

  // no question about Customs, and Customs stays off
  await page.goto(addr('/settings?open=finance-modules'))
  await flip('Export support').click()
  await expect(flip('Export support')).toHaveAttribute('aria-checked', 'true')
  await openCards(page, 'COMPLIANCE MODULES')
  await flip('Origin').click()
  await expect(flip('Origin')).toHaveAttribute('aria-checked', 'true')
  await openCards(page, 'CUSTOMS MODULES')
  await expect(flip('Customs')).toHaveAttribute('aria-checked', 'false')

  // support of exports without duty back; the page of Customs is off
  await page.goto(addr('/customs/claims'))
  await expect(main.getByRole('button', { name: /CLAIMS/ }).first()).toBeVisible()
  await page.goto(addr('/customs/custody'))
  await expect(main.getByRole('button', { name: /EXPORT CONSUMPTION/ })).toBeVisible()
  await expect(main.getByRole('button', { name: 'LOSS RULES' })).toHaveCount(0)

  await page.goto(addr(`/shipments/${id}`))
  await main.getByRole('link', { name: 'CUSTOMS', exact: true }).click()
  const no = main.getByLabel('NUMBER OF THE EXPORT DECLARATION *')
  await expect(async () => {
    if (!(await no.isVisible())) await main.getByText('STEP 5, CUSTOMS').click()
    await expect(no).toBeVisible({ timeout: 1000 })
  }).toPass()
  await expect(main.getByLabel('CURRENCY *')).toHaveValue('USD')
  const line = main.getByRole('group', { name: 'JAM-1 · Strawberry jam' })
  await expect(line.getByLabel('VALUE')).toHaveValue('1200')
  await no.fill('46-ALONE')
  await main.getByLabel('EXCHANGE RATE TO EGP').fill('50')
  await line.getByLabel('HS CODE').fill('12')
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(main.getByText('Line 1: choose the HS code')).toBeVisible()
  await line.getByLabel('HS CODE').fill('200799')
  await main.getByRole('button', { name: 'SAVE', exact: true }).click()
  await expect(no).toHaveCount(0)
  await expect(main.getByText('46-ALONE')).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect(violations.map(v => v.id)).toEqual([])
  expect(
    screenSql(`select d.status, d.typed, d.fx_rate::int, l.hs_code, l.customs_value::int
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.declaration_no = '46-ALONE'`),
  ).toBe('RELEASED|t|50|200799|1200')
})
