// ASC-18 (docs/security/framework.md): request bodies are size-limited JSON objects.
import { describe, expect, it } from 'vitest'
import { jsonBody } from '@/infra/http/body'

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request('http://localhost/api/x', { method: 'POST', body, headers })

describe('jsonBody', () => {
  it('returns a JSON object', async () => expect(await jsonBody(post('{"a":1}'))).toEqual({ a: 1 }))
  it('refuses arrays, strings and bad JSON', async () => {
    expect(await jsonBody(post('[1,2]'))).toEqual({})
    expect(await jsonBody(post('"x"'))).toEqual({})
    expect(await jsonBody(post('{bad'), { fallback: null })).toBeNull()
  })
  it('refuses a body over the limit, by header or by real size', async () => {
    expect(await jsonBody(post('{"a":"' + 'x'.repeat(200) + '"}'), { max: 100 })).toEqual({})
    expect(await jsonBody(post('{}', { 'content-length': '5000000' }))).toEqual({})
  })
})
