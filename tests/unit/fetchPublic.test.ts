// A web address from user data: only public https addresses are called, with a size limit (CWE-918).
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const net = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('node:https', () => ({ request: net.request, default: { request: net.request } }))
import { callPublic, fetchPublic, publicHttpsUrl } from '@/infra/http/fetchPublic'

const sent: string[] = []
/** The next request gets this answer, or fails when there is none. */
function answer(status?: number, body = '', headers: Record<string, string> = {}) {
  net.request.mockImplementation((_url: URL, _options: object, done: (res: Readable) => void) => {
    const req = Object.assign(new EventEmitter(), {
      end: (text?: string) => {
        if (text) sent.push(text)
        if (status === undefined) req.emit('error', new Error('ENOTFOUND'))
        else done(Object.assign(Readable.from([Buffer.from(body)]), { statusCode: status, headers }))
      },
    })
    return req
  })
}
beforeEach(() => {
  net.request.mockReset()
  sent.length = 0
})

const refused = [
  'not an address',
  'http://example.com/',
  'https://user:pass@example.com/',
  'https://example.com:8443/',
  'https://localhost/',
  'https://metadata.google.internal/',
  'https://10.0.0.5/',
  'https://[::1]/',
]

describe('addresses', () => {
  it('accepts a public https address', () =>
    expect(publicHttpsUrl('https://example.com/a')?.hostname).toBe('example.com'))
  it.each(refused)('never calls %s', async raw => {
    answer(200, 'secret')
    expect(await callPublic(raw, { maxBytes: 100 })).toBeNull()
    expect(await fetchPublic(raw, { maxBytes: 100 })).toBeNull()
    expect(net.request).not.toHaveBeenCalled()
  })
})

describe('callPublic', () => {
  it('sends the call through the address check and gives back any status', async () => {
    answer(422, 'no such order')
    const res = await callPublic('https://hooks.example.com/x', { method: 'POST', body: '{"a":1}', maxBytes: 100 })
    expect(res).toEqual({ status: 422, text: 'no such order' })
    expect(sent).toEqual(['{"a":1}'])
    expect(net.request.mock.calls[0][1]).toMatchObject({ method: 'POST', lookup: expect.any(Function) })
  })
  it('does not follow a redirect', async () => {
    answer(302, '', { location: 'https://10.0.0.5/' })
    expect((await callPublic('https://hooks.example.com/x', { maxBytes: 100 }))?.status).toBe(302)
    expect(net.request).toHaveBeenCalledTimes(1)
  })
  it('drops an answer over the size limit', async () => {
    answer(200, 'x'.repeat(101))
    expect(await callPublic('https://hooks.example.com/x', { maxBytes: 100 })).toEqual({ status: 200, text: '' })
  })
  it('is null when the service was not reached', async () => {
    answer()
    expect(await callPublic('https://hooks.example.com/x', { maxBytes: 100 })).toBeNull()
  })
})

describe('fetchPublic', () => {
  it('returns the file', async () => {
    answer(200, 'file')
    expect(Buffer.from((await fetchPublic('https://files.example.com/a', { maxBytes: 100 }))!).toString()).toBe('file')
  })
  it.each([
    ['a redirect', 302, {}],
    ['an announced size over the limit', 200, { 'content-length': '101' }],
  ])('refuses %s', async (_what, status, headers) => {
    answer(status, 'x', headers as Record<string, string>)
    expect(await fetchPublic('https://files.example.com/a', { maxBytes: 100 })).toBeNull()
  })
})
