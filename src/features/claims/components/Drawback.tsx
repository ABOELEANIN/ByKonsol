import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useDrawback, type DrawbackList } from '../hooks/useDrawback'
import { money } from '../lib/claims'
import { rightState, type Right, type Statement } from '../lib/drawback'

const HEADS = [
  ...['IMPORT LINE', 'GOODS', 'DUTY PAID', 'PROVEN BY EXPORTS', 'MAY COME BACK', 'CLAIMED', 'RECEIVED'],
  ...['LEFT TO CLAIM', 'LAST DAY TO EXPORT', 'ENTITLEMENT', ''],
]
const COLORS = { Open: C.green, Closed: C.faint, 'Not opened yet': C.amber }

const Sum = ({ n, of }: { n: number | null; of: Right }) => (
  <Td style={num}>
    <Value>{n === null ? '—' : `${money(n)} ${of.currency}`}</Value>
  </Td>
)

function Step({ r, m }: { r: Right; m: DrawbackList }) {
  const state = rightState(r)
  if (state === 'Open')
    return <ReasonButton busy={m.busy} label="CLOSE" run={note => m.step(r.line_id, 'CLOSE', note)} />
  return (
    <Btn small variant="ghost" disabled={m.busy} onClick={() => void m.step(r.line_id, 'OPEN')}>
      {state === 'Closed' ? 'OPEN AGAIN' : 'OPEN'}
    </Btn>
  )
}

const declared = (r: Right) => `${r.declaration_no ?? '—'} / ${r.line_no}`

function Row({ r, m, may }: { r: Right; m: DrawbackList; may: boolean }) {
  const state = rightState(r)
  return (
    <tr style={{ opacity: r.closed_at ? 0.6 : 1 }}>
      <Td style={{ color: C.text, ...nowrap }}>
        <Value>{declared(r)}</Value>
      </Td>
      <Td>
        <Value>{r.item_code}</Value> <Typed>{r.description}</Typed>
      </Td>
      <Sum n={r.paid} of={r} />
      <Td style={num}>
        <Value>{`${Math.round(r.proven * 1000) / 10}%`}</Value>
      </Td>
      <Sum n={r.entitled} of={r} />
      <Sum n={r.claimed} of={r} />
      <Sum n={r.received} of={r} />
      <Sum n={r.rest} of={r} />
      <Td style={nowrap}>
        <Value>{r.last_day ?? '—'}</Value>
      </Td>
      <Td>
        <Badge color={COLORS[state]}>{state}</Badge>{' '}
        <Value>{[r.opened_at?.slice(0, 10), r.opened_by].filter(Boolean).join(' · ')}</Value>{' '}
        <Typed>{r.closed_why ?? r.note}</Typed>
      </Td>
      <Td>{may && <Step r={r} m={m} />}</Td>
    </tr>
  )
}

const SUMS = [
  ...(['eligible', 'calculated', 'submitted', 'approved', 'received', 'to_receive'] as const),
  ...(['undecided', 'not_approved'] as const),
]
const SUM_HEADS = [
  ...['DUTY PAID ON THESE GOODS', 'CALCULATED FROM EXPORTS', 'SUBMITTED', 'APPROVED', 'RECEIVED'],
  ...['STILL TO RECEIVE', 'WAITS FOR A DECISION', 'NOT APPROVED', 'CURRENCY'],
]
/** One line per currency; customs duty only, VAT comes back another way */
const Statements = ({ list }: { list: Statement[] }) => (
  <Card title="STATEMENT OF THE DRAWBACK">
    <Table heads={SUM_HEADS}>
      {list.map(s => (
        <tr key={s.currency}>
          {SUMS.map(k => (
            <Td key={k} style={{ ...num, color: k === 'to_receive' && s[k] > 0 ? C.amber : C.text }}>
              <Value>{money(s[k])}</Value>
            </Td>
          ))}
          <Td>
            <Value>{s.currency}</Value>
          </Td>
        </tr>
      ))}
    </Table>
  </Card>
)

/** Every import line under drawback whose duty is paid: what may come back, and what already did */
export function Drawback({
  on,
  flash,
  after,
}: {
  on: boolean
  flash: (msg: string, ok?: boolean) => void
  after: () => void
}) {
  const m = useDrawback(flash, after)
  if (!on) return <Empty>Switch on Drawback in Settings to follow duty that can come back.</Empty>
  if (!m.home) return <Waiting why={m.why} again={m.load} />
  const { lines, may, statement = [] } = m.home
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {statement.length > 0 && <Statements list={statement} />}
      <Card title="DRAWBACK ENTITLEMENTS">
        <NoAnswer why={m.why} again={m.load} />
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            Only goods that were imported as DRW and whose duty is paid stand here. Permanent import gives no drawback.
            The amounts follow from the exports, the claims and the money that came in; nobody types them.
          </Hint>
        </div>
        {lines.length ? (
          <Table list="drawback-entitlements" heads={HEADS}>
            {lines.map(r => (
              <Row key={r.line_id} r={r} m={m} may={may} />
            ))}
          </Table>
        ) : (
          <Empty>
            <Word>No drawback line with paid duty yet.</Word>
          </Empty>
        )}
      </Card>
    </div>
  )
}
