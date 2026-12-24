// @vitest-environment jsdom
// Writing an e-mail: to whom, with which files, and what happens when it is refused.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Composer from '@/features/messaging/components/Composer'
import type { ComposeMode, ComposeSource } from '@/features/messaging/lib/compose'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
let reply: () => Promise<Response>
let asked: ReturnType<typeof vi.fn>
const onSent = vi.fn()
const onClose = vi.fn()
beforeEach(() => {
  server = fakeDb({}, { id: 'u1' })
  backend.is = server.db
  reply = async () => Response.json({ ok: true, thread_id: 't9' })
  asked = vi.fn(() => reply())
  vi.stubGlobal('fetch', asked)
  onSent.mockClear()
  onClose.mockClear()
})
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
})

const source: ComposeSource = {
  thread_id: 't1',
  subject: 'Re: Bill of lading',
  last: {
    ...{ from: 'ali@x.com', from_name: 'Ali', to: ['ops@nile.com', 'mona@x.com'], cc: ['sara@x.com'] },
    ...{ sent_at: '2026-12-24T08:00:00Z', html: null, text: 'Please <check>', message_id: 'm1' },
    attachments: [
      { name: 'bl.pdf', size: 2000 },
      { name: 'invoice.pdf', size: 3000 },
    ],
  },
}
const write = async (mode: ComposeMode, from: ComposeSource | null = source) => {
  const mailbox = { kind: 'shared' as const, id: 'b1', email: 'ops@nile.com', label: 'Operations' }
  page = await partOf(Composer, { mailbox, source: from, mode, companyId: 'c1', onClose, onSent })
}
const mail = () => JSON.parse(asked.mock.lastCall?.[1].body)
const box = (label: string) => page.at.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
const file = (name: string, size = 5) => {
  const f = new File(['hello'], name, { type: 'application/pdf' })
  Object.defineProperty(f, 'size', { value: size })
  return f
}
const attach = async (...files: File[]) => {
  const input = page.at.querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })))
}

it('a new e-mail needs somebody to go to, and goes with its files', async () => {
  await write('new', null)
  expect(page.button('SEND')?.disabled).toBe(true)
  await page.type('ali@x.com; mona@x.com', 'input[aria-label=TO]')
  await page.press('CC / BCC')
  await page.type('boss@x.com', 'input[aria-label=BCC]')
  await page.type('Rates', 'input[aria-label=SUBJECT]')
  await attach(file('rate#1.pdf'))
  await page.press('SEND')
  expect(mail()).toMatchObject({
    ...{ kind: 'shared', mailbox_id: 'b1', thread_id: null, mode: 'new', subject: 'Rates', forward_files: [] },
    ...{ to: ['ali@x.com', 'mona@x.com'], cc: [], bcc: ['boss@x.com'] },
  })
  expect(mail().attachments).toMatchObject([{ name: 'rate#1.pdf', mime: 'application/pdf' }])
  expect(mail().attachments[0].path).toMatch(/^c1\/outbox\/u1\/\d+-rate_1\.pdf$/)
  expect(onSent).toHaveBeenCalledWith({ thread_id: 't9' })
})

it('an answer to all goes to the others and not to the mailbox itself, with the earlier text under it', async () => {
  await write('reply_all')
  expect([box('TO')?.value, box('CC')?.value, box('SUBJECT')?.value]).toEqual([
    ...['ali@x.com', 'mona@x.com, sara@x.com', 'Re: Bill of lading'],
  ])
  await page.press('SEND')
  expect(mail()).toMatchObject({ thread_id: 't1', mode: 'reply_all', forward_files: [] })
  expect(mail().html).toContain('Please &lt;check&gt;')
})

it('a forwarded e-mail takes along only the files that stay ticked', async () => {
  await write('forward')
  await page.type('boss@x.com', 'input[aria-label=TO]')
  await page.press('📎 bl.pdf')
  await page.press('SEND')
  expect(mail().subject).toBe('Fwd: Bill of lading')
  expect(mail().forward_files).toEqual([{ message_id: 'm1', index: 1 }])
})

it('a refused e-mail stays open with the reason', async () => {
  await write('reply')
  reply = async () => Response.json({ ok: false, error: 'Mailbox is not connected' })
  await page.press('SEND')
  expect(page.text()).toContain('Mailbox is not connected')
  reply = async () => Response.json({ ok: false })
  await page.press('SEND')
  expect(page.text()).toContain('Could not send')
  reply = async () => Promise.reject(new Error('No connection'))
  await page.press('SEND')
  expect(page.text()).toContain('No connection')
  expect(onSent).not.toHaveBeenCalled()
  expect(page.button('SEND')?.disabled).toBe(false)
})

it('files that are too large or refused are named; the others are removed again when the e-mail is discarded', async () => {
  await write('new', null)
  const MB = 1024 * 1024
  server.answers['storage.upload'] = (c: { value: unknown }) =>
    String((c.value as unknown[])[0]).endsWith('bad.pdf') ? { error: { message: 'No room' } } : {}
  await attach(file('huge.pdf', 21 * MB), file('bad.pdf'), file('one.pdf', 15 * MB), file('two.pdf', 6 * MB))
  const said = [...page.at.querySelectorAll('[role=alert]')].map(e => e.textContent)
  expect(said).toEqual([
    'huge.pdf is over 20 MB',
    'Could not upload bad.pdf: No room',
    'Attachments are over 20 MB in total',
  ])
  expect(page.text()).toContain('one.pdf')
  await attach(file('three.pdf'))
  expect(page.at.querySelectorAll('[role=alert]')).toHaveLength(0)
  await page.press('remove')
  expect(page.text()).not.toContain('one.pdf')
  await page.press('DISCARD')
  expect((server.last('storage', 'remove') as string[][])[0][0]).toMatch(/three\.pdf$/)
  expect(onClose).toHaveBeenCalled()
})

it('a file dropped on the message is attached, and one that misses it does not leave the page', async () => {
  await write('new', null)
  const drag = (type: string, files: File[]) =>
    Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files } })
  const area = page.at.querySelector('.byk-compose-body')!.parentElement!.parentElement!
  await act(async () => void area.dispatchEvent(drag('dragenter', [])))
  expect(page.text()).toContain('Drop files to attach them')
  await act(async () => void area.dispatchEvent(drag('drop', [file('dropped.pdf')])))
  expect(page.text()).toContain('dropped.pdf')
  expect(page.text()).not.toContain('Drop files to attach them')
  const missed = drag('drop', [file('x.pdf')])
  window.dispatchEvent(missed)
  expect(missed.defaultPrevented).toBe(true)
})

it('the buttons above the text make it bold, a list, a quote and a link', async () => {
  await write('reply')
  const ask = vi.spyOn(window, 'prompt').mockReturnValue(null)
  for (const name of ['B', 'I', 'QUOTE', '• LIST', '1. LIST', 'LINK']) await page.press(name)
  expect(ask).toHaveBeenCalled()
  await page.press('SEND')
  expect(mail().html).toContain('<ol')
})
