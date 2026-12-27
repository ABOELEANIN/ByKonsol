// @vitest-environment jsdom
// A report on the paper of the organization, in Arabic or English whatever the screen speaks.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
const { typed } = vi.hoisted(() => ({ typed: { Nuwaiba: 'نويبع' } as Record<string, string> }))
vi.mock('@/infra/i18n/shown', async real => ({
  ...(await real<object>()),
  typedIn: async (language: string) => (text: string) => (language === 'ar' ? typed[text] : undefined) ?? text,
}))
import { printReport } from '@/features/documents/lib/printReport'

const written: string[] = []
const paper = {
  document: {
    open: vi.fn(),
    close: vi.fn(),
    write: (html: string) => written.push(html),
    images: [],
  },
  close: vi.fn(),
}
const flash = vi.fn()
const report = {
  title: 'Settlements',
  parts: [
    {
      title: 'Payments',
      heads: ['Payment', 'Total'],
      rows: [
        ['Payment <b>', 1234.5],
        [{ say: ['Not paid', 'Disputed'] }, null],
      ],
    },
  ],
}
beforeEach(() => {
  vi.clearAllMocks()
  written.length = 0
  client.db = fakeDb({ 'rpc.fn_doc_settings_get': { settings: {} } }).db
  vi.spyOn(window, 'open').mockReturnValue(paper as unknown as Window)
})

describe('a printed report', () => {
  it('is said in Arabic from the right, with typed texts and numbers as they are', async () => {
    await printReport({ ...report, language: 'ar' }, flash)
    const [html = ''] = written
    expect(html).toContain('dir="rtl"')
    expect(html).toContain('<h2>المدفوعات</h2>')
    expect(html).toContain('<td>Payment &lt;b&gt;</td>')
    expect(html).toContain('1,234.5</td>')
    expect(html).toContain('غير مدفوع<br>معترض عليه')
    expect(flash).not.toHaveBeenCalled()
  })
  it('shows the name of a port in the language of the paper', async () => {
    const ports = [{ title: 'PORTS OF FILING', heads: ['Port', 'Code'], rows: [['Nuwaiba', 'EGNUW']] }]
    await printReport({ title: 'Settlements', parts: ports, language: 'ar' }, flash)
    expect(written[0]).toContain('<td>نويبع</td><td>EGNUW</td>')
    await printReport({ title: 'Settlements', parts: ports, language: 'en' }, flash)
    expect(written[1]).toContain('<td>Nuwaiba</td>')
  })
  it('is said in English from the left', async () => {
    await printReport({ ...report, language: 'en' }, flash)
    expect(written[0]).toContain('dir="ltr"')
    expect(written[0]).toContain('Not paid<br>Disputed')
  })
  it('says why nothing was printed', async () => {
    client.db = fakeDb({ 'rpc.fn_doc_settings_get': { error: { message: 'Not allowed' } } }).db
    await printReport({ ...report, language: 'en' }, flash)
    expect(paper.close).toHaveBeenCalled()
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    vi.mocked(window.open).mockReturnValue(null)
    await printReport({ ...report, language: 'en' }, flash)
    expect(flash).toHaveBeenLastCalledWith('Allow pop-ups for this site to print', false)
  })
})
