import Link from '@/shared/lib/nav'
import { money } from '@/features/obligations/parts'
import { C, Td } from '@/shared/ui/kit'
import { Card, num, Table, Value, Word } from '@/shared/ui/register'
import { AREAS, linesOf, type Home, type Line } from '../lib/tower'

function Notes({ l }: { l: Line }) {
  return (
    <Td style={{ color: C.amber, fontSize: 12 }}>
      {l.unknown > 0 && <span>{`${l.unknown} without an amount`}</span>}
      {l.late > 0 && <span style={{ color: C.red }}>{`${l.late} late`}</span>}
    </Td>
  )
}

function Row({ l }: { l: Line }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Word>{l.label}</Word>
      </Td>
      <Td style={num}>
        <Value>{l.currency ? `${money(l.value)} ${l.currency}` : l.value}</Value>
      </Td>
      <Notes l={l} />
    </tr>
  )
}

/** One card for each area. The amounts stand under each other and are never added: the same duty can be suspended, covered and claimed. */
export function Areas({ home }: { home: Home }) {
  const shown = AREAS.map(a => ({ ...a, lines: linesOf(home, a) })).filter(a => a.lines.length)
  return (
    <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))' }}>
      {shown.map(a => (
        <Card
          key={a.title}
          title={a.title}
          right={
            <Link href={a.page} style={{ color: C.blue, fontSize: 12 }}>
              OPEN
            </Link>
          }
        >
          <Table heads={['FIGURE', 'VALUE', '']}>
            {a.lines.map(l => (
              <Row key={l.key} l={l} />
            ))}
          </Table>
        </Card>
      ))}
    </div>
  )
}
