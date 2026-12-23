import { describe, expect, it } from 'vitest'
import { aiFieldsOf, varsFor } from '@/features/flows/lib/flowVars'
import { suggestLookup } from '@/features/flows/lib/lookup-suggest'
import type { FField, Step, WEdge, WNode } from '@/features/flows/components/flowShared'

const box = (id: string, kind: string, more: object = {}) => ({ id, kind, config: {}, ...more }) as unknown as WNode
const line = (from: string, to: string) => ({ id: `${from}-${to}`, from_node: from, to_node: to }) as unknown as WEdge
const title = (n?: WNode | null) => (n ? `Box ${n.id}` : '')
const keys = (n: WNode) => aiFieldsOf(n, title).map(f => [f.field_key, f.label, f.field_type])

describe('the results of a box', () => {
  it.each([
    ['AI_AGENT', ['answer', 'confidence']],
    ['AI_ROUTER', ['category', 'confidence', 'reason']],
    ['AI_WRITE', ['text']],
    ['AI_GUARD', ['safe', 'reason']],
    ['SUBFLOW', ['reference', 'status']],
    ['STEP', []],
  ])('%s gives %j', (kind, results) => {
    expect(aiFieldsOf(box('a', kind), title).map(f => f.field_key)).toEqual(results.map(r => `result.${r}`))
  })

  it('carries the name that the person gave, and a certainty is a number', () => {
    expect(keys(box('a', 'AI_AGENT', { config: { out_key: 'check' } }))).toEqual([
      ['check.answer', 'Box a · Answer', 'TEXT'],
      ['check.confidence', 'Box a · Confidence', 'NUMBER'],
    ])
  })

  it('lists the fields to read from a document, without those that have no key', () => {
    const fields = [{ key: 'weight', label: 'Weight', type: 'number' }, { key: 'vessel' }, { key: '', label: 'Empty' }]
    expect(keys(box('a', 'AI_EXTRACT', { config: { fields } }))).toEqual([
      ['result.weight', 'Box a · Weight', 'NUMBER'],
      ['result.vessel', 'Box a · vessel', 'TEXT'],
      ['result.confidence', 'Box a · Confidence', 'NUMBER'],
    ])
    expect(keys({ id: 'a', kind: 'AI_EXTRACT' } as unknown as WNode)).toHaveLength(1)
  })
})

describe('the data a box can use', () => {
  const nodes = [
    box('start', 'START'),
    box('s1', 'STEP', { step_id: 'arrival' }),
    box('ai', 'AI_WRITE'),
    box('s2', 'STEP', { step_id: 'release' }),
    box('later', 'AI_GUARD'),
  ]
  const edges = [line('start', 's1'), line('s1', 'ai'), line('ai', 's2'), line('s2', 'later'), line('s2', 's1')]
  const steps = [
    { id: 'arrival', name: 'Arrival' },
    { id: 'release', name: 'Release' },
  ] as unknown as Step[]
  const fields = [
    { step_id: 'arrival', field_key: 'boxes', label: 'Boxes', field_type: 'NUMBER' },
    { step_id: 'arrival', field_key: 'photo', label: 'Photo', field_type: 'ATTACHMENT' },
    { step_id: 'arrival', field_key: 'lines', label: 'Lines', field_type: 'TABLE' },
    { step_id: 'arrival', field_key: 'scan', label: 'Scan', field_type: 'OLE_OBJECT' },
    { step_id: 'release', field_key: 'permit', label: 'Permit', field_type: 'TEXT' },
  ] as FField[]
  const groups = (n: WNode | null, more: object = {}) => varsFor(n, { nodes, edges, steps, fields, title, ...more })
  const titles = (n: WNode | null) => groups(n).map(g => g.title)
  const straight = edges.slice(0, 4)

  it('always offers the shipment, the general data and the starting data', () => {
    const [shipment, general, trigger] = groups(nodes[0], { edges: straight })
    expect(shipment.items.map(i => i.token)).toEqual(['shipment.reference', 'shipment.status', 'shipment.created_at'])
    expect(general.items.map(i => i.token)).toEqual(['company', 'created_by', 'today'])
    expect(trigger.items).toEqual([{ token: 'trigger.reference', label: 'reference' }])
    expect(groups(nodes[0], { edges: straight })).toHaveLength(3)
  })

  it('offers only what is known before the box', () => {
    const at = (n: WNode) => groups(n, { edges: straight }).slice(3)
    expect(at(nodes[2])).toEqual([{ title: 'Form · Arrival', items: [{ token: 'form.boxes', label: 'Boxes' }] }])
    const s2 = at(nodes[3])
    expect(s2.map(g => g.title.replace(/^.* · Box/, 'Box'))).toEqual(['Box ai', 'Form · Arrival'])
    expect(s2[0].items).toEqual([{ token: 'vars.result.text', label: 'Text' }])
  })

  it('ends in a flow that goes back to an earlier step', () => {
    expect(titles(nodes[2])).toContain('Form · Release')
  })

  it('offers everything when no box is chosen', () => {
    expect(
      titles(null)
        .slice(3)
        .map(t => t.replace(/^.* · Box/, 'Box')),
    ).toEqual(['Box ai', 'Box later', 'Form · Arrival', 'Form · Release'])
  })

  it('leaves out files and tables, and a step without a form', () => {
    const noForm = groups(null, { fields: fields.filter(f => f.field_type !== 'NUMBER' && f.step_id === 'arrival') })
    expect(noForm.some(g => g.title.startsWith('Form'))).toBe(false)
  })

  it('names a form Step when its step is gone', () => {
    const gone = groups(nodes[2], { edges: straight, steps: [] })
    expect(gone.at(-1)?.title).toBe('Form · Step')
  })

  it('takes the starting data from the example, also inside groups', () => {
    const sample = { ref_no: 'A', goods: { net_weight: 4, sizes: [1, 2] }, none: null }
    const start = box('start', 'START', { config: { sample } })
    expect(groups(nodes[0], { start, edges: straight })[2].items).toEqual([
      { token: 'trigger.ref_no', label: 'ref no' },
      { token: 'trigger.goods.net_weight', label: 'goods net weight' },
      { token: 'trigger.goods.sizes', label: 'goods sizes' },
      { token: 'trigger.none', label: 'none' },
    ])
    for (const empty of ['text', null, {}, [1]]) {
      const from = box('start', 'START', { config: { sample: empty } })
      expect(groups(nodes[0], { start: from, edges: straight })[2].items).toEqual([
        { token: 'trigger.reference', label: 'reference' },
      ])
    }
  })
})

describe('the list proposed for a field', () => {
  it.each([
    ['Port of loading', 'UNL', 'UNL_CODE', ['UNL_NAME', 'CNT_NAME']],
    ['POD', 'UNL', 'UNL_CODE', ['UNL_NAME', 'CNT_NAME']],
    ['Country', 'CNT', 'CNT_CODE', ['CNT_NAME']],
    ['Countries', 'CNT', 'CNT_CODE', ['CNT_NAME']],
    ['Currency', 'CUR', 'CUR_CODE', ['CUR_NAME']],
    ['Incoterm', 'INC', 'INC_CODE', ['INC_NAME']],
    ['Payment terms', 'PYM', 'PYM_CODE', ['PYM_NAME']],
    ['HS code', 'HSC', 'HSC_CODE', ['HSC_DESC']],
    ['Vendor', 'VND', 'VND_CODE', ['VND_NAME']],
    ['Consignee', 'CUS', 'CUS_CODE', ['CUS_NAME']],
    ['Shipping line', 'LSP', 'LSP_CODE', ['LSP_NAME']],
    ['Material', 'ITM', 'ITM_CODE', ['ITM_DESC']],
    ['UOM', 'UOM', 'UOM_CODE', ['UOM_NAME']],
  ])('%s: %s', (label, table, value, show) => {
    expect(suggestLookup(label, '')).toEqual({ table, value, show, filter: null, fill: [] })
  })

  it.each([
    ['Container type', 'Equipment', 'EQU_CODE'],
    ['Truck type', 'Equipment', 'EQU_CODE'],
    ['Transport mode', 'Mode', 'MOT_CODE'],
  ])('%s: the transport list, only rows of the type %s', (label, is, value) => {
    expect(suggestLookup(label, '')).toMatchObject({ table: 'MOT', value, filter: { col: 'ROW_TYPE', field: '', is } })
    expect(!!suggestLookup(label, '')?.once).toBe(is === 'Equipment')
  })

  it('also looks at the key of the field', () => {
    expect(suggestLookup('From', 'port_of_loading')?.table).toBe('UNL')
  })

  it.each(['Container number', 'Supplier address', 'Customer phone', 'Port notes', 'Tracking of the carrier', 'Color'])(
    'proposes none for %s',
    label => expect(suggestLookup(label, '')).toBeNull(),
  )

  it('does not take a part of a word for a word', () => {
    expect(suggestLookup('Report', 'transporter')).toBeNull()
  })
})
