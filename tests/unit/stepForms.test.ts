// The rules of step forms: calculated fields, what a filled-in form saves, and building a form.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as build from '@/features/flows/lib/formFields'
import type { BuilderField } from '@/features/flows/lib/formFields'
import { listOptions } from '@/features/work/lib/fieldTypes'
import type { FormFieldDef } from '@/features/work/lib/fieldTypes'
import { checkFormula, evalFormula, formulaRefs } from '@/features/work/lib/formula'
import { buildPayload, initialValues, missingRequired } from '@/features/work/lib/formValues'
import { lookupCfg } from '@/features/work/lib/lookupCfg'
import { setOffice } from '@/shared/lib/when'

afterEach(() => void vi.useRealTimers())

describe('formulas', () => {
  const values: Record<string, unknown> = {
    qty: '3',
    price: 2.5,
    name: 'Box',
    empty: '',
    none: null,
    etd: '2026-01-01',
    eta: '2026-01-11',
  }
  const calc = (f: string) => evalFormula(f, k => values[k])
  it.each([
    ['1+2*3', 7],
    ['(1+2)*3', 9],
    ['10-4-3', 3],
    ['20/2/5', 2],
    ['2^3^2', 512],
    ['7%4', 3],
    ['-3+5', 2],
    ['2*-3', -6],
    ['.5*4', 2],
    ['5/0', ''],
    ['5%0', ''],
    ['[qty]*[price]', 7.5],
    [' [ qty ] + 1 ', 4],
    ['[empty]+[none]+1', 1],
    ['[name]*2', 0],
    ['[name]&"-"&[qty]', 'Box-3'],
    ['[none]&"x"', 'x'],
    ['1+1&"x"', '2x'],
    ['"a b"', 'a b'],
    ['1=1', true],
    ['"3"=[qty]', true],
    ['1<>1', false],
    ['1<>2', true],
    ['2<3', true],
    ['3<3', false],
    ['3<=3', true],
    ['4<=3', false],
    ['3>3', false],
    ['4>3', true],
    ['3>=3', true],
    ['2>=3', false],
    ['1+1=2', true],
    ['"a"&"b"="ab"', true],
    ['TRUE', true],
    ['false', false],
    ['if([qty]>2, "many", "few")', 'many'],
    ['IF([qty]>5, "many", "few")', 'few'],
    ['ROUND(2.345, 2)', 2.35],
    ['ROUND(2.5)', 3],
    ['ROUND(1234, -2)', 1200],
    ['MIN(3, [qty], 1)', 1],
    ['MAX(3, 9, 1)', 9],
    ['SUM(1, 2, [qty])', 6],
    ['SUM()', 0],
    ['ABS(-4)', 4],
    ['DAYS([eta], [etd])', 10],
    ['DAYS([etd], [eta])', -10],
    ['DAYS([name], [etd])', ''],
    ['DAYS([etd], [name])', ''],
  ])('%s gives %j', (f, v) => expect(calc(f)).toBe(v))
  it.each([
    ['[qty', 'Missing ]'],
    ['"a', 'Missing "'],
    ['(1+2', 'Missing )'],
    ['MAX(1, 2', 'Missing )'],
    ['1 # 2', 'Unexpected "#"'],
    ['1 2', 'Unexpected 2'],
    ['*2', 'Unexpected *'],
    ['1+', 'Formula ends too early'],
    ['qty*2', 'Unknown name QTY — put field keys in [brackets]'],
    ['AVG(1)', 'Unknown function AVG'],
  ])('%s is refused: %s', (f, text) => expect(() => calc(f)).toThrow(text))
  it('only looks at the signs when it is asked to', () => {
    expect(() => checkFormula('1 +')).not.toThrow()
    expect(() => checkFormula('1 # 2')).toThrow('Unexpected "#"')
  })
  it('takes the day of the organization: just after midnight in Cairo it is already the next day', () => {
    vi.useFakeTimers({ now: new Date('2026-01-05T23:30:00Z') })
    expect(calc('TODAY()')).toBe('2026-01-05')
    setOffice('Africa/Cairo')
    expect(calc('TODAY()')).toBe('2026-01-06')
    setOffice(null)
  })
  it('names the fields it needs', () => {
    expect(formulaRefs('[a]+[ b ]*[a]')).toEqual(['a', 'b', 'a'])
    expect(formulaRefs('')).toEqual([])
  })
})

const def = (field_key: string, field_type: string, over: Partial<FormFieldDef> = {}): FormFieldDef => ({
  field_key,
  field_type,
  label: field_key,
  is_required: false,
  ...over,
})

describe('settings', () => {
  it.each([
    [null, []],
    [
      ['a', '', 'b'],
      ['a', 'b'],
    ],
    [
      [{ label: 'A', value: 1 }, { value: 2 }, {}, null],
      ['A', '2', 'null'],
    ],
    [{ values: ['x', 3] }, ['x', '3']],
    [{ table: 'CUS' }, []],
  ])('the options %j are %j', (o, list) => expect(listOptions(o)).toEqual(list))
  it('reads a lookup', () => {
    expect(lookupCfg(null)).toBeNull()
    expect(lookupCfg(['CUS'])).toBeNull()
    expect(lookupCfg('x', 'CUS')).toEqual({ table: 'CUS', value: '', show: [], filter: null, fill: [] })
    const all = {
      table: 'HSC',
      value: 'V',
      show: ['N'],
      filter: { col: 'a', field: 'b' },
      fill: [{ col: 'c', field: 'd' }],
    }
    expect(lookupCfg(all, 'CUS')).toEqual(all)
    expect(lookupCfg({ table: 'HSC', show: 'N', fill: 'x' })).toMatchObject({ show: [], fill: [] })
  })
})

describe('what a form saves', () => {
  const one = (type: string, raw: string, options?: unknown) => buildPayload([def('f', type, { options })], { f: raw })
  it.each([
    ['TEXT', 'x', { f: 'x' }],
    ['TEXT', '', {}],
    ['NUMBER', '2.50', { f: 2.5 }],
    ['NUMBER', '0', { f: 0 }],
    ['NUMBER', '', {}],
    ['LARGE_NUMBER', '12345678901234567890', { f: '12345678901234567890' }],
    ['YES_NO', 'YES', { f: true }],
    ['YES_NO', 'NO', { f: false }],
    ['CHECKBOX', 'YES', { f: true }],
    ['CHECKBOX', '', {}],
    ['ATTACHMENT', '[{"path":"p"}]', { f: [{ path: 'p' }] }],
    ['ATTACHMENT', '[]', {}],
    ['ATTACHMENT', '{bad', {}],
    ['OLE_OBJECT', '', {}],
    ['HYPERLINK', 'example.com', { f: 'https://example.com' }],
    ['HYPERLINK', 'HTTP://example.com', { f: 'HTTP://example.com' }],
    ['HYPERLINK', 'mailto:a@b.co', { f: 'mailto:a@b.co' }],
    ['HYPERLINK', 'x http://example.com', { f: 'https://x http://example.com' }],
    ['HYPERLINK', '', {}],
    ['AUTO_NUMBER', '7', {}],
  ])('%s %j is saved as %j', (type, raw, out) => expect(one(type, raw)).toEqual(out))
  it('saves an amount with its currency', () => {
    expect(one('CURRENCY', '5')).toEqual({ f: 5, f__cur: '' })
    expect(one('CURRENCY', '5', { currency: 'USD' })).toEqual({ f: 5, f__cur: 'USD' })
    expect(buildPayload([def('f', 'CURRENCY', { options: { currency: 'USD' } })], { f: '5', f__cur: 'EUR' })).toEqual({
      f: 5,
      f__cur: 'EUR',
    })
    expect(one('CURRENCY', '')).toEqual({})
  })
  const calc = (expr: string, decimals?: unknown) => def('sum', 'CALCULATED', { options: { expr, decimals } })
  const with2 = (...f: FormFieldDef[]) => buildPayload([...f, def('a', 'NUMBER')], { a: '2' })
  it('calculates in the right order, whatever the order of the fields', () => {
    expect(with2(def('total', 'CALCULATED', { options: { expr: '[sum]*10' } }), calc('[a]/3', 2))).toEqual({
      total: 6.7,
      sum: 0.67,
      a: 2,
    })
    expect(with2(calc('[a]/3', ''))).toEqual({ sum: 2 / 3, a: 2 })
    expect(with2(calc('[a]/3', 0))).toEqual({ sum: 1, a: 2 })
    expect(with2(calc('"n"&[a]', 2))).toEqual({ sum: 'n2', a: 2 })
  })
  it('leaves a formula empty that cannot be calculated', () => {
    for (const f of ['', '[a', '[sum]&""', '10^999']) expect(with2(calc(f, 2)), f).toEqual({ a: 2 })
    expect(with2(def('sum', 'CALCULATED'))).toEqual({ a: 2 })
  })
  it('uses a value that is no field of the form', () => {
    expect(buildPayload([calc('[other]&"!"')], { other: 'x' })).toEqual({ sum: 'x!' })
    expect(buildPayload([calc('[other]&"!"')], {})).toEqual({ sum: '!' })
  })
  it('names the required fields without an answer', () => {
    const must = (k: string, t: string) => def(k, t, { is_required: true })
    const f = [
      must('a', 'TEXT'),
      must('b', 'ATTACHMENT'),
      must('c', 'AUTO_NUMBER'),
      must('d', 'CALCULATED'),
      def('e', 'TEXT'),
      must('g', 'NUMBER'),
      must('h', 'YES_NO'),
    ]
    expect(missingRequired(f, { g: '0', h: 'NO' }).map(x => x.field_key)).toEqual(['a', 'b'])
    expect(missingRequired(f, { a: 'x', b: '[{}]' }).map(x => x.field_key)).toEqual(['g', 'h'])
  })
  it('starts with the default values', () => {
    expect(
      initialValues([
        def('a', 'TEXT', { default_value: 'x' }),
        def('b', 'TEXT'),
        def('c', 'CURRENCY'),
        def('d', 'CURRENCY', { options: { currency: 'USD' } }),
        def('e', 'CURRENCY', { options: ['USD'] }),
      ]),
    ).toEqual({ a: 'x', c__cur: 'EGP', d__cur: 'USD', e__cur: 'EGP' })
  })
})

describe('building a form', () => {
  const field = (field_type: BuilderField['field_type'], over: Partial<BuilderField> = {}): BuilderField => ({
    ...build.newField(field_type, []),
    ...over,
  })
  const text = (field_key: string, over: Partial<BuilderField> = {}) =>
    field('TEXT', { uid: field_key, field_key, label: field_key, ...over })

  it('makes keys from labels', () => {
    expect(build.slug(' Gross Weight (KG) ')).toBe('gross_weight_kg')
    expect(build.slug('الوزن')).toBe('field')
    expect(build.slug('a'.repeat(50))).toHaveLength(40)
  })
  it('adds a field with a key of its own, in the section of the last one', () => {
    const a = build.newField('TEXT', [])
    const b = build.newField('TEXT', [{ ...a, section_name: 'Cargo' }])
    const c = build.newField('TEXT', [a, b])
    expect([a, b, c].map(f => f.field_key)).toEqual(['short_text', 'short_text_2', 'short_text_3'])
    expect([a, b, c].map(f => f.section_name)).toEqual(['', 'Cargo', 'Cargo'])
    expect(new Set([a, b, c].map(f => f.uid)).size).toBe(3)
    expect(a).toMatchObject({
      label: 'Short Text',
      is_required: false,
      default_value: '',
      options: [],
      lookup: null,
      props: {},
      save_to: '',
    })
  })
  it.each([
    ['CURRENCY', { currency: 'EGP', decimals: 2, lockCurrency: false }],
    ['AUTO_NUMBER', { prefix: 'NO-', digits: 5, start: 1 }],
    ['ATTACHMENT', { maxFiles: 10, accept: '' }],
    ['OLE_OBJECT', { accept: 'image/*,.pdf' }],
    ['CALCULATED', { expr: '', decimals: 2 }],
  ] as const)('%s starts with its settings', (type, props) => expect(build.newField(type, []).props).toEqual(props))
  it('keeps the key in step with the label until somebody changes the key', () => {
    const list = [text('x'), build.newField('NUMBER', [])]
    const [, renamed] = build.patched(list, list[1].uid, { label: 'Net weight' })
    expect(renamed).toMatchObject({ label: 'Net weight', field_key: 'net_weight' })
    expect(build.patched(list, list[1].uid, { label: 'X' })[1].field_key).toBe('x_2')
    const own = [{ ...list[1], field_key: 'mine' }]
    expect(build.patched(own, own[0].uid, { label: 'Net weight' })[0].field_key).toBe('mine')
    expect(build.patched(list, list[1].uid, { is_required: true })).toEqual([
      list[0],
      { ...list[1], is_required: true },
    ])
  })
  it('gives a field another type', () => {
    const f = text('a', { default_value: 'x', options: ['one'] })
    expect(build.changedType(f, 'DROPDOWN')).toEqual({
      field_type: 'DROPDOWN',
      default_value: '',
      options: ['Option 1', 'Option 2'],
      lookup: null,
      props: {},
    })
    expect(build.changedType({ ...f, options: ['a', 'b'] }, 'DROPDOWN').options).toEqual(['a', 'b'])
    expect(build.changedType(f, 'NUMBER').options).toEqual(['one'])
    expect(build.changedType(f, 'MASTER_DATA').lookup).toEqual({
      table: '',
      value: '',
      show: [],
      filter: null,
      fill: [],
    })
    const cur = field('CURRENCY', { props: { currency: 'USD' } })
    expect(build.changedType(cur, 'CURRENCY').props).toEqual({ currency: 'USD' })
    expect(build.changedType(cur, 'AUTO_NUMBER').props).toMatchObject({ prefix: 'NO-' })
  })
  it.each([
    ['a', 0, 'abc'],
    ['a', 1, 'abc'],
    ['a', 2, 'bac'],
    ['a', 3, 'bca'],
    ['c', 0, 'cab'],
    ['c', 1, 'acb'],
    ['b', 0, 'bac'],
    ['x', 0, 'abc'],
  ])('moving %s to place %i gives %s', (u, to, order) =>
    expect(
      build
        .moved(
          ['a', 'b', 'c'].map(k => text(k)),
          u,
          to,
        )
        .map(f => f.uid)
        .join(''),
    ).toBe(order),
  )
  it('lists every section once', () =>
    expect(build.sectionsOf([text('a'), text('b', { section_name: 'S' }), text('c', { section_name: 'S' })])).toEqual([
      '',
      'S',
    ]))

  const lookup = { table: 'CUS', value: '', show: [], filter: null, fill: [] }
  const calc = (expr: string, k = 'c') => field('CALCULATED', { uid: k, field_key: k, label: k, props: { expr } })
  it.each([
    [
      'a good form',
      [text('a'), field('DROPDOWN'), calc('[a]*2'), field('MASTER_DATA', { lookup }), field('AUTO_NUMBER')],
      [],
    ],
    ['the same key', [text('a'), text('A')], ['Two fields share the same key']],
    ['no label', [text('a', { label: ' ' })], ['A field has no label']],
    ['one option', [field('DROPDOWN', { options: ['x', ' '] })], ['"Value List" needs at least two options']],
    ['no table', [field('MASTER_DATA')], ['"Data Lookup" needs a source table']],
    [
      'a filter without a field',
      [field('MASTER_DATA', { lookup: { ...lookup, filter: { col: 'X', field: 'gone' } } })],
      ['"Data Lookup": choose the field or the value for the filter'],
    ],
    [
      'a filter by a field',
      [text('a'), field('MASTER_DATA', { lookup: { ...lookup, filter: { col: 'X', field: 'a' } } })],
      [],
    ],
    [
      'a filter without a column',
      [field('MASTER_DATA', { lookup: { ...lookup, filter: { col: '', field: 'gone' } } })],
      [],
    ],
    [
      'a fill row without a field',
      [
        text('a'),
        field('MASTER_DATA', {
          lookup: {
            ...lookup,
            fill: [
              { col: 'X', field: 'a' },
              { col: 'X', field: '' },
            ],
          },
        }),
      ],
      ['"Data Lookup": complete or remove the auto-fill rows'],
    ],
    [
      'a fill row without a column',
      [text('a'), field('MASTER_DATA', { lookup: { ...lookup, fill: [{ col: '', field: 'a' }] } })],
      ['"Data Lookup": complete or remove the auto-fill rows'],
    ],
    ['no formula', [calc(' ')], ['"c": write a formula']],
    [
      'its own field',
      [calc('[c]+1')],
      ['"c": a formula cannot use its own field', '"c": formulas refer to each other in a circle'],
    ],
    ['unknown fields', [calc('[x]+[y]')], ['"c": unknown field [x], [y]']],
    ['a wrong formula', [text('a'), calc('[a]+')], ['"c": Formula ends too early']],
    [
      'a circle',
      [calc('[d]'), calc('[e]', 'd'), calc('[c]', 'e')],
      ['c', 'd', 'e'].map(k => `"${k}": formulas refer to each other in a circle`),
    ],
    [
      'a circle beside it',
      [calc('[d]'), calc('[e]', 'd'), calc('[d]', 'e')],
      ['d', 'e'].map(k => `"${k}": formulas refer to each other in a circle`),
    ],
    ['no digits', [field('AUTO_NUMBER', { props: { digits: '' } })], ['"Auto Number": digits must be 1 to 12']],
    ['13 digits', [field('AUTO_NUMBER', { props: { digits: 13 } })], ['"Auto Number": digits must be 1 to 12']],
    ['12 digits', [field('AUTO_NUMBER', { props: { digits: 12 } })], []],
    ['1 digit', [field('AUTO_NUMBER', { props: { digits: 1 } })], []],
  ] as [string, BuilderField[], string[]][])('checks a form with %s', (_what, fields, problems) =>
    expect(build.formProblems(fields)).toEqual(problems),
  )

  it('saves what it read', () => {
    const base = {
      label: 'L',
      is_required: true,
      section_name: 'S',
      default_value: 'd',
      master_data_table: null,
      layout: { x: 0 },
      save_to: 'none',
    }
    const rows = [
      { ...base, field_key: 'a', field_type: 'TEXT', options: null },
      { ...base, field_key: 'b', field_type: 'DROPDOWN', options: ['x', 'y'] },
      { ...base, field_key: 'c', field_type: 'CURRENCY', options: { currency: 'USD' } },
      { ...base, field_key: 'd', field_type: 'MASTER_DATA', options: { ...lookup, value: 'V' } },
    ]
    const saved = build.toSaved(rows.map(build.fromSaved))
    expect(saved).toEqual(rows.map(({ master_data_table: _, ...r }) => r))
  })
  it('fills in what an older row lacks', () => {
    const old = {
      field_key: 'a',
      label: 'A',
      field_type: 'TEXT',
      is_required: null,
      section_name: null,
      default_value: null,
      options: null,
      master_data_table: null,
      layout: null,
      save_to: null,
    }
    expect(build.fromSaved(old)).toMatchObject({
      is_required: false,
      section_name: '',
      default_value: '',
      options: [],
      lookup: null,
      props: {},
      layout: null,
      save_to: '',
    })
    expect(build.fromSaved({ ...old, field_type: 'MASTER_DATA', master_data_table: 'CUS' }).lookup?.table).toBe('CUS')
    expect(build.fromSaved({ ...old, field_type: 'MASTER_DATA' }).lookup).toMatchObject({ table: '' })
    expect(build.fromSaved({ ...old, field_type: 'AUTO_NUMBER', options: ['x'] }).props).toMatchObject({ digits: 5 })
    expect(build.toSaved([build.fromSaved(old)])[0]).toMatchObject({
      default_value: '',
      options: null,
      layout: null,
      save_to: null,
    })
  })
  it('saves clean options, and no default where there cannot be one', () => {
    expect(build.toSaved([field('DROPDOWN', { options: [' a ', ' ', 'b'] })])[0].options).toEqual(['a', 'b'])
    for (const t of ['AUTO_NUMBER', 'CALCULATED', 'ATTACHMENT', 'OLE_OBJECT', 'FILE_UPLOAD', 'CHECKBOX'] as const)
      expect(build.toSaved([field(t, { default_value: 'x' })])[0].default_value).toBe('')
  })
  it('gives the form its fields', () => {
    expect(build.toDef(field('DROPDOWN')).options).toEqual(['Option 1', 'Option 2'])
    expect(build.toDef(field('MASTER_DATA', { lookup }))).toMatchObject({ options: lookup, master_data_table: 'CUS' })
    expect(build.toDef(field('CURRENCY'))).toMatchObject({
      options: { currency: 'EGP' },
      master_data_table: null,
      layout: null,
    })
  })
  it.each([
    [field('TEXT'), ''],
    [field('DROPDOWN', { options: ['a', '', 'b'] }), 'a / b'],
    [field('MASTER_DATA'), 'no table'],
    [
      field('MASTER_DATA', {
        lookup: {
          ...lookup,
          filter: { col: 'x', field: 'city' },
          fill: [
            { col: 'a', field: 'b' },
            { col: 'c', field: '' },
            { col: 'd', field: 'e' },
          ],
        },
      }),
      'CUS · by city · fills b, e',
    ],
    [field('CURRENCY', { props: {} }), 'EGP'],
    [field('CURRENCY', { props: { currency: 'USD', lockCurrency: true } }), 'USD only'],
    [field('AUTO_NUMBER'), 'NO-00001…'],
    [field('AUTO_NUMBER', { props: {} }), '1…'],
    [field('AUTO_NUMBER', { props: { digits: 3, start: 42 } }), '042…'],
    [field('CALCULATED'), 'no formula'],
    [field('CALCULATED', { props: { expr: '1+1' } }), '= 1+1'],
    [field('ATTACHMENT', { props: {} }), 'up to 10 files'],
    [field('ATTACHMENT', { props: { maxFiles: 3 } }), 'up to 3 files'],
  ])('describes a field %#', (f, s) => expect(build.fieldSummary(f)).toBe(s))
})
