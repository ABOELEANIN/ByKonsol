import { C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, Table, Value, Word } from '@/shared/ui/register'
import { RIGHT_NAMES, rights, said, type Home } from '../lib/offices'

const tone = (b: boolean | null) => ({ color: b === null ? C.orange : C.sec })

/** Places of the country for which nobody has said what may be done there; those used most come first */
export function Gaps({ home: { gaps } }: { home: Home }) {
  return (
    <Card title="WHAT NOBODY HAS SAID YET">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          A declaration cannot use a place for something that nobody has confirmed. Bring in a published list, or write
          the proof down on the page of the place in customs.
        </Hint>
      </div>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', padding: '0 16px 12px', color: C.sec, fontSize: 13 }}>
        <span>
          <Word>Places</Word>{' '}
          <b>
            <Value>{gaps.places}</Value>
          </b>
        </span>
        {rights.map(r => (
          <span key={r}>
            <Word>{RIGHT_NAMES[r]}</Word>{' '}
            <b>
              <Value>{gaps[r]}</Value>
            </b>
          </span>
        ))}
      </div>
      {gaps.rows.length ? (
        <Table
          list="customs-office-gaps"
          heads={['PLACE', 'DECLARATIONS', ...rights.map(r => RIGHT_NAMES[r]), 'TO CHECK']}
        >
          {gaps.rows.map(g => (
            <tr key={g.code}>
              <Td>
                <Value>{`${g.code} · ${g.name}`}</Value>
              </Td>
              <Td>
                <Value>{g.used}</Value>
              </Td>
              {rights.map(r => (
                <Td key={r} style={tone(g[r])}>
                  <Word>{said(g[r])}</Word>
                </Td>
              ))}
              <Td style={{ color: C.orange }}>{g.not_in_list ? 'Not in the list that counts' : ''}</Td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>Everything is said about every place of this country.</Empty>
      )}
    </Card>
  )
}
