// @vitest-environment jsdom
// PER GOODS/SERVICE: which trade agreements the goods qualify for.
import { afterEach, expect, it } from 'vitest'
import { ItemResult } from '@/features/customs/components/custody/origin/ItemResult'
import type { Row } from '@/features/customs/lib/custody'
import { partOf } from './support/part'

let page: Awaited<ReturnType<typeof partOf<{ res: Row }>>>
const scheme = (scheme_code: string, qualifies: boolean | null, error?: string) => ({
  ...{ scheme_code, qualifies, error, rules: [], content: [] },
})
const answer = (o: object) =>
  ({ item_code: 'CAKE', qty: 10, uom: 'PCE', as_of: '2026-12-24', hs_code: '1905', ...o }) as unknown as Row
const row = (name: string) => [...page.at.querySelectorAll('tr')].find(r => r.textContent?.startsWith(name))
afterEach(() => page.leave())

it('opens the first agreement that could be checked, and any other by a click', async () => {
  const schemes = [scheme('PEM', null, 'No HS code'), scheme('COMESA', true), scheme('GAFTA', false)]
  page = await partOf<{ res: Row }>(ItemResult, { res: answer({ schemes }) })
  expect(page.text()).toContain('COMESA · RULES')
  expect(row('PEM')?.textContent).toContain('CANNOT CHECKNo HS code')
  expect(row('GAFTA')?.textContent).toContain('DOES NOT QUALIFY')
  await page.show({ res: answer({ schemes }) })
  const { act } = await import('react')
  await act(async () => row('GAFTA')?.click())
  expect(page.text()).toContain('GAFTA · RULES')

  // checked again for one agreement: that one is shown, though another was clicked before
  await page.show({ res: answer({ schemes: [scheme('AGADIR', true)] }) })
  expect(page.text()).toContain('AGADIR · RULES')
})

it('says what is missing: an HS code, and inputs that are not in custody', async () => {
  const missing = [{ item_code: 'SUGAR', qty_not_in_custody: 3 }]
  page = await partOf<{ res: Row }>(ItemResult, { res: answer({ hs_code: null, not_in_custody: missing }) })
  expect(page.text()).toContain('These goods have no HS code')
  expect(page.text()).toContain('SUGAR: 3')
})
