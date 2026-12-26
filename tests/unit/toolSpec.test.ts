import { describe, expect, it } from 'vitest'
import type { SystemTool } from '@/lib/tools'
import {
  blankTool,
  cleanSpec,
  copyOf,
  deleteQuestion,
  filterTools,
  improved,
  labelled,
  moved,
  toolFacts,
  toolRow,
} from '@/features/admin/lib/toolSpec'

const tool = (p: Partial<SystemTool> = {}): SystemTool => ({
  ...(blankTool() as SystemTool),
  ...{ id: 'a', code: 'VGM', name: 'Weight check', is_system: true },
  ...p,
})

describe('the list of tools', () => {
  it('is filtered by words in name, code or description, and by status', () => {
    const tools = [tool(), tool({ code: 'BL', name: 'Bill', description: 'Compares the draft', status: 'OFF' })]
    expect(filterTools(tools, '', '')).toHaveLength(2)
    expect(filterTools(tools, 'vgm', '')).toEqual([tools[0]])
    expect(filterTools(tools, 'DRAFT', '')).toEqual([tools[1]])
    expect(filterTools(tools, '', 'OFF')).toEqual([tools[1]])
    expect(filterTools([tool({ description: null })], 'null', '')).toHaveLength(0)
  })
  it('counts in plain words', () => {
    const t = tool({ fields: [{ key: 'a', label: 'A', type: 'TEXT' }] })
    expect(toolFacts(t)).toBe('1 field, 0 rules')
    expect(toolFacts(t, { code: 'VGM', steps: 1, templates: 2, runs: 0 })).toBe(
      '1 field, 0 rules · used by 1 step in 2 workflows · 0 results',
    )
  })
  it('says before deleting what goes with it', () => {
    expect(deleteQuestion(tool(), { code: 'VGM', steps: 0, templates: 0, runs: 0 })).not.toContain('It is used')
    expect(deleteQuestion(tool(), { code: 'VGM', steps: 0, templates: 0, runs: 3 })).toContain('3 saved result(s)')
  })
  it('makes a copy that is a new tool of its own', () => {
    expect(copyOf(tool({ code: 'X'.repeat(38) }))).toMatchObject({
      ...{ id: undefined, name: 'Weight check (copy)', is_system: false },
      code: 'X'.repeat(38) + '_C',
    })
  })
})

describe('the draft of the AI', () => {
  it('keeps only what a tool can have', () => {
    const t = cleanSpec({
      ...{ name: '20 ft check', kind: 'BUILT_IN', color: 'red', icon: 'abc', modules: ['FOU', 'XXX'] },
      fields: [
        { label: 'Gross weight', type: 'WEIGHT', options: 'no list' },
        { type: 'DROPDOWN', options: ['a', 1] },
      ],
      checks: [{ rule: 'Stamped' }],
    })
    expect(t).toMatchObject({ code: 'T_20_FT_CHECK', kind: 'FORM', color: '#129AF1', icon: 'ab', modules: ['FOU'] })
    expect(t.fields).toEqual([
      { key: 'gross_weight', label: 'Gross weight', type: 'TEXT', options: undefined, required: false },
      { key: '', label: '', type: 'DROPDOWN', options: ['a', '1'], required: false },
    ])
    expect(t.checks).toEqual([{ category: '', rule: 'Stamped' }])
  })
  const spec = { name: 'Better', code: 'BETTER', description: 'New', kind: 'FORM', fields: [], checks: [] }
  it('changes an open tool, and leaves alone what the AI does not mention', () => {
    const open = tool({ kind: 'LINK', url: 'https://a.example', icon: '★', color: '#ff0000', modules: ['FIN'] })
    expect(improved(open, spec)).toMatchObject({
      ...{ name: 'Better', kind: 'FORM', code: 'VGM' },
      ...{ url: 'https://a.example', icon: '★', color: '#ff0000', modules: ['FIN'] },
    })
    expect(improved({ ...open, id: undefined }, { ...spec, icon: '!' })).toMatchObject({ code: 'BETTER', icon: '!' })
  })
  it('keeps a built-in screen a built-in screen', () => {
    expect(improved(tool({ kind: 'BUILT_IN', route: 'bl-check' }), spec)).toMatchObject({
      ...{ kind: 'BUILT_IN', route: 'bl-check', name: 'Better' },
    })
  })
})

describe('editing', () => {
  it('lets the key follow the label until it is written by hand', () => {
    const f = labelled({ key: '', label: '', type: 'TEXT' }, 'Net weight')
    expect(f.key).toBe('net_weight')
    expect(labelled(f, 'Tare').key).toBe('tare')
    expect(labelled({ ...f, key: 'own' }, 'Tare').key).toBe('own')
  })
  it('moves a row, but not over the end', () => {
    expect(moved([1, 2, 3], 0, 1)).toEqual([2, 1, 3])
    expect(moved([1, 2, 3], 0, -1)).toEqual([1, 2, 3])
    expect(moved([1, 2, 3], 2, 1)).toEqual([1, 2, 3])
  })
})

describe('what is stored', () => {
  it.each([
    [{ name: ' ' }, 'A name and a code are needed'],
    [{ name: 'A', code: '' }, 'A name and a code are needed'],
    [{ kind: 'BUILT_IN', route: ' ' }, 'A built-in screen needs its route'],
    [{ kind: 'LINK', url: 'www.example.com' }, 'A link needs a web address starting with https://'],
    [
      {
        fields: [
          { key: '', label: 'Weight', type: 'TEXT' },
          { key: 'weight', label: 'Other', type: 'TEXT' },
        ],
      },
      'Two fields have the same key',
    ],
  ] as [Partial<SystemTool>, string][])('%j: %s', (p, problem) => {
    expect(toolRow(tool(p))).toEqual({ problem, row: null })
  })
  it('leaves out empty rows, and the address of another kind', () => {
    const { row } = toolRow(
      tool({
        ...{ kind: 'FORM', route: 'x', url: 'https://a.example', sort: 0, icon: '', description: ' ' },
        fields: [
          { key: '', label: ' Port ', type: 'DROPDOWN', options: [' Alexandria', '', 'Damietta '] },
          { key: 'x', label: ' ', type: 'TEXT' },
          { key: 'n', label: 'N', type: 'TEXT', options: ['old'] },
        ],
        checks: [
          { category: 'A', rule: ' ' },
          { category: '', rule: 'Signed' },
        ],
      }),
    )
    expect(row).toMatchObject({ route: null, url: null, sort: 100, icon: '◎', description: null })
    expect(row?.fields).toEqual([
      { key: 'port', label: 'Port', type: 'DROPDOWN', options: ['Alexandria', 'Damietta'] },
      { key: 'n', label: 'N', type: 'TEXT', options: undefined },
    ])
    expect(row?.checks).toEqual([{ category: '', rule: 'Signed' }])
  })
})
