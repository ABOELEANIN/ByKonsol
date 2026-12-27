import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT, normalize, type LandingContent } from '@/components/landing/content'
import { firstWords, inLanguage } from '@/components/landing/inLanguage'
import { preview } from '@/components/landing/preview'
import { settlement } from '@/components/landing/TradePreview'
import * as m from '@/components/landing/workspace/model'
import { LOCALES } from '@/infra/i18n/messages'

describe('a saved start page', () => {
  const saved = () => {
    const { extras: _new, ...first } = structuredClone(DEFAULT_CONTENT)
    first.hero.title1 = 'LOGISTICS'
    first.hero.title2 = 'My own second line'
    return first
  }

  it('gets the new texts, and keeps the words of its owner', () => {
    const page = normalize(saved())
    expect(page.hero.title1).toBe(DEFAULT_CONTENT.hero.title1)
    expect(page.hero.title2).toBe('My own second line')
    expect(page.extras).toEqual(DEFAULT_CONTENT.extras)
    const { pricing: _later, ...older } = DEFAULT_CONTENT.extras // saved before the page had prices
    expect(normalize({ ...saved(), extras: older }).extras.pricing).toEqual(DEFAULT_CONTENT.extras.pricing)
  })

  it('no longer says SaaS in the line above the headline', () => {
    const page = saved()
    page.hero.eyebrow = 'B2B SAAS · OMS/LMS · SUPPLY CHAIN'
    expect(normalize(page).hero.eyebrow).toBe('Results-as-a-Service · OMS/LMS · Supply chain')
  })

  it('is left alone once it was saved with the new design', () => {
    const page = normalize({ ...saved(), extras: DEFAULT_CONTENT.extras })
    expect(page.hero.title1).toBe('LOGISTICS')
  })
})

describe('the V6 preview on a page saved before it', () => {
  const zones = (page: LandingContent) => {
    const s = page.sections.find(x => x.id === 'cdz')
    if (s?.type !== 'zones') throw new Error('no customs section')
    return s
  }
  const old = () => {
    const { previewRevision: _new, ...page } = structuredClone(DEFAULT_CONTENT)
    const s = zones(page)
    const { label, title, sub, items } = preview.previous
    Object.assign(s, { label, title, sub })
    s.items = items.map(i => ({ ...i, id: `old-${i.code}`, name: `My ${i.code}`, color: '#123456' }))
    page.extras.topics = page.extras.topics.filter(x => x !== preview.topic)
    return page
  }

  it('gets the new texts and the three new modules once', () => {
    const page = normalize(old())
    expect(zones(page)).toMatchObject({ label: preview.label, title: preview.title, sub: preview.sub })
    expect(zones(page).items).toHaveLength(12)
    expect(zones(page).items.map(i => i.code)).toEqual(preview.items.map(i => i.code))
    expect(zones(page).items[1]).toMatchObject({ name: 'My DRW', color: '#123456' })
    expect(page.extras.topics).toContain(preview.topic)
    zones(page).items.pop()
    expect(zones(normalize(page)).items).toHaveLength(11)
  })

  it('keeps the words of its owner', () => {
    const page = old()
    zones(page).title = 'My title'
    zones(page).items[0].example = 'My example'
    zones(page).items.pop()
    expect(zones(normalize(page)).title).toBe('My title')
    expect(zones(normalize(page)).items[0].example).toBe('My example')
  })

  it('counts the charge of each month and the tax on it', () => {
    expect(settlement(3)).toEqual([
      [120000, 10000, 450, 63, 130513],
      [80000, 5000, 225, 31.5, 85256.5],
    ])
  })
})

describe('the first words of the start page', () => {
  it('are there in every language', () => {
    for (const code of LOCALES) {
      const say = firstWords(code)
      if (code !== 'en') expect(say('Request Demo'), code).not.toBe('Request Demo')
      expect(say('Words of the owner')).toBe('Words of the owner')
    }
  })

  it('change in the page of the visitor only', () => {
    expect(inLanguage(DEFAULT_CONTENT, 'en')).toEqual(DEFAULT_CONTENT)
    expect(inLanguage(DEFAULT_CONTENT, 'fr').hero.title1).toBe('Gratuit')
    expect(DEFAULT_CONTENT.hero.title1).toBe('Free')
  })
})

describe('the sample workspace', () => {
  const tasks = m.startTasks()

  it('takes the updates of an external organization', () => {
    const done = m.applyPayload(m.samplePayload('CARRIER', tasks), 'CARRIER', tasks)
    expect(done).toMatchObject({ count: 1 })
    expect('tasks' in done && done.tasks[1].status).toBe('DONE')
    expect(tasks[1].status).toBe('IN_PROGRESS')
  })

  it('says what is wrong with a message', () => {
    const problem = (text: string) => m.applyPayload(text, 'CARRIER', tasks)
    const message = (updates: unknown) => JSON.stringify({ shipment: m.SHIPMENT, from: 'CARRIER', updates })
    const mine = { step: 'Confirm vessel arrival', status: 'DONE' }
    expect(problem('{')).toHaveProperty('problem', expect.stringContaining('Invalid JSON'))
    for (const text of ['null', '{}', message([]), message('all')])
      expect(problem(text)).toHaveProperty('problem', expect.stringContaining('Check the shipment'))
    for (const updates of [
      [null],
      [mine, mine],
      [{ ...mine, status: 'toString' }],
      [{ ...mine, step: 'Receive goods' }],
    ])
      expect(problem(message(updates))).toHaveProperty('problem', expect.stringContaining('Each step'))
  })

  it('moves steps, knows used names and writes a table as CSV', () => {
    expect(m.moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(m.moved(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
    expect(m.taken(['Units'], 'units')).toBe(true)
    expect(m.taken(['Units'], 'Unit')).toBe(false)
    expect(m.tableCsv(m.startTables()[0])).toBe('Shipment,Destination,Units,ETA\r\nSH-2841,Alexandria,1000,2027-01-18')
  })
})
