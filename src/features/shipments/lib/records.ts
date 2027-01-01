/**
 * The lists that a tab of a shipment keeps itself (docs/adr/0095): what a line of each is made of. Data: public.fn_shipment_record_save.
 */
import type { FieldSpec, Values } from '@/features/customs/fields'

type Opt = { value: string; label: string }
export type RecordKind = 'PACKING' | 'VALUATION' | 'APPROVAL' | 'INSPECTION' | 'ACCEPTED' | 'DISPUTE'
/** What a person can choose from here: goods, declarations, authorities, containers */
export type Choices = Record<string, Opt[]>
/** A list that can be changed here. `add` is missing where a line only completes another one. */
export type Records = { kind: RecordKind; add?: string; choices: Choices }

const opts = (words: Record<string, string>): Opt[] => Object.entries(words).map(([value, label]) => ({ value, label }))
export const PACKAGES: Record<string, string> = {
  ...{ CARTON: 'Carton', BOX: 'Box', BAG: 'Bag', BALE: 'Bale', BUNDLE: 'Bundle', ROLL: 'Roll', PALLET: 'Pallet' },
  ...{ CRATE: 'Crate', DRUM: 'Drum', CAN: 'Can', CYLINDER: 'Cylinder', IBC: 'IBC container' },
  ...{ BULK: 'In bulk', UNPACKED: 'Not packed', OTHER: 'Another kind' },
}
export const METHODS: Record<string, string> = {
  1: '1. Transaction value of the goods',
  2: '2. Transaction value of identical goods',
  3: '3. Transaction value of similar goods',
  4: '4. Deductive value',
  5: '5. Computed value',
  6: '6. Fall-back method',
}
export const ANSWERS: Record<string, string> = {
  ...{ ASKED: 'Asked', GRANTED: 'Granted', REFUSED: 'Refused', NOT_NEEDED: 'Not needed' },
}
export const INSPECTED: Record<string, string> = { INSPECTION: 'Inspection', SAMPLE: 'Samples taken' }
export const RESULTS: Record<string, string> = {
  ...{ OPEN: 'No result yet', PASSED: 'Passed', CONDITIONS: 'Passed with conditions', FAILED: 'Failed' },
}
export const ABOUT: Record<string, string> = {
  ...{ VALUE: 'Customs value', HS_CODE: 'HS code', ORIGIN: 'Country of origin', QUANTITY: 'Quantity' },
  ...{ TREATMENT: 'Customs treatment', PENALTY: 'Penalty', OTHER: 'Another point' },
}
export const DISPUTED: Record<string, string> = {
  ...{ OPEN: 'Open', WON: 'Decided for us', LOST: 'Decided against us', SETTLED: 'Settled' },
}
/** What is added to the price, and what is taken off */
export const ADDED: [string, string][] = [
  ['freight', 'FREIGHT'],
  ['insurance', 'INSURANCE'],
  ['packing', 'PACKING'],
  ['assists', 'GOODS AND SERVICES WE SUPPLIED'],
  ['royalties', 'ROYALTIES'],
  ['commissions', 'COMMISSIONS'],
  ['other_additions', 'OTHER ADDITIONS'],
]
export const TAKEN_OFF: [string, string][] = [
  ['discounts', 'DISCOUNTS'],
  ['other_deductions', 'OTHER DEDUCTIONS'],
]

const NOTE: FieldSpec = { key: 'note', label: 'NOTE', max: 1000 }
const pick = (key: string, label: string, options: Opt[] | undefined, more: Partial<FieldSpec> = {}): FieldSpec => ({
  ...{ key, label, kind: 'choice', options: options ?? [], required: true, none: '— select —' },
  ...more,
})
const number = (key: string, label: string, required = false): FieldSpec => ({ key, label, kind: 'number', required })
const day = (key: string, label: string, required = false): FieldSpec => ({ key, label, kind: 'day', required })

const SPECS: Record<RecordKind, (v: Values, c: Choices) => FieldSpec[]> = {
  PACKING: (_, c) => [
    { key: 'packing_list_no', label: 'PACKING LIST NO', max: 100 },
    { key: 'package_no', label: 'PACKAGE NUMBERS', required: true, max: 100, hint: '1-20' },
    number('packages', 'NUMBER OF PACKAGES', true),
    pick('package_kind', 'KIND OF PACKAGE', opts(PACKAGES)),
    pick('line', 'GOODS', c.goods),
    number('quantity', 'QUANTITY', true),
    ...[number('net_kg', 'NET KG'), number('gross_kg', 'GROSS KG')],
    pick('container_no', 'CONTAINER', c.containers, { required: false, none: '—' }),
    NOTE,
  ],
  VALUATION: (v, c) => [
    pick('declaration', 'DECLARATION', c.declarations),
    pick('method', 'METHOD', opts(METHODS)),
    { key: 'method_why', label: 'WHY NOT THE METHODS BEFORE', required: true, max: 1000, when: x => +x.method > 1 },
    number('price', 'PRICE OF THE GOODS', true),
    ...[...ADDED, ...TAKEN_OFF].map(([key, label]) => number(key, label)),
    { key: 'document_ref', label: 'PAPER OR FILE NAME' },
    NOTE,
  ],
  APPROVAL: (v, c) => [
    pick('authority', 'AUTHORITY', c.authorities),
    { key: 'authority_name', label: 'NAME OF THE AUTHORITY', required: true, when: x => x.authority === 'OTHER' },
    pick('status', 'STATUS', opts(ANSWERS)),
    { key: 'number', label: 'NUMBER', max: 100, required: v.status === 'GRANTED' },
    ...[day('asked_on', 'ASKED ON'), day('answered_on', 'ANSWERED ON'), day('valid_until', 'LAST DAY')],
    { ...NOTE, label: v.status === 'REFUSED' || v.status === 'NOT_NEEDED' ? 'REASON' : 'NOTE' },
  ],
  INSPECTION: (v, c) => [
    pick('what', 'WHAT', opts(INSPECTED)),
    pick('authority', 'AUTHORITY', c.authorities),
    day('happened_on', 'DATE', true),
    { key: 'place', label: 'PLACE' },
    { ...number('samples', 'NUMBER OF SAMPLES', true), when: x => x.what === 'SAMPLE' },
    { key: 'laboratory', label: 'LABORATORY', when: x => x.what === 'SAMPLE' },
    pick('result', 'RESULT', opts(RESULTS)),
    day('answered_on', 'DAY OF THE RESULT'),
    { key: 'reference', label: 'REFERENCE' },
    { ...NOTE, label: 'WHAT WAS FOUND', required: v.result === 'FAILED' || v.result === 'CONDITIONS' },
  ],
  ACCEPTED: () => [
    number('value', 'ACCEPTED VALUE', true),
    day('accepted_on', 'ACCEPTED ON'),
    { key: 'reference', label: 'REFERENCE' },
    NOTE,
  ],
  DISPUTE: (v, c) => [
    pick('about', 'ABOUT', opts(ABOUT)),
    { key: 'subject', label: 'WHAT CUSTOMS SAYS AND WHAT WE SAY', required: true, max: 1000 },
    pick('line', 'DECLARATION / LINE', c.lines, { required: false, none: '—' }),
    ...[number('amount', 'AMOUNT'), { key: 'currency', label: 'CURRENCY', max: 3, hint: 'EGP' }],
    day('opened_on', 'OPENED ON'),
    { key: 'reference', label: 'REFERENCE' },
    pick('status', 'STATUS', opts(DISPUTED)),
    { ...day('closed_on', 'ENDED ON'), when: x => x.status !== 'OPEN' },
    { key: 'outcome', label: 'HOW IT ENDED', required: true, max: 1000, when: x => x.status !== 'OPEN' },
  ],
}
export const fieldsOf = (kind: RecordKind, v: Values, c: Choices) => SPECS[kind](v, c)

const FIRST: Record<RecordKind, Values> = {
  PACKING: { package_kind: 'CARTON' },
  VALUATION: { method: '1' },
  APPROVAL: { status: 'ASKED' },
  INSPECTION: { what: 'INSPECTION', authority: 'CUSTOMS', result: 'OPEN' },
  ACCEPTED: {},
  DISPUTE: { about: 'VALUE', status: 'OPEN' },
}
const TITLES: Record<RecordKind, string> = {
  PACKING: 'PACKING LIST LINE',
  VALUATION: 'CUSTOMS VALUATION',
  APPROVAL: 'APPROVAL OF AN AUTHORITY',
  INSPECTION: 'INSPECTION OR SAMPLES',
  ACCEPTED: 'VALUE ACCEPTED BY CUSTOMS',
  DISPUTE: 'DISPUTE WITH CUSTOMS',
}
export const titleOf = (kind: RecordKind) => TITLES[kind]
/** A new line gets its id here, so that a second press on SAVE writes nothing twice. A list with one choice chooses it. */
export function formOf({ kind, choices }: Records, line: Values = {}): Values {
  const first = { ...FIRST[kind], ...line }
  for (const [key, list] of [
    ['line', choices.goods],
    ['declaration', choices.declarations],
  ] as const)
    if (kind !== 'ACCEPTED' && !first[key] && list?.length === 1) first[key] = list[0].value
  return { ...first, id: first.id || crypto.randomUUID() }
}
