// Texts of the app outside a screen: files and messages, in the language of the person
import { afterEach, expect, it, vi } from 'vitest'
import { screenSpeaker, speaker } from '@/infra/i18n/speaker'
import { downloadCsv } from '@/shared/lib/download'

afterEach(() => vi.unstubAllGlobals())

it('says a text in the language, line by line; an unknown language and an unknown word stay English', async () => {
  const say = await speaker('fr')
  expect(say('Save\nCancel')).toBe('Enregistrer\nAnnuler')
  expect(say('Frobnicate')).toBe('Frobnicate')
  expect((await speaker('xx'))('Save')).toBe('Save')
  expect((await speaker(null))('Save')).toBe('Save')
  expect((await screenSpeaker())('Save')).toBe('Save')
})

it('a CSV file has the headings and words of the screen; numbers and codes stay', async () => {
  const link = { href: '', download: '', click: vi.fn() }
  vi.stubGlobal('document', { cookie: 'byk_lang=fr', createElement: () => link })
  let saved: Blob | undefined
  vi.spyOn(URL, 'createObjectURL').mockImplementation(b => ((saved = b as Blob), 'blob:1'))
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  await downloadCsv('claims', [{ CURRENCY: 'EUR', AMOUNT: 12.5, STATUS: 'Saved' }])
  expect(link.click).toHaveBeenCalled()
  expect(await saved?.text()).toMatch(/DEVISE,MONTANT,STATUT\r\nEUR,12.5,Enregistré/)
})
