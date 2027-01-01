import { ORIGIN, qty } from '@/features/shipments/goods'
import { Badge, C, Td } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { num, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import { isoDay } from '@/shared/lib/when'
import { useVersions } from '../../hooks/useApproved'
import { BILLING } from '../../lib/billing'
import { VERSION, type Version } from '../../lib/approved'

const line = (...parts: unknown[]) => parts.filter(Boolean).join(' · ')

function One({ v }: { v: Version }) {
  return (
    <section style={{ borderTop: `1px solid ${C.border}`, padding: '12px 0', color: C.sec, fontSize: 13 }}>
      <Badge color={v.status === 'APPROVED' ? C.green : C.red}>{VERSION[v.status]}</Badge>{' '}
      <Value>{line(v.by, v.on, v.ref)}</Value>
      <div style={{ color: C.faint, fontSize: 12 }}>
        <Word>{ORIGIN[v.origin]}</Word> <Value>{line(v.source, v.recorded_by, isoDay(v.at))}</Value>
      </div>
      {v.billing && (
        <div>
          <Word>{BILLING[v.kind].said}</Word> <Value>{v.billing}</Value>
        </div>
      )}
      {v.checked && (
        <div>
          <Word>{v.checked.result === 'CONFIRMED' ? 'Compared with the ERP by' : 'Refused by'}</Word>{' '}
          <Value>{line(v.checked.by, v.checked.on, v.checked.evidence)}</Value>
        </div>
      )}
      <Table heads={['LINE', 'QUANTITY', 'PRICE', 'CANCELLED']}>
        {(v.terms?.lines ?? []).map(t => (
          <tr key={t.line_no}>
            <Td>
              <Value>{line(t.line_no, t.item_code)}</Value>
            </Td>
            <Td style={num}>
              <Value>{`${qty(t.qty)} ${t.uom ?? ''}`}</Value>
            </Td>
            <Td style={num}>
              <Value>{`${qty(t.unit_price)} ${v.terms?.currency ?? ''}`}</Value>
            </Td>
            <Td style={num}>
              <Value>{qty(t.cancelled_qty)}</Value>
            </Td>
          </tr>
        ))}
      </Table>
    </section>
  )
}

/** Every version of an order that was approved, the newest first; none is ever changed */
export function Versions({ order, no, close }: { order: string; no: string; close: () => void }) {
  const { answer, why, load } = useVersions(order)
  return (
    <RecordWindow kicker="APPROVED VERSIONS" title={no} busy={false} close={close}>
      <NoAnswer why={why} again={() => void load()} />
      {(answer ?? []).map(v => (
        <One key={v.id} v={v} />
      ))}
    </RecordWindow>
  )
}
