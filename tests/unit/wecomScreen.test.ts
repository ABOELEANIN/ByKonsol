import { describe, expect, it } from 'vitest'
import {
  canSaveWecom,
  fileFits,
  findConversations,
  hoursLeft,
  nameOf,
  textFits,
  type Conversation,
} from '@/features/messaging/lib/wecomScreen'

describe('the WECOM screens', () => {
  it('48 hours to answer, counted from the last message of the person', () => {
    const at = Date.parse('2026-12-23T12:00:00Z')
    expect(hoursLeft('2026-12-23T11:30:00Z', at)).toBe(48)
    expect(hoursLeft('2026-12-21T12:30:00Z', at)).toBe(1)
    expect(hoursLeft('2026-12-21T12:00:00Z', at)).toBe(0)
    expect(hoursLeft(null, at)).toBe(0)
  })
  it('WeChat counts bytes, not letters', () => {
    expect([textFits('a'.repeat(2048)), textFits('a'.repeat(2049))]).toEqual([true, false])
    expect([textFits('好'.repeat(682)), textFits('好'.repeat(683))]).toEqual([true, false])
  })
  it('files up to 16 MB', () => expect([fileFits(0), fileFits(16e6), fileFits(16e6 + 1)]).toEqual([false, true, false]))
  it('the corp id is enough to start, a relay needs https and its key', () => {
    const f = { corp_id: 'ww0123456789', secret: '', relay_url: '', relay_key: '' }
    expect(canSaveWecom(f, false)).toBe(true)
    expect(canSaveWecom({ ...f, corp_id: 'abc' }, false)).toBe(false)
    expect(canSaveWecom({ ...f, relay_url: 'https://r.example' }, false)).toBe(false)
    expect(canSaveWecom({ ...f, relay_url: 'https://r.example' }, true)).toBe(true)
    expect(canSaveWecom({ ...f, relay_url: 'http://r.example', relay_key: 'k' }, false)).toBe(false)
  })
  it('finds a conversation by its person, shipment or words', () => {
    const c = (name: string | null, more: Partial<Conversation> = {}) => ({ name, ...more }) as Conversation
    const list = [c('Li Wei', { shipment: 'FIN-0231' }), c(null, { last_body: 'Seal photo' })]
    expect(findConversations(list, 'li w')).toEqual([list[0]])
    expect(findConversations(list, 'fin-02')).toEqual([list[0]])
    expect(findConversations(list, 'seal')).toEqual([list[1]])
    expect(findConversations(list, ' ')).toEqual(list)
    expect(nameOf(list[1])).toBe('Somebody in WeChat')
  })
})
