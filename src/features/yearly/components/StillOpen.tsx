import { labelIn } from '@/features/industrial/parts'
import { C, Td } from '@/shared/ui/kit'
import { Card, Hint, Table, Value, Word } from '@/shared/ui/register'
import { WRITTEN } from '../lib/workflow'
import { BLOCKERS, PERIODS, type Year } from '../lib/yearly'

/** Codes of steps are told in words; days, numbers of papers and of differences stay as they are */
const words = (code: string, what: string) =>
  code === 'STEPS' ? what.split(', ').map(s => labelIn([...WRITTEN, ...PERIODS], s)) : null

/** What keeps a fiscal year open, in the order in which it is worked off */
export function StillOpen({ y }: { y: Year }) {
  if (!y.still_open.length) return null
  return (
    <>
      <Card title="WHAT KEEPS THE YEAR OPEN">
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            The year can be closed when this list is empty. Differences are answered on the page CUSTOMS SETTLEMENTS.
          </Hint>
        </div>
        <Table heads={['WHAT', 'HOW MANY', 'WHICH']}>
          {y.still_open.map(o => (
            <tr key={o.code}>
              <Td style={{ color: C.text }}>
                <Word>{labelIn(BLOCKERS, o.code)}</Word>
              </Td>
              <Td>
                <Value>{o.n}</Value>
              </Td>
              <Td>
                {words(o.code, o.what ?? '')?.map(w => (
                  <div key={w}>
                    <Word>{w}</Word>
                  </div>
                )) ?? <Value>{o.what ?? ''}</Value>}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      <div style={{ height: 14 }} />
    </>
  )
}
