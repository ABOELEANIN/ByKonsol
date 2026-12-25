import { describe, expect, it, vi } from 'vitest'
import { addPlaceNames, placeName } from '@/features/my-map/lib/placeNames'

vi.mock('@/infra/cache/mapAnswers', () => ({ mapRpc: vi.fn() }))

const page = { documentElement: { lang: 'en' } }
vi.stubGlobal('document', page)

describe('placeName', () => {
  it('gives the name in the language of the page, else the English one', () => {
    addPlaceNames('ar', 'EG', { 'Suhaj International Airport': 'مطار سوهاج الدولي' })
    page.documentElement.lang = 'ar'
    expect(placeName('EG', 'Suhaj International Airport')).toBe('مطار سوهاج الدولي')
    expect(placeName('EG', 'Unknown Port')).toBe('Unknown Port')
    expect(placeName('SD', 'Suhaj International Airport')).toBe('Suhaj International Airport')
    page.documentElement.lang = 'fr'
    expect(placeName('EG', 'Suhaj International Airport')).toBe('Suhaj International Airport')
  })
  it('keeps names that came earlier', () => {
    addPlaceNames('de', 'EG', { Cairo: 'Kairo' })
    addPlaceNames('de', 'EG', { Alexandria: 'Alexandria' })
    page.documentElement.lang = 'de'
    expect(placeName('EG', 'Cairo')).toBe('Kairo')
  })
})
