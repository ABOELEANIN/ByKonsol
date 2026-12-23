import { describe, expect, it } from 'vitest'
import { addressesIn, firstFields, quoted, tooLarge, type ComposeSource } from '@/features/messaging/lib/compose'

const source = (last: Partial<ComposeSource['last']> = {}): ComposeSource => ({
  thread_id: 't',
  subject: 'RE: Fwd: Rates',
  last: {
    ...{ from: 'Anna@first.example', from_name: 'Anna <A>', to: ['me@example.com', 'ben@second.example'] },
    ...{ cc: ['anna@first.example', 'cc@example.com'], sent_at: null, html: null, text: 'a < b\nc' },
    ...{ message_id: 'm', attachments: [] },
    ...last,
  },
})

describe('writing an e-mail', () => {
  it('answers the sender, or the people of an own e-mail', () => {
    expect(firstFields(null, 'reply', 'me@example.com')).toEqual({ to: '', cc: '', subject: '' })
    expect(firstFields(source(), 'new', 'me@example.com')).toEqual({ to: '', cc: '', subject: '' })
    expect(firstFields(source(), 'reply', 'ME@example.com')).toEqual({
      to: 'Anna@first.example',
      cc: '',
      subject: 'Re: Rates',
    })
    const own = source({ from: 'me@example.com', to: ['ben@second.example'] })
    expect(firstFields(own, 'reply', 'me@example.com').to).toBe('ben@second.example')
    expect(firstFields(source(), 'forward', 'me@example.com')).toEqual({ to: '', cc: '', subject: 'Fwd: Rates' })
  })

  it('an answer to all leaves out the own address and nobody gets it twice', () => {
    expect(firstFields(source(), 'reply_all', 'me@example.com').cc).toBe('ben@second.example, cc@example.com')
  })

  it('quotes the earlier e-mail, with its signs made harmless', () => {
    const answer = quoted(source(), false)
    expect(answer).toContain('Anna &lt;A&gt; wrote:')
    expect(answer).toContain('<blockquote><p>a &lt; b<br>c</p></blockquote>')
    const passed = quoted(source({ html: '<p>Hi</p>' }), true)
    expect(passed).toContain('From: Anna &lt;A&gt; &lt;Anna@first.example&gt;')
    expect(passed).toContain('<blockquote><p>Hi</p></blockquote>')
    expect(quoted(source({ from_name: null }), true)).toContain('From: Anna@first.example<br>')
  })

  it('reads typed addresses and counts files together', () => {
    expect(addressesIn(' a@x.example, b@x.example;c@x.example ')).toEqual(['a@x.example', 'b@x.example', 'c@x.example'])
    const mb = 1024 * 1024
    expect(tooLarge({ name: 'a.pdf', size: 21 * mb }, 0)).toBe('a.pdf is over 20 MB')
    expect(tooLarge({ name: 'a.pdf', size: 11 * mb }, 10 * mb)).toBe('Attachments are over 20 MB in total')
    expect(tooLarge({ name: 'a.pdf', size: 10 * mb }, 10 * mb)).toBeNull()
  })
})
