import { describe, expect, it } from 'vitest'
import * as d from '@/features/documents/lib/docDraft'
import { docTypesOf, type DocSettings } from '@/features/documents/lib/doc-letterhead'

const company = { name: 'Nile Foods', name_local: 'أغذية النيل', phone: '1', email: 'a@example.com', tax_id: '9' }

describe('changes to the document settings', () => {
  it('starts from what is saved, or the first time from the details of the organization', () => {
    const saved: DocSettings = { paper: 'A5' }
    expect(d.firstDraft({ settings: saved, saved: true, company, organization_name: 'X' })).toBe(saved)
    expect(d.firstDraft({ settings: saved, saved: false, company, organization_name: 'X' })).toEqual({
      paper: 'A5',
      header: { name: 'Nile Foods', name2: 'أغذية النيل', lines: '1\na@example.com\nTax ID: 9' },
      footer: { center: 'Nile Foods' },
    })
    const bare = d.firstDraft({ settings: {}, saved: false, company: { name_local: '' }, organization_name: 'X' })
    expect(bare).toEqual({ header: { name: 'X', name2: '', lines: '' }, footer: { center: 'X' } })
  })

  it('changes a part of the default or of one document type, and leaves the rest', () => {
    const s: DocSettings = { header: { name: 'A', line: true }, types: { inv: { paper: 'A5' } } }
    expect(d.patchPart(s, '', 'header', { name: 'B' }).header).toEqual({ name: 'B', line: true })
    const own = d.patchPart(s, 'inv', 'header', { name: 'C' })
    expect(own.header).toEqual(s.header)
    expect(own.types?.inv).toEqual({ paper: 'A5', header: { name: 'C' } })
    expect(d.patchType(s, 'new', { orient: 'landscape' }).types).toEqual({
      inv: { paper: 'A5' },
      new: { orient: 'landscape' },
    })
    expect(s.types).toEqual({ inv: { paper: 'A5' } })
  })

  it('an own part starts as a copy of the default, and goes when the default is used again', () => {
    const s: DocSettings = { header: { name: 'A' } }
    const own = d.sharePart(s, 'inv', 'header', false)
    expect(own.types?.inv.header).toMatchObject({ name: 'A' })
    expect(d.sharePart(own, 'inv', 'header', true).types).toEqual({ inv: {} })
    expect(d.resetType(own, 'inv').types).toEqual({})
  })

  it('adds, renames and removes document types', () => {
    const s: DocSettings = { docTypes: [{ key: 'a', label: 'Invoice' }], types: { a: { paper: 'A5' } } }
    expect(d.nameTaken(s, 'INVOICE')).toBe(true)
    expect(d.nameTaken(s, 'invoice', 'a')).toBe(false)
    expect(d.nameTaken(s, 'Other')).toBe(false)
    const two = d.addType(s, 'b', 'Permit')
    expect(docTypesOf(two).map(t => t.label)).toEqual(['Invoice', 'Permit'])
    expect(docTypesOf(d.renameType(two, 'b', 'Licence')).map(t => t.label)).toEqual(['Invoice', 'Licence'])
    expect(d.removeType(two, 'a')).toEqual({ docTypes: [{ key: 'b', label: 'Permit' }], types: {} })
  })
})
