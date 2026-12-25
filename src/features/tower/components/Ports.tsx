import { Named } from '@/features/industrial/parts'
import { money } from '@/features/obligations/parts'
import { Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, num, Table, Value, Word } from '@/shared/ui/register'
import { direction, feesOf, ROLES, roles, type Home, type Port } from '../lib/tower'

const Days = ({ days, of }: { days: number | null; of: number }) => (
  <Td style={num}>
    <Value>{days === null ? '—' : days}</Value>
    {days !== null && <div style={{ fontSize: 12 }}>{`from ${of} records`}</div>}
  </Td>
)

function Row({ p }: { p: Port }) {
  return (
    <tr>
      <Named code={p.name ?? p.code} below={p.code} />
      <Td>
        <Word>{direction(p.direction)}</Word>
      </Td>
      <Td style={num}>
        <Value>{p.declarations}</Value>
      </Td>
      <Days days={p.clearing_days} of={p.cleared} />
      {p.role === 'POD' && <Days days={p.dwell_days} of={p.dwell} />}
      {p.role === 'POF' && (
        <Td style={num}>
          {feesOf(p).map(f => (
            <div key={f.currency}>
              <Value>{`${money(f.amount)} ${f.currency}`}</Value>
            </div>
          ))}
        </Td>
      )}
    </tr>
  )
}

/** The ports by what they do: a port of filing is judged by its clearance, a port of discharge by how long goods stay there */
export function Ports({ home }: { home: Home }) {
  if (!home.ports.length) return <Empty>No declaration names its ports yet.</Empty>
  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <Hint>
          Only declarations that name the port are counted, and an average only uses records with both days. Waiting
          times of ships and damage are not recorded in the app, so they are not shown.
        </Hint>
      </div>
      {roles.map(role => {
        const mine = home.ports.filter(p => p.role === role)
        if (!mine.length) return null
        const last = { POF: ['PAID FEES'], POL: [], POD: ['DAYS IN THE PORT'] }[role]
        return (
          <div key={role} style={{ marginBottom: 14 }}>
            <Card title={ROLES[role]}>
              <Table list="ports" heads={['PORT', 'DIRECTION', 'DECLARATIONS', 'DAYS TO RELEASE', ...last]}>
                {mine.map(p => (
                  <Row key={`${p.code}${p.direction}`} p={p} />
                ))}
              </Table>
            </Card>
          </div>
        )
      })}
    </>
  )
}
