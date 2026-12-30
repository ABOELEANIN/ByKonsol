import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, RecordWindow, Table, Tick, Value, Word } from '@/shared/ui/register'
import { isoMinute } from '@/shared/lib/when'
import { useSources, type SourcesModel } from '../../hooks/useApproved'
import { RESULT, type Message, type Source } from '../../lib/approved'
import { EXAMPLE } from '../../lib/erpExample'

const minute = (at: string | null) => isoMinute(at) || '—'

function System({ m, s }: { m: SourcesModel; s: Source }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{s.name}</Value>
      </Td>
      <Td>
        <Value>{s.kinds.join(' · ')}</Value>
      </Td>
      <Td>
        <Value>{`…${s.key_end}`}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{s.since}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{minute(s.last)}</Value>
      </Td>
      <Td>
        {s.closed ? (
          <Badge color={C.faint}>Closed</Badge>
        ) : (
          <Btn small variant="ghost" color={C.red} onClick={() => m.ending.open({ id: s.id, name: s.name })}>
            CLOSE THE CONNECTION
          </Btn>
        )}
      </Td>
    </tr>
  )
}

function Row({ x }: { x: Message }) {
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{minute(x.at)}</Value>
      </Td>
      <Td>
        <Value>{x.source ?? '—'}</Value>
      </Td>
      <Td style={{ color: C.text }}>
        <Value>{[x.kind, x.order_no, x.revision].filter(Boolean).join(' · ')}</Value>
      </Td>
      <Td>
        <Badge color={x.result === 'REFUSED' ? C.red : C.green}>{RESULT[x.result]}</Badge>
      </Td>
      <Td>
        <Value>{x.said ?? '—'}</Value>
      </Td>
    </tr>
  )
}

/** The key of a new connection: told once */
function Key({ m }: { m: SourcesModel }) {
  if (!m.key) return null
  return (
    <RecordWindow kicker="CONNECTED SYSTEMS" title="KEY OF THE CONNECTION" busy={false} close={m.forget}>
      <Hint>Copy the key into your ERP now. It is shown once: only a part of it is kept here.</Hint>
      <div style={{ color: C.text, wordBreak: 'break-all', margin: '12px 0', userSelect: 'all' }}>
        <Value>{m.key}</Value>
      </div>
    </RecordWindow>
  )
}

function Windows({ m }: { m: SourcesModel }) {
  const { row: f, change, close } = m.form
  const end = m.ending
  return (
    <>
      {f && (
        <RecordWindow
          kicker="CONNECTED SYSTEMS"
          title="CONNECT AN ERP"
          busy={m.busy}
          close={close}
          save={() => void m.connect(f)}
        >
          <Field label="NAME OF THE SYSTEM" required>
            <Input value={f.name} maxLength={100} onChange={e => change(x => ({ ...x, name: e.target.value }))} />
          </Field>
          <Tick on={f.po} set={po => change(x => ({ ...x, po }))}>
            It sends purchase orders of material
          </Tick>
          <Tick on={f.so} set={so => change(x => ({ ...x, so }))}>
            It sends sales orders of finished goods
          </Tick>
        </RecordWindow>
      )}
      {end.row && (
        <RecordWindow
          kicker="CONNECTED SYSTEMS"
          title="CLOSE THE CONNECTION"
          busy={m.busy}
          close={end.close}
          save={() => void m.end(end.row!.id)}
        >
          <Value>{end.row.name}</Value>
          <Hint>Its key stops working at once. Orders that came in stay as they are.</Hint>
        </RecordWindow>
      )}
      <Key m={m} />
    </>
  )
}

/** The systems that send approved orders themselves, and what they sent */
export function Connections({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const m = useSources(flash)
  if (!m.home) return <Waiting why={m.why} again={m.load} />
  const { sources, messages } = m.home
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Card
        title="CONNECTED SYSTEMS"
        right={
          <Btn small onClick={() => m.form.open({ name: '', po: true, so: true })}>
            + CONNECT AN ERP
          </Btn>
        }
      >
        <div style={{ padding: '10px 16px' }}>
          <Hint>
            A connected ERP sends its approved orders itself. They count at once, and only the ERP changes or withdraws
            them.
          </Hint>
        </div>
        {sources.length ? (
          <Table heads={['SYSTEM', 'ORDERS', 'KEY', 'SINCE', 'LAST MESSAGE', '']}>
            {sources.map(s => (
              <System key={s.id} m={m} s={s} />
            ))}
          </Table>
        ) : (
          <Empty>No system is connected.</Empty>
        )}
      </Card>
      <Card title="LAST MESSAGES">
        {messages.length ? (
          <Table list="order-messages" heads={['TIME', 'SYSTEM', 'ORDER', 'RESULT', 'WHY']}>
            {messages.map(x => (
              <Row key={x.id} x={x} />
            ))}
          </Table>
        ) : (
          <Empty>No message yet.</Empty>
        )}
      </Card>
      <Card title="HOW THE ERP SENDS AN ORDER">
        <div style={{ padding: '10px 16px', color: C.sec, fontSize: 13 }}>
          <Word>One message for each approved version of an order, with the key in the header Authorization:</Word>
          <pre
            translate="no"
            tabIndex={0}
            style={{ color: C.text, fontSize: 12, overflowX: 'auto', whiteSpace: 'pre', margin: '8px 0' }}
          >
            {EXAMPLE}
          </pre>
          <Hint>
            A change needs a higher revision. The same message can be sent again without harm. Status is approved,
            withdrawn, closed or cancelled. For a sales order, kind is SO.
          </Hint>
        </div>
      </Card>
      <Windows m={m} />
    </div>
  )
}
