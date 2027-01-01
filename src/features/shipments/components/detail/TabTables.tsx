'use client'
import Link from '@/shared/lib/nav'
import { Fields } from '@/features/customs/fields'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, num, RecordWindow, Table, Typed, Value, Word } from '@/shared/ui/register'
import { When } from '@/shared/ui/TimeZone'
import { useRecords, type RecordsPage } from '../../hooks/useRecords'
import { fieldsOf, titleOf } from '../../lib/records'
import type { TabCell, TabTable } from '../../lib/tabRows'

const TONES = { open: C.amber, good: C.green, bad: C.red }

function Said({ c }: { c: TabCell }) {
  if (c.at) return <When at={c.at} />
  if (c.w) return c.tone ? <Badge color={TONES[c.tone]}>{c.w}</Badge> : <Word>{c.w}</Word>
  if (c.t) return <Typed>{c.t}</Typed>
  return <Value>{c.v ?? '—'}</Value>
}
const Cell = ({ c }: { c: TabCell }) => (
  <Td style={{ ...(c.num ? num : {}), ...(c.v && c.tone ? { color: TONES[c.tone] } : {}) }}>
    {c.href ? (
      <Link href={c.href} style={{ color: C.blue, fontWeight: 600 }}>
        <Said c={c} />
      </Link>
    ) : (
      <Said c={c} />
    )}
  </Td>
)

/** What can be done with a line that is kept on this tab */
function Tools({ t, form, m }: { t: TabTable; form: Record<string, string>; m: RecordsPage }) {
  const { records } = t
  if (!records) return null
  return (
    <Td>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Btn small variant="ghost" disabled={m.busy} onClick={() => m.open(records, form)}>
          {form.id ? 'EDIT' : 'ENTER'}
        </Btn>
        {form.id && <ReasonButton busy={m.busy} label="REMOVE" run={why => m.remove(records.kind, form.id, why)} />}
      </div>
    </Td>
  )
}
/** The button of a list that is kept here, or the way to the page that owns it */
function Beside({ t, m }: { t: TabTable; m: RecordsPage }) {
  const { records, link } = t
  if (records?.add)
    return (
      <Btn small variant="ghost" disabled={m.busy} onClick={() => m.open(records)}>
        {records.add}
      </Btn>
    )
  if (!link) return null
  return (
    <Link href={link.href} style={{ color: C.blue, fontSize: 13, fontWeight: 600 }}>
      {link.label}
    </Link>
  )
}
function One({ t, file, m }: { t: TabTable; file: string; m: RecordsPage }) {
  return (
    <Card title={t.title} right={<Beside t={t} m={m} />}>
      {t.rows.length ? (
        <Table list={t.list} file={file} heads={t.records ? [...t.heads, ''] : t.heads}>
          {t.rows.map(r => (
            <tr key={r.key}>
              {r.cells.map((c, i) => (
                <Cell key={t.heads[i]} c={c} />
              ))}
              {r.form && <Tools t={t} form={r.form} m={m} />}
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>{t.empty}</Empty>
      )}
    </Card>
  )
}

/** What a tab of the shipment shows: lists to search, to order and to take as a file, and the lists that are kept here */
export default function TabTables({ id, tables, file }: { id: string; tables: TabTable[]; file: string }) {
  const m = useRecords(id)
  const { row } = m.form
  return (
    <div style={{ display: 'grid', gap: 16, marginBottom: 20 }}>
      {tables.map(t => (
        <One key={t.list} t={t} file={file} m={m} />
      ))}
      {row && (
        <RecordWindow
          kicker="SHIPMENT"
          title={titleOf(row.records.kind)}
          busy={m.busy}
          close={m.form.close}
          save={() => m.save(row)}
        >
          <Fields
            specs={fieldsOf(row.records.kind, row.values, row.records.choices)}
            values={row.values}
            set={part => m.form.change(r => ({ ...r, values: { ...r.values, ...part } }))}
          />
        </RecordWindow>
      )}
      {m.node}
    </div>
  )
}
