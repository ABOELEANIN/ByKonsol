// Calls to WeCom: every way it can stay silent or refuse has words that a person understands.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as wecom from '@/features/messaging/lib/wecom'

vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => ({}) }))
let n = 0
/** New keys each time: a pass is kept for the keys that it belongs to. */
const keys = (more: object = {}) =>
  ({ corp_id: 'ww1', token: 't', aes_key: 'k', secret: `s${n++}`, ...more }) as wecom.WecomKeys
const says = (answers: Record<string, unknown>) =>
  vi.stubGlobal('fetch', async (url: URL) => {
    const got = answers[String(url.pathname.split('/cgi-bin/')[1])]
    if (got === undefined) throw new Error('no answer')
    return got instanceof Response ? got.clone() : Response.json(got)
  })
const PASS = { gettoken: { access_token: 'pass' } }
afterEach(() => vi.unstubAllGlobals())

describe('asking WeCom', () => {
  it('without a secret nothing is asked', async () => {
    const none = keys({ secret: '' })
    expect(await wecom.kfAccounts(none)).toEqual({ error: 'WeCom is not connected yet' })
    expect(await wecom.kfDownload(none, 'm')).toBeNull()
  })
  it.each([
    ['silence', {}, {}, 'WeCom did not answer'],
    ['silence of the relay', {}, { relay_url: 'https://relay.example' }, /relay server did not answer/],
    ['a refusal without a reason', { gettoken: { errcode: 7 } }, {}, 'WeCom: no reason given (7)'],
    ['a refusal with a reason', { gettoken: { errcode: 7, errmsg: 'bad' } }, {}, 'WeCom: bad (7)'],
    ['something else than an answer', { ...PASS, 'kf/account/list': new Response('<html>') }, {}, /did not answer/],
    ['an answer without a result', { ...PASS, 'kf/account/list': {} }, {}, /did not answer/],
  ])('%s is told', async (_, answers, more, error) => {
    says(answers)
    const said = (await wecom.kfAccounts(keys(more))).error
    if (error instanceof RegExp) expect(said).toMatch(error)
    else expect(said).toBe(error)
  })
  it('empty answers are empty lists', async () => {
    const ok = { errcode: 0 }
    says({ ...PASS, 'kf/account/list': ok, 'kf/customer/batchget': ok, 'media/upload': ok })
    expect(await wecom.kfAccounts(keys())).toEqual({ data: [] })
    expect(await wecom.nicknames(keys(), [])).toEqual(new Map())
    expect(await wecom.nicknames(keys(), ['a'])).toEqual(new Map())
    says({ ...PASS, 'kf/customer/batchget': { ...ok, customer_list: [{ external_userid: 'a' }] } })
    expect(await wecom.nicknames(keys(), ['a'])).toEqual(new Map([['a', '']]))
  })
  it('a file that is an error message is no file', async () => {
    const given = (type: string, status = 200) =>
      says({ ...PASS, 'media/get': new Response('abc', { status, headers: { 'content-type': type } }) })
    given('application/json')
    expect(await wecom.kfDownload(keys(), 'm')).toBeNull()
    given('image/png', 500)
    expect(await wecom.kfDownload(keys(), 'm')).toBeNull()
    given('image/png')
    expect(await wecom.kfDownload(keys(), 'm')).toMatchObject({ mime: 'image/png' })
  })
  it('a field of a message, sealed in CDATA or not', () => {
    expect(wecom.xmlField('<Token>a</Token>', 'Token')).toBe('a')
    expect(wecom.xmlField('<Token><![CDATA[b]]></Token>', 'Token')).toBe('b')
    expect(wecom.xmlField('<Token>a', 'Token')).toBe('')
    expect(wecom.unseal({ aes_key: 'x', corp_id: 'ww1' }, 'broken')).toBeNull()
  })
})
