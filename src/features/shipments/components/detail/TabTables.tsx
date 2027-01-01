'use client'
import Link from 'next/link'
import { Badge, C, Empty, Td } from '@/shared/ui/kit'
import { Card, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { When } from '@/shared/ui/TimeZone'
import type { TabCell, TabTable } from '../../lib/tabRows'

const TONES = { open: C.amber, good: C.green, bad: C.red }

function Said({ c }: { c: TabCell }) {
  if (c.at) return <When at={c.at} />
  if (c.w) return c.tone ? <Badge color={TONES[c.tone]}>{c.w}</Badge> : <Word>{c.w}</Word>
  if (c.t) return <Typed>{c.t}</Typed>
  return <Value>{c.v ?? '—'}</Value>
}
const Cell = ({ c }: { c: TabCell }) => (
  <Td style={c.num ? num : undefined}>
    {c.href ? (
      <Link href={c.href} style={{ color: C.blue, fontWeight: 600 }}>
        <Said c={c} />
      </Link>
    ) : (
      <Said c={c} />
    )}
  </Td>
)

/** What a tab of the shipment only shows: lists to search, to order and to take as a file */
export default function TabTables({ tables, file }: { tables: TabTable[]; file: string }) {
  return (
    <div style={{ display: 'grid', gap: 16, marginBottom: 20 }}>
      {tables.map(t => (
        <Card key={t.list} title={t.title}>
          {t.rows.length ? (
            <Table list={t.list} file={file} heads={t.heads}>
              {t.rows.map(r => (
                <tr key={r.key}>
                  {r.cells.map((c, i) => (
                    <Cell key={t.heads[i]} c={c} />
                  ))}
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>{t.empty}</Empty>
          )}
        </Card>
      ))}
    </div>
  )
}
