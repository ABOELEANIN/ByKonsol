import { Empty, Td } from '@/shared/ui/kit'
import { Card, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import { dayText } from '@/shared/lib/when'
import { changesOf, type File } from '../lib/finance'

/** The declaration as customs has it, and what every correction changed */
export function Versions({ f }: { f: File }) {
  return (
    <Card title="VERSIONS OF THE DECLARATION">
      {f.versions.length === 0 ? (
        <Empty>The first version is kept when the declaration is submitted.</Empty>
      ) : (
        <Table heads={['VERSION', 'DATE', 'BY', 'PAPER', 'WHAT CHANGED']}>
          {f.versions.map((v, i) => (
            <tr key={v.no}>
              <Td>
                <Value>{v.no}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{dayText(v.at)}</Value>
              </Td>
              <Td>
                <Value>{v.by ?? '—'}</Value>
              </Td>
              <Td>
                <Value>{v.paper ?? '—'}</Value>
                {v.reason && (
                  <div style={{ fontSize: 12 }}>
                    <Typed>{v.reason}</Typed>
                  </div>
                )}
              </Td>
              <Td>
                {i === 0 && <Word>First version</Word>}
                {changesOf(v, f.versions[i - 1]).map(c => (
                  <div key={`${c.line}${c.what}`} style={{ fontSize: 12 }}>
                    {c.line !== null && <Value>{`${c.line} · `}</Value>}
                    <Word>{c.what}</Word> <Value>{`${c.was} / ${c.now}`}</Value>
                  </div>
                ))}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
