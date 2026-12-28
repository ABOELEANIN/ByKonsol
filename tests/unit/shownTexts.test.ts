import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/infra/i18n/name-source', () => ({ SB_URL: 'https://db.example', SB_KEY: 'public' }))
import { addTranslation, buildDict, setLanguage, translateShown } from '@/infra/i18n/lookup'
import { forgetShown, isTyped, screenLanguage, shownAsker, shownText, typedIn } from '@/infra/i18n/shown'
import { typingFetch } from '@/infra/supabase/safeErrors'

const answer = (rows: unknown) => new Response(JSON.stringify(rows), { status: 200 })
const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.useFakeTimers()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  forgetShown()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('texts in the language of the viewer', () => {
  it('asks once for all texts of the screen and remembers the answers', async () => {
    fetchMock.mockImplementation(async () => answer([{ t: 'قلم', v: 'Pen' }]))
    const onNew = vi.fn()
    const asker = shownAsker('en', async () => 'jwt', onNew)
    asker.ask('قلم')
    asker.ask('Blue box')
    asker.ask('قلم')
    asker.ask('AB-1200')
    await vi.advanceTimersByTimeAsync(300)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ p_texts: ['قلم', 'Blue box'], p_lang: 'en' })
    expect(onNew).toHaveBeenCalledTimes(1)
    expect(shownText(' قلم ')).toBe('Pen')
    expect(shownText('Blue box')).toBe('Blue box')
  })

  it('keeps interface words, and shows typed texts between them', async () => {
    fetchMock.mockImplementation(async () => answer([{ t: 'Blue box', v: 'Boîte bleue' }]))
    const asker = shownAsker('fr', async () => 'jwt', vi.fn())
    setLanguage('fr')
    const words = buildDict('fr', {})
    addTranslation(words, 'Test word', 'Mot')
    const show = (s: string) => translateShown(words, s, asker.ask)
    expect(show('Test word · Blue box')).toBe('Mot · Blue box')
    await vi.advanceTimersByTimeAsync(300)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).p_texts).toEqual(['Blue box'])
    expect(show('Test word · Blue box')).toBe('Mot · Boîte bleue')
    expect(show('BLUE BOX')).toBe('BOÎTE BLEUE')
    setLanguage('en')
  })

  it('keeps a heading in capitals on an English screen when somebody typed the same words in small letters', async () => {
    fetchMock.mockImplementation(async () => answer([{ t: 'GOODS & SERVICES', v: 'Goods & Services' }]))
    const asker = shownAsker('en', async () => 'jwt', vi.fn())
    const show = (s: string) => translateShown(buildDict('en', {}), s, asker.ask)
    show('GOODS & SERVICES')
    await vi.advanceTimersByTimeAsync(300)
    expect(show('GOODS & SERVICES')).toBe('GOODS & SERVICES')
    expect(show('Goods & services')).toBe('Goods & Services')
  })

  it('asks for a whole sentence, also when a part of it is an interface word, and shows that translation', async () => {
    const law = 'Agreement on trade in goods between the countries of the region — Egypt · in force since 2004'
    fetchMock.mockImplementation(async () => answer([{ t: law, v: 'Accord complet' }]))
    const asker = shownAsker('fr', async () => 'jwt', vi.fn())
    setLanguage('fr')
    const words = buildDict('fr', {})
    addTranslation(words, 'Egypt', 'Égypte')
    const show = (s: string) => translateShown(words, s, asker.ask)
    show(law)
    await vi.advanceTimersByTimeAsync(300)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).p_texts).toContain(law)
    expect(show(law)).toBe('Accord complet')
    setLanguage('en')
  })

  it('asks nothing for a visitor', async () => {
    const asker = shownAsker('fr', async () => null, vi.fn())
    asker.ask('Pen')
    await vi.advanceTimersByTimeAsync(300)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('leaves codes, numbers and addresses alone', () => {
    expect(['AB-1200', '12.5', 'a@example.com', 'https://example.com/a', '—'].filter(isTyped)).toEqual([])
    expect(['Pen', 'قلم', '箱', 'Box 12'].every(isTyped)).toBe(true)
  })
})

describe('the language a person types in', () => {
  it('comes from the cookie of the language switch', () => {
    expect(screenLanguage('a=1; byk_lang=zh-CN; b=2')).toBe('zh-CN')
    expect(screenLanguage('byk_lang=<x>')).toBeNull()
    expect(screenLanguage('')).toBeNull()
  })

  it('goes along when something is saved, and not when it is read', async () => {
    fetchMock.mockImplementation(async () => answer([]))
    const f = typingFetch(() => 'ar')
    await f('https://db.example/rest/v1/rpc/fn_item_save', { method: 'POST', headers: { apikey: 'k' } })
    await f('https://db.example/rest/v1/steps', { method: 'GET' })
    await f('https://db.example/auth/v1/token', { method: 'POST' })
    const sent = fetchMock.mock.calls.map(c => new Headers(c[1]?.headers).get('x-byk-lang'))
    expect(sent).toEqual(['ar', null, null])
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('apikey')).toBe('k')
  })
})

describe('texts for a paper in another language', () => {
  it('asks once for each name and leaves codes and unknown names as they are', async () => {
    fetchMock.mockImplementation(async () => answer([{ t: 'Nuwaiba', v: 'نويبع' }]))
    const say = await typedIn('ar', ['Nuwaiba', 'Nuwaiba', 'Blue box', 'AB-1200'], async () => 'jwt')
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      p_texts: ['Nuwaiba', 'Blue box'],
      p_lang: 'ar',
    })
    expect(['Nuwaiba', 'Blue box', 'AB-1200'].map(say)).toEqual(['نويبع', 'Blue box', 'AB-1200'])
  })
  it('asks for many names in parts, and keeps the typed names without a connection', async () => {
    fetchMock.mockImplementation(async () => answer([]))
    const many = Array.from({ length: 201 }, (_, i) => `Name ${i}`)
    await typedIn('ar', many, async () => 'jwt')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    fetchMock.mockRejectedValue(new Error('offline'))
    expect((await typedIn('ar', ['Nuwaiba'], async () => 'jwt'))('Nuwaiba')).toBe('Nuwaiba')
    fetchMock.mockClear()
    await typedIn('ar', ['Nuwaiba'], async () => null)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
