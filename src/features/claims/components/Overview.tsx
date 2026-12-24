import { Badge, C, Empty, Switch, Td } from '@/shared/ui/kit'
import type { Claims } from '../hooks/useClaims'
import { colorOf, DEADLINES, labelIn, money, uncovered, type Home, type Money } from '../lib/claims'
import { Card, grid, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'

function Figure({
  label,
  value,
  color = C.text,
  note,
}: {
  label: string
  value: number
  color?: string
  note?: string
}) {
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px' }}>
      <div style={{ color: C.faint, fontSize: 11 }}>{label}</div>
      <div style={{ color, fontSize: 17, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        <Value>{money(value)}</Value>
      </div>
      {note && <div style={{ color: C.amber, fontSize: 11 }}>{note}</div>}
    </div>
  )
}

/** The amounts of one currency. Suspended duty, guarantees, paid duty and claims stay apart. */
function MoneyOf({ m }: { m: Money }) {
  const open = uncovered(m)
  return (
    <Card title={m.currency}>
      <div style={{ ...grid, padding: 14 }}>
        <Figure
          label="DUTY AND TAX SUSPENDED (ESTIMATE)"
          value={m.suspended}
          note={m.suspended_unknown ? `Lots without a value: ${m.suspended_unknown}` : undefined}
        />
        <Figure label="GUARANTEES IN USE" value={m.guarantee_used} />
        <Figure label="GUARANTEES IN TOTAL" value={m.guaranteed} />
        <Figure
          label="IN USE AFTER THEIR LAST DAY"
          value={m.guarantee_expired}
          color={m.guarantee_expired ? C.red : C.text}
        />
        <Figure label="SUSPENDED WITHOUT A GUARANTEE" value={open} color={open ? C.orange : C.text} />
        <Figure label="PAID DUTY" value={m.duty_paid} />
        <Figure label="DUTY BACK, PROVEN BY EXPORTS" value={m.duty_back} />
        <Figure label="DUTY BACK, ALREADY CLAIMED" value={m.duty_claimed} />
        <Figure label="CLAIMS NOT SENT YET" value={m.not_sent} />
        <Figure label="CLAIMS WITHOUT A DECISION" value={m.pending} />
        <Figure label="APPROVED, NOT RECEIVED" value={m.outstanding} color={m.outstanding ? C.amber : C.text} />
        <Figure label="RECEIVED" value={m.received} color={C.green} />
      </div>
    </Card>
  )
}

function Deadlines({ home }: { home: Home }) {
  return (
    <Card title="DEADLINES">
      {home.deadlines.length === 0 ? (
        <Empty>No deadlines.</Empty>
      ) : (
        <Table heads={['WHAT', 'FOR', 'DAY', 'DAYS LEFT']}>
          {home.deadlines.map(d => (
            <tr key={d.kind + d.what + d.due}>
              <Td>
                <Word>{labelIn(DEADLINES, d.kind)}</Word>
              </Td>
              <Td>
                <Value>{d.what}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{d.due}</Value>
              </Td>
              <Td>
                <Badge color={C[colorOf(d.days_left)]}>{d.days_left < 0 ? 'OVERDUE' : String(d.days_left)}</Badge>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function Overview({ m, home }: { m: Claims; home: Home }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {home.money.length === 0 && <Empty>No guarantees, claims or suspended duty yet.</Empty>}
      {home.money.map(x => (
        <MoneyOf key={x.currency} m={x} />
      ))}
      <Deadlines home={home} />
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', color: C.sec, fontSize: 13 }}>
        <Switch
          on={home.two_people}
          label="Two people for every claim"
          disabled={m.busy}
          onClick={() => m.setTwoPeople(!home.two_people)}
        />
        <Word>Two people for every claim</Word>
      </div>
      <Hint>
        The person who prepared a claim cannot approve it. Another admin or the Logistics Director approves it. Switch
        this off when one person does all the work; the change is kept in the history.
      </Hint>
    </div>
  )
}
