import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT, normalize } from '@/components/landing/content'
import { firstWords, inLanguage } from '@/components/landing/inLanguage'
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
  })

  it('is left alone once it was saved with the new design', () => {
    const page = normalize({ ...saved(), extras: DEFAULT_CONTENT.extras })
    expect(page.hero.title1).toBe('LOGISTICS')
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
