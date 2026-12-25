// The file of the accounting program: its columns, how it is read, and the entry an adjustment waits for.
import { toIsoDate } from '@/shared/lib/sheet'
import type { Accounting, Adjustment } from './adjustments'

export type EntryRow = Record<'entry_no' | 'day' | 'account' | 'debit' | 'credit' | 'currency' | 'text', string>
/** The headings of the file, in English in every language so that the same file always works */
export const COLUMNS: Record<keyof EntryRow, string> = {
  ...{ entry_no: 'ENTRY', day: 'DAY', account: 'ACCOUNT', debit: 'DEBIT', credit: 'CREDIT', currency: 'CURRENCY' },
  text: 'TEXT',
}
const KEYS = Object.keys(COLUMNS) as (keyof EntryRow)[]
const NEEDED = KEYS.filter(k => k !== 'text')
/** 1,234.50 as 1234.50; what is no amount stays as it is, so that the answer can name its row */
const plain = (v: string) => (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(v) ? v.replace(/,/g, '') : v)

/** The rows of the file, or the heading that is missing. Empty rows are left out. */
export function entriesOf(rows: string[][]): { rows: EntryRow[]; missing: string } {
  const at = rows.findIndex(r => r.some(c => c.toUpperCase() === COLUMNS.entry_no))
  const heads = (rows[at] ?? []).map(c => c.toUpperCase())
  const missing = NEEDED.filter(k => !heads.includes(COLUMNS[k])).map(k => COLUMNS[k])
  if (missing.length) return { rows: [], missing: missing.join(', ') }
  const read = (r: string[]) => Object.fromEntries(KEYS.map(k => [k, r[heads.indexOf(COLUMNS[k])] ?? ''])) as EntryRow
  return {
    missing: '',
    rows: rows
      .slice(at + 1)
      .filter(r => r.some(Boolean))
      .map(read)
      .map(r => ({ ...r, day: toIsoDate(r.day) || r.day, debit: plain(r.debit), credit: plain(r.credit) })),
  }
}

const booked = (a: Accounting | null) => !!a && a !== 'MEMO'
/** What Finance has to write in its program: approved, and not in the books yet. The other side of the entry is the choice of Finance. */
export const toBook = (list: Adjustment[]) =>
  list
    .filter(a => ['APPROVED', 'NOTIFIED', 'ACKNOWLEDGED', 'TREATED'].includes(a.status))
    .flatMap(a =>
      a.parts
        .filter(p => booked(p.accounting))
        .map(p => ({
          ...{ ADJUSTMENT: a.adjustment_no, DAY: a.booked_on, ACCOUNT: p.account ?? '', CURRENCY: a.currency },
          ...{ DEBIT: p.amount > 0 ? p.amount : 0, CREDIT: p.amount < 0 ? -p.amount : 0 },
          TEXT: `${a.declaration_no ?? '—'} / ${a.line_no} · ${a.reference}`,
        })),
    )
/** Whether the entry of the books shows what the adjustment needs */
export const fits = (a: Pick<Adjustment, 'books' | 'books_total' | 'currency'>) =>
  !!a.books && a.books.total === a.books_total && a.books.currency === a.currency
