import { downloadCsv } from '@/shared/lib/download'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { byDocument, exceptionFile, exceptionName, type Home } from '../lib/qiz'

/** One list of what stands in the way in the open periods, worked out new every time */
export function Exceptions({ m, home }: { m: QizPage; home: Home }) {
  const list = home.exceptions
  function show(period: string) {
    m.show(period)
    m.setTab('PERIODS')
  }
  return (
    <Card
      title="EXCEPTIONS"
      right={
        <Btn
          small
          variant="ghost"
          disabled={!list.length}
          onClick={() => downloadCsv('qualified-zones-exceptions', exceptionFile(list))}
        >
          DOWNLOAD CSV
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          What is missing or wrong in the periods that are still open. A line goes away by itself when it is put right.
        </Hint>
      </div>
      {list.length === 0 ? (
        <Empty>Nothing stands in the way.</Empty>
      ) : (
        <Table list="qualified-exceptions" ownFile heads={['FACTORY', 'PERIOD', 'INVOICE', 'WHAT IS MISSING', '']}>
          {byDocument(list).map(({ key, first: x, kinds }) => (
            <tr key={key}>
              <Td style={{ color: C.text }}>
                <Value>{x.facility}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {x.first_day} – {x.last_day}
                </Value>
              </Td>
              <Td>{x.document_ref ? <Value>{`${x.document_ref} · ${x.day}`}</Value> : <Word>Whole period</Word>}</Td>
              <Td>
                {kinds.map(k => (
                  <div key={k}>
                    <Word>{exceptionName(k)}</Word>
                  </div>
                ))}
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => show(x.period_id)}>
                  SHOW
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
