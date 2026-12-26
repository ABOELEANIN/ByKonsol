// Forms and invented records for the acceptance by the users of an organization (docs/engineering/UAT_PLAN.md).
// The forms are empty: Finance, Customs and Operations fill their own expected figures in. The invented records only show how a
// form is filled and let the comparison be tried; they are no records of anybody and no acceptance.
// Usage: node scripts/uat-kit.mjs <folder>                          writes forms/ and invented/
//        node scripts/uat-kit.mjs --compare <expected.csv> <actual.csv> <variances.csv>     exit code 1 when a figure differs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const FORMS = {
  orders:
    'case,kind,order_no,version,approved_on,approved_by_role,line,goods,quantity,unit,price,currency,rate_to_egp,state',
  declarations: 'case,module,declaration_no,direction,registered_on,order_no,order_version,line,quantity,unit,customs_value_egp,duty_percent,vat_percent,state', // prettier-ignore
  factory:
    'case,factory_order,goods,material,declaration_no,material_quantity,produced,organization_figure,authority_figure,state',
  machinery: 'case,declaration_no,serial_no,name,last_day,place,state',
  approvals: 'case,approval_no,authority,goods,quantity,valid_from,valid_to,state',
  guarantees: 'case,guarantee_no,kind,amount_egp,declaration_no,used_egp,last_day,state',
  finance: 'case,entry_no,booked_on,account,debit,credit,currency,declaration_no,state',
  support: 'case,programme,declaration_no,eligible_value_egp,percent,ceiling_egp,received_egp,state',
  expected: 'case,line,figure,period,currency,expected,worked_out_by,signed_on',
  actual: 'case,line,figure,period,currency,actual',
  variances:
    'case,line,figure,period,currency,expected,actual,difference,result,cause,correction,run_again_on,accepted_by,accepted_on',
}
const NUMBERS = { orders_po: 20, orders_so: 20, FNL: 10, DRW: 10, TAD: 10, FZN: 5, EZN: 5, TMP: 3, approvals: 5, factory: 20, guarantees: 5, finance: 10, support: 5 } // prettier-ignore
const TRAITS = ['ordinary', 'high value', 'disputed', 'amended', 'partly delivered', 'closed']
const DUTY = { FNL: 10, DRW: 10, TAD: 5, FZN: 5, EZN: 5, TMP: 5 }
const money = n => (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2)
const nr = (word, i) => `${word}-${String(i).padStart(2, '0')}`
const list = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1, TRAITS[i % TRAITS.length]))

/** The invented records, the same at every call. The expected figures use quantity × price × rate and nothing of the app. */
export function invented() {
  const rows = Object.fromEntries(Object.keys(FORMS).map(k => [k, []]))
  const expect = (id, line, figure, currency, value) =>
    rows.expected.push([id, line, figure, '2026', currency, money(value), 'INVENTED', ''])
  const amount = (i, trait) => ({ quantity: 100 * i, price: trait === 'high value' ? 1250.5 : 12.25 + i, rate: 50 })
  for (const [kind, n] of [
    ['PO', NUMBERS.orders_po],
    ['SO', NUMBERS.orders_so],
  ])
    // prettier-ignore
    list(n, (i, trait) => {
      const { quantity, price, rate } = amount(i, trait)
      const id = nr(`UAT-${kind}`, i)
      const version = trait === 'amended' ? 2 : 1
      rows.orders.push([id, kind, id, version, '2026-01-05', 'Purchasing manager', 1, kind === 'PO' ? 'Cotton yarn' : 'Knitted shirts', quantity, 'KG', price, 'USD', rate, trait]) // prettier-ignore
      expect(id, 1, 'order amount', 'USD', quantity * price)
      expect(id, 1, 'order amount', 'EGP', quantity * price * rate)
    })
  const imports = Object.keys(DUTY).flatMap(module => list(NUMBERS[module], (i, trait) => ({ module, i, trait })))
  imports.forEach(({ module, i, trait }, at) => {
    const order = (at % NUMBERS.orders_po) + 1
    const { quantity, price, rate } = amount(order, TRAITS[(order - 1) % TRAITS.length])
    const part = trait === 'partly delivered' ? quantity / 4 : quantity / 5 // an order carries up to three imports
    const value = part * price * rate
    const id = nr(`UAT-${module}`, i)
    rows.declarations.push([id, module, id, 'IMPORT', '2026-02-10', nr('UAT-PO', order), 1, 1, part, 'KG', money(value), DUTY[module], 14, trait]) // prettier-ignore
    const duty = Number(money((value * DUTY[module]) / 100))
    expect(id, 1, 'duty', 'EGP', duty)
    expect(id, 1, 'VAT', 'EGP', ((Number(money(value)) + duty) * 14) / 100)
    if (module === 'TMP')
      rows.machinery.push([id, id, `SN-${1000 + i}`, 'Knitting machine', '2027-02-10', 'Hall 1', trait])
  })
  list(NUMBERS.factory, (i, trait) => rows.factory.push([nr('UAT-FO', i), nr('FO', i), 'Knitted shirts', 'Cotton yarn', nr(i % 2 ? 'UAT-DRW' : 'UAT-TAD', (i % 10) + 1), 105 * i, 100 * i, 1.05, 1.04, trait])) // prettier-ignore
  list(NUMBERS.approvals, (i, trait) => rows.approvals.push([nr('UAT-APP', i), nr('IDA', i), 'Industrial development', 'Cotton yarn', 5000 * i, '2026-01-01', '2026-12-31', trait])) // prettier-ignore
  list(NUMBERS.guarantees, (i, trait) => rows.guarantees.push([nr('UAT-GRT', i), nr('GRT', i), 'BANK', 100000 * i, nr('UAT-TAD', i), 40000 * i, '2027-01-31', trait])) // prettier-ignore
  list(NUMBERS.guarantees, i => expect(nr('UAT-GRT', i), '', 'guarantee still free', 'EGP', 60000 * i))
  list(NUMBERS.finance, (i, trait) => rows.finance.push([nr('UAT-FIN', i), nr('JV', i), '2026-12-31', 6900, 100 * i, '', 'EGP', nr('UAT-FNL', i), trait])) // prettier-ignore
  list(NUMBERS.finance, i => expect(nr('UAT-FIN', i), '', 'booked', 'EGP', 100 * i))
  list(NUMBERS.support, (i, trait) => rows.support.push([nr('UAT-EDF', i), 'Invented programme', nr('UAT-SO', i), 100000, 5, 4000, 1000, trait])) // prettier-ignore
  list(NUMBERS.support, i => expect(nr('UAT-EDF', i), '', 'support still to come', 'EGP', Math.min(5000, 4000) - 1000))
  return rows
}

const cell = v => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v))
export const csv = (head, rows) => `${[head.split(','), ...rows].map(r => r.map(cell).join(',')).join('\n')}\n`
export function parse(text) {
  const rows = [...text.trimEnd().split(/\r?\n/)].map(line =>
    [...`,${line}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1] ?? m[2] ?? '').replaceAll('""', '"')),
  )
  return rows.slice(1).map(r => Object.fromEntries(rows[0].map((name, i) => [name, r[i] ?? ''])))
}

/** Case by case, line, figure, period and currency. A figure that nobody signed is told, however well it fits. */
export function compareFigures(expected, actual) {
  const key = r => [r.case, r.line, r.figure, r.period, r.currency].join('|')
  const have = new Map(actual.map(r => [key(r), r]))
  const wanted = new Set(expected.map(key))
  const row = (r, want, got) => {
    const known = want !== '' && got !== undefined && got !== ''
    const difference = known ? money(Number(got) - Number(want)) : ''
    const fits = known && Number(difference) === 0
    const result = !known ? 'MISSING' : !fits ? 'DIFFERENT' : r.signed_on ? 'SAME' : 'SAME, NOT SIGNED'
    return [r.case, r.line, r.figure, r.period, r.currency, want, got ?? '', difference, result, '', '', '', '', '']
  }
  return [
    ...expected.map(r => row(r, r.expected, have.get(key(r))?.actual)),
    ...actual.filter(r => !wanted.has(key(r))).map(r => row(r, '', r.actual)),
  ]
}

function write(folder) {
  const rows = invented()
  for (const [part, of] of [
    ['forms', () => []],
    ['invented', name => rows[name]],
  ]) {
    // prettier-ignore
    mkdirSync(join(folder, part), { recursive: true })
    for (const [name, head] of Object.entries(FORMS))
      writeFileSync(join(folder, part, `${name}.csv`), csv(head, of(name)))
  }
}
function compareFiles([expected, actual, out]) {
  const rows = compareFigures(...[expected, actual].map(f => parse(readFileSync(f, 'utf8'))))
  writeFileSync(out, csv(FORMS.variances, rows))
  const open = rows.filter(r => !r[8].startsWith('SAME')).length
  console.log(
    `${rows.length} figures, ${open} different or missing, ${rows.filter(r => r[8] === 'SAME').length} signed and the same`,
  )
  process.exitCode = open ? 1 : 0
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [first, ...rest] = process.argv.slice(2)
  if (!first) throw new Error('Usage: node scripts/uat-kit.mjs <folder> | --compare <expected> <actual> <variances>')
  if (first === '--compare') compareFiles(rest)
  else write(first)
}
