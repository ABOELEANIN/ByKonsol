import { Fragment, useState } from 'react'
import { downloadCsv } from '@/shared/lib/download'
import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useForecast, type Forecasts } from '../hooks/useForecast'
import { money } from '../lib/claims'
import { MISSING, newReceipt, sumsOf, type Expected, type ExportMoney } from '../lib/forecast'
import { FormWindow } from './parts'

function Receipts({ e, m }: { e: ExportMoney; m: Forecasts }) {
  return (
    <Table heads={['DAY', 'AMOUNT', 'PAPER OF THE BANK', '']}>
      {e.receipts.map(r => (
        <tr key={r.id} style={{ opacity: r.reversed || r.reverses_id ? 0.6 : 1 }}>
          <Td style={nowrap}>
            <Value>{r.received_on}</Value>
          </Td>
          <Td style={num}>
            <Value>{`${r.reverses_id ? '−' : ''}${money(r.amount)} ${e.currency}`}</Value>
          </Td>
          <Td>
            <Typed>{[r.reference, r.note].filter(Boolean).join(' · ')}</Typed>
          </Td>
          <Td>
            {!r.reversed && !r.reverses_id && <ReasonButton busy={m.busy} run={note => m.takeBack(r.id, note)} />}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

function ExportRow({ e, m }: { e: ExportMoney; m: Forecasts }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{e.declaration_no || '—'}</Value>
        </Td>
        <Td style={nowrap}>
          <Value>{e.released_on || '—'}</Value>
        </Td>
        <Td>
          <Value>{e.to || '—'}</Value>
        </Td>
        <Td style={num}>
          <Value>{e.value === null ? '—' : `${money(e.value)} ${e.currency}`}</Value>
        </Td>
        <Td style={num}>
          <Value>{`${money(e.received)} ${e.currency}`}</Value>
        </Td>
        <Td style={num}>
          <Value>{e.received_pct === null ? '—' : `${e.received_pct} %`}</Value>
        </Td>
        <Td>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            <Btn small onClick={() => m.form.open(newReceipt(e))}>
              + MONEY RECEIVED
            </Btn>
            {e.receipts.length > 0 && (
              <Btn small variant="ghost" onClick={() => setOpen(!open)}>
                HISTORY
              </Btn>
            )}
          </div>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} style={{ background: C.bg, padding: '4px 14px 12px' }}>
            <Receipts e={e} m={m} />
          </td>
        </tr>
      )}
    </>
  )
}

function ExpectedRow({ e }: { e: Expected }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{`${e.declaration_no || '—'} / ${e.line_no}`}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{e.goods ?? ''}</Value>
        </div>
      </Td>
      <Td style={num}>
        <Value>{e.open_value === null ? '—' : money(e.open_value)}</Value>
      </Td>
      <Td style={num}>
        <Value>{e.rate_pct} %</Value>
        {e.trademark_pct !== null && (
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Word>Own trademark</Word>: <Value>+ {e.trademark_pct} %</Value>
          </div>
        )}
        {e.several && <Hint>Several rates fit: the lowest is taken</Hint>}
      </Td>
      <Td style={num}>
        <Value>{e.expected === null ? '—' : `${money(e.expected)} ${e.currency}`}</Value>
      </Td>
      <Td>
        {e.local_pct !== null && (
          <div style={{ fontSize: 12 }}>
            <Word>Local share of the goods</Word>:{' '}
            <Value>{`${e.local_share === null ? '—' : `${e.local_share} %`} / ${e.local_pct} %`}</Value>
          </div>
        )}
        {e.missing && (
          <span style={{ color: C.amber }}>
            <Word>{MISSING[e.missing]}</Word>
          </span>
        )}
      </Td>
    </tr>
  )
}

const file = (list: Expected[]) =>
  list.map(e => ({
    ...{ PROGRAMME: e.programme, DECLARATION: e.declaration_no, LINE: e.line_no, GOODS: e.goods },
    ...{
      RELEASED: e.released_on,
      VALUE: e.open_value,
      'RATE %': e.rate_pct,
      'TRADEMARK %': e.trademark_pct,
      EXPECTED: e.expected,
      'LOCAL SHARE %': e.local_share,
    },
    ...{ CURRENCY: e.currency, MISSING: e.missing ? MISSING[e.missing] : '' },
  }))

/** What could still be claimed. It is an estimate, so it stands apart from claims, approvals and money to receive. */
function ExpectedSupport({ list }: { list: Expected[] }) {
  return (
    <Card
      title="EXPECTED SUPPORT, AN ESTIMATE"
      right={
        list.length > 0 && (
          <Btn small variant="ghost" onClick={() => void downloadCsv('expected-support', file(list))}>
            DOWNLOAD
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Exports that fit a programme of the list and are not in a claim yet, times the rate of the programme. Nobody
          approved it, and it is no money to receive.
        </Hint>
      </div>
      {!list.length ? (
        <Empty>No released export fits a programme of the list.</Empty>
      ) : (
        <Table
          list="expected-support"
          heads={['DECLARATION', 'VALUE NOT CLAIMED', 'RATE %', 'EXPECTED', 'WHAT IS MISSING']}
        >
          {sumsOf(list).map(s => {
            const of = list.filter(e => e.programme === s.programme && e.currency === s.currency)
            return (
              <Fragment key={`${s.programme}${s.currency}`}>
                <tr style={{ background: C.bg }}>
                  <td colSpan={5} style={{ padding: '10px 14px' }}>
                    <Value>{s.programme}</Value> {!of[0].confirmed && <Badge color={C.amber}>Not confirmed</Badge>}{' '}
                    <Word>Nothing missing</Word>: <Value>{`${money(s.ready)} ${s.currency}`}</Value> ·{' '}
                    <Word>All together</Word>: <Value>{`${money(s.all)} ${s.currency}`}</Value>
                  </td>
                </tr>
                {of.map(e => (
                  <ExpectedRow key={`${e.declaration_no}/${e.line_no}`} e={e} />
                ))}
              </Fragment>
            )
          })}
        </Table>
      )}
    </Card>
  )
}

function ReceiptWindow({ m }: { m: Forecasts }) {
  const { row: f, change, close } = m.form
  if (!f) return null
  const set = (part: Partial<typeof f>) => change(x => ({ ...x, ...part }))
  const of = m.home?.exports.find(e => e.declaration_id === f.declaration_id)
  return (
    <FormWindow title="MONEY RECEIVED FROM ABROAD" busy={m.busy} close={close} save={() => m.save(f)}>
      <Hint>In the currency of the export declaration, as the paper of the bank says.</Hint>
      <div style={grid}>
        <Field label="AMOUNT" required>
          <Input
            type="number"
            min={0}
            step="any"
            placeholder={of?.currency}
            value={f.amount}
            onChange={e => set({ amount: e.target.value })}
          />
        </Field>
        <Field label="DAY" required>
          <Input type="date" value={f.received_on} onChange={e => set({ received_on: e.target.value })} />
        </Field>
        <Field label="NUMBER OF THE PAPER OF THE BANK" required>
          <Input value={f.reference} maxLength={200} onChange={e => set({ reference: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}

function Lists({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const m = useForecast(flash)
  if (!m.home) return <Waiting why={m.why} again={m.load} />
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <ExpectedSupport list={m.home.expected} />
      <div style={{ height: 14 }} />
      <Card title="MONEY FROM ABROAD FOR EXPORTS">
        {!m.home.exports.length ? (
          <Empty>No export declarations yet.</Empty>
        ) : (
          <Table list="export-money" heads={['DECLARATION', 'RELEASED ON', 'TO', 'VALUE', 'RECEIVED', 'SHARE', '']}>
            {m.home.exports.map(e => (
              <ExportRow key={e.declaration_id} e={e} m={m} />
            ))}
          </Table>
        )}
      </Card>
      <ReceiptWindow m={m} />
    </>
  )
}

/** EXPORT MONEY & EXPECTED SUPPORT: what came in from abroad, and what the programmes of the list could bring */
export const Forecast = ({ on, flash }: { on: boolean; flash: (msg: string, ok?: boolean) => void }) =>
  on ? <Lists flash={flash} /> : <Empty>The module for export support is switched off. Switch it on in Settings.</Empty>
