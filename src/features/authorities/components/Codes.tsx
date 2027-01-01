import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAuthorities'
import { type Scope, scopeForm } from '../lib/authorities'
import { Small } from './parts'

const days = ({ from, to }: Scope) => (from || to ? `${from ?? '…'} – ${to ?? '…'}` : null)

/** Which HS codes each authority looks at. One list for everybody; the Portal Super Admin keeps it. */
export function Codes({ m, rows }: { m: Loaded; rows: Scope[] }) {
  const edit = m.home.super
  return (
    <Card
      title="HS CODES OF THE AUTHORITIES"
      right={
        edit && (
          <Btn small onClick={() => m.code.open(scopeForm(m.home.authorities))}>
            + NEW HS CODE
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Read from Annex 8 of GOEIC and from the customs tariff. A customs broker has not confirmed the list yet. A
          code also counts for every longer code that begins with it.
        </Hint>
      </div>
      {rows.length === 0 ? (
        <Empty>No HS codes yet.</Empty>
      ) : (
        <Table
          list="authority-codes"
          heads={['HS CODE', 'AUTHORITY', 'GOODS THAT THE RULE MEANS', 'WAITS', 'RULE', 'VALID', ...(edit ? [''] : [])]}
        >
          {rows.map(s => (
            <tr key={s.id}>
              <Td style={{ color: C.text }}>
                <Value>{s.hs}</Value>
              </Td>
              <Td>
                <Value>{s.authority}</Value>
              </Td>
              <Td>
                <Typed>{s.goods}</Typed>
              </Td>
              <Td>
                <Word>{s.whole ? 'All goods' : 'Only some goods: the app asks'}</Word>
              </Td>
              <Td>
                <Value>{s.basis}</Value>
              </Td>
              <Td style={nowrap}>{days(s) ? <Value>{days(s)}</Value> : <Word>No last day</Word>}</Td>
              {edit && (
                <Td>
                  <Small press={() => m.code.open(scopeForm(m.home.authorities, s))}>EDIT</Small>
                </Td>
              )}
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
