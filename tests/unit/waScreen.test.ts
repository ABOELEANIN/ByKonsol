import { describe, expect, it } from 'vitest'
import { fmtPhone, isPhone, linkAddress, matching, type WaMessage } from '@/features/messaging/lib/waScreen'

const message = (p: Partial<WaMessage>) =>
  ({
    ...{ body: null, phone: '201001234567', media_name: null, shipments: null, users: null },
    ...p,
  }) as WaMessage

it('a phone has at least 8 digits, whatever stands between them', () => {
  expect(['+20 100 123', '+20 100 12', '', 'abcdefgh'].map(isPhone)).toEqual([true, false, false, false])
  expect(fmtPhone('201001234567')).toBe('+201001234567')
})

it('the link opens WhatsApp with the message typed in, once the portal has a number', () => {
  expect(linkAddress('4915', '012345')).toBe('https://wa.me/4915?text=LINK%20012345')
  expect(linkAddress(null, '012345')).toBe('')
})

describe('the search in the messages', () => {
  const list = [
    message({ id: 'a', body: 'Photo of the seal' }),
    message({ id: 'b', shipments: { reference: 'FIN-0231' } }),
    message({ id: 'c', users: { full_name: 'Mona' }, media_name: 'Seal.pdf' }),
  ]
  const found = (q: string) => matching(list, q).map(m => m.id)
  it('looks in text, shipment, person, phone and file, without regard to capitals', () => {
    expect(found('SEAL')).toEqual(['a', 'c'])
    expect(found(' fin-02 ')).toEqual(['b'])
    expect(found('mona')).toEqual(['c'])
    expect(found('20100')).toEqual(['a', 'b', 'c'])
    expect(found('none')).toEqual([])
  })
  it('shows all without a word', () => expect(found('  ')).toEqual(['a', 'b', 'c']))
})
