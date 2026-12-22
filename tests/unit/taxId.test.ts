// A new organization is saved only with a tax ID or with the answer that it has none.
import { describe, expect, it } from 'vitest'
import { taxAnswered } from '@/shared/lib/taxId'

describe('taxAnswered', () => {
  it.each(['', '   ', '-----', '1234', '12-34'])('asks again for %j', tax =>
    expect(taxAnswered({ tax, none: false })).toBe(false),
  )
  it.each(['100261175', '100-261-175', 'DE 811 907 980', '91310000MA1FL4B24X'])('accepts %j', tax =>
    expect(taxAnswered({ tax, none: false })).toBe(true),
  )
  it('accepts the answer that there is none', () => expect(taxAnswered({ tax: '', none: true })).toBe(true))
})
