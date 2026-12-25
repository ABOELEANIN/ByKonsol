// @vitest-environment jsdom
// A law read in another language: the reader sees that the text is a translation, and gets the English text on request
import { expect, it, vi } from 'vitest'

const reader = vi.hoisted(() => ({ language: 'en' }))
vi.mock('@/infra/i18n/client', () => ({ useLocale: () => reader.language, useT: () => (s: string) => s }))
import { Instrument } from '@/features/platform/components/legal/LegalRegistry'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const law = {
  ...{ inst_id: 'law-1', title_en: 'Customs Law', title_ar: 'قانون الجمارك', status: 'in_force', source_tier: 'A' },
  ...{ confidence: 'high', authoritative_lang: 'ar', domain_tags: [], source_urls: [], amends: [] },
}
async function lawIn(language: string) {
  reader.language = language
  const note = { body_md: 'Goods wait 30 days.' }
  const server = fakeDb({ 'rpc.fn_lex_instrument': { current: law, history: [], changes: [], note } })
  return partOf(Instrument, { supabase: server.db as never, id: 'law-1', onClose: () => {} })
}

it('says that a law is translated, and shows the English text without translating it', async () => {
  const part = await lawIn('de')
  expect(document.body.textContent).toContain('Only the official text of the law counts')
  const text = () => [...document.querySelectorAll('div')].filter(d => d.textContent === 'Goods wait 30 days.').at(-1)
  expect(text()?.getAttribute('translate')).toBeNull()
  await part.press('SHOW ENGLISH TEXT')
  expect(text()?.getAttribute('translate')).toBe('no')
  await part.press('SHOW TRANSLATION')
  expect(text()?.getAttribute('translate')).toBeNull()
  await part.leave()
})

it('shows an Arabic reader the official title only, and an English reader no word about a translation', async () => {
  const arabic = await lawIn('ar')
  expect(arabic.text()).toContain('قانون الجمارك')
  expect(arabic.text()).not.toContain('Customs Law')
  await arabic.leave()
  const english = await lawIn('en')
  expect(english.text()).toContain('Customs Law')
  expect(english.text()).not.toContain('Translated by AI')
  await english.leave()
})
