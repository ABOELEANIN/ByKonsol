'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Field, Td, useToast } from '@/shared/ui/kit'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, RecordWindow, Table, Typed, Value, Word } from '@/shared/ui/register'
import { cancelInvoice, decideBill, dropInvoice, savePayment, sendInvoice, undoPayment } from '../data/provider'
import { useChange, type Change } from '../hooks/useChange'
import type { Invoice, Line } from '../lib/invoice'
import { money, PAPERS, stateOf } from '../lib/provider'
import { InvoiceForm } from './InvoiceForm'
import { link } from './JobsTab'
import { Box, Data, Fact, Moment, Money, pad, Said } from './parts'

type Props = { i: Invoice; busy: boolean; change: Change }

/** What the service provider can do with its invoice or claim request */
export function ProviderActions({ i, busy, change, edit }: Props & { edit: () => void }) {
  const router = useRouter()
  const claim = i.kind === 'CLAIM'
  if (i.status === 'DRAFT')
    return (
      <>
        <Btn variant="ghost" disabled={busy} onClick={edit}>
          EDIT
        </Btn>
        <Btn
          variant="ghost"
          color={C.red}
          disabled={busy}
          onClick={async () => {
            if ((await change(db => dropInvoice(db, { p_invoice: i.id }), 'Draft deleted', false)).ok)
              router.push('/provider')
          }}
        >
          DELETE THE DRAFT
        </Btn>
        <Btn
          disabled={busy}
          onClick={() =>
            void change(db => sendInvoice(db, { p_invoice: i.id }), claim ? 'Claim request sent' : 'Invoice sent')
          }
        >
          SEND TO THE CUSTOMER
        </Btn>
      </>
    )
  if (!['SENT', 'DISPUTED'].includes(i.status)) return null
  const cancel = async (why: string) => {
    const { ok, data } = await change(
      db => cancelInvoice(db, { p_invoice: i.id, p_why: why }),
      claim ? 'Claim request cancelled' : 'Invoice cancelled',
      false,
    )
    if (ok) router.push(`${PAPERS[i.kind].path}/${String(data)}`)
    return ok
  }
  return <ReasonButton busy={busy} run={cancel} label="CANCEL AND CORRECT" />
}

/** What its customer can do with it */
function CustomerActions({ i, busy, change }: Props) {
  const decide = async (yes: boolean, why?: string) =>
    (
      await change(
        db => decideBill(db, { p_invoice: i.id, p_yes: yes, p_why: why }),
        yes ? 'Invoice accepted' : 'Invoice disputed',
      )
    ).ok
  if (!['SENT', 'DISPUTED'].includes(i.status)) return null
  return (
    <>
      <Btn color={C.green} disabled={busy} onClick={() => void decide(true)}>
        ACCEPT
      </Btn>
      {i.status === 'SENT' && <ReasonButton busy={busy} run={why => decide(false, why)} label="DISPUTE" />}
    </>
  )
}

/** The one shipment of the paper; the service provider has no page of it */
export const ShipmentOf = ({ i }: { i: Invoice }) => (
  <Fact name="Shipment">
    {i.side === 'PROVIDER' ? (
      <Value>{i.ref}</Value>
    ) : (
      <Link href={`/shipments/${i.shipment}`} style={link}>
        <Value>{i.ref}</Value>
      </Link>
    )}
  </Fact>
)
/** The job to which a line belongs, for the service provider */
export const JobOf = ({ l }: { l: Line }) => (
  <Td>
    <Link href={`/provider/jobs/${l.job}`} style={link}>
      <Value>{l.job_no}</Value>
    </Link>
  </Td>
)

function LineRow({ l, currency, side }: { l: Line; currency: string; side: Invoice['side'] }) {
  const over = l.agreed !== null && Number(l.price) > Number(l.agreed)
  return (
    <tr>
      {side === 'PROVIDER' && <JobOf l={l} />}
      <Td>
        <Value>{l.description}</Value>
        {l.paid_out && <Hint>Money paid out for the customer</Hint>}
      </Td>
      <Data>{Number(l.qty)}</Data>
      <Money of={l.price} currency={currency} color={over ? C.red : undefined} />
      <Td>{l.agreed === null ? '—' : <Value>{money(l.agreed, currency)}</Value>}</Td>
      <Money of={l.net} currency={currency} />
      <Td>{l.tax === null ? <Word>Not entered</Word> : <Value>{`${Number(l.tax)} %`}</Value>}</Td>
    </tr>
  )
}

const HEADS = ['SERVICE', 'QUANTITY', 'PRICE', 'AGREED PRICE', 'NET', 'TAX']
/** The paper itself; it is what PRINT puts on the page */
function Sheet({ i }: { i: Invoice }) {
  return (
    <div className="byk-invoice">
      <Card title="INVOICE">
        <div style={{ ...grid, ...pad }}>
          <Fact name="From">
            <Value>{i.provider}</Value>
          </Fact>
          <Fact name="To">
            <Value>{i.customer}</Value>
          </Fact>
          <ShipmentOf i={i} />
          <Fact name="Invoice number">
            <Value>{i.no ?? '—'}</Value>
          </Fact>
          <Fact name="Day of the invoice">
            <Value>{i.issued ?? '—'}</Value>
          </Fact>
          <Fact name="To pay until">
            <span style={{ color: i.late ? C.red : undefined }}>
              <Value>{i.due ?? '—'}</Value>
            </span>
          </Fact>
          {i.tax_paper && (
            <Fact name="Number at the tax authority">
              <Value>{i.tax_paper}</Value>
            </Fact>
          )}
          {i.note && (
            <Fact name="Note">
              <Typed>{i.note}</Typed>
            </Fact>
          )}
        </div>
        <Table heads={[...(i.side === 'PROVIDER' ? ['JOB'] : []), ...HEADS]}>
          {i.lines.map(l => (
            <LineRow key={l.id} l={l} currency={i.currency} side={i.side} />
          ))}
        </Table>
        <div style={{ ...grid, ...pad, borderTop: `1px solid ${C.border}` }}>
          <Fact name="Net">
            <Value>{money(i.net, i.currency)}</Value>
          </Fact>
          <Fact name="Tax">
            <Value>{money(i.tax, i.currency)}</Value>
          </Fact>
          <Fact name="Total">
            <strong style={{ fontSize: 17 }}>
              <Value>{money(i.total, i.currency)}</Value>
            </strong>
          </Fact>
          <Fact name="Paid">
            <Value>{money(i.paid, i.currency)}</Value>
          </Fact>
        </div>
      </Card>
    </div>
  )
}

/** The money that came in; the service provider writes it down */
export function Payments({ i, busy, change }: Props) {
  const empty = { on: todayIso(), amount: '', reference: '' }
  const [f, setF] = useState<typeof empty | null>(null)
  const set = (k: keyof typeof empty) => (v: string) => setF(x => x && { ...x, [k]: v })
  const mine = i.side === 'PROVIDER'
  if (!i.payments.length && !(mine && i.status === 'ACCEPTED')) return null
  const left = Math.round((i.total - i.paid) * 100) / 100
  return (
    <Card
      title="PAYMENTS"
      right={
        mine &&
        i.status === 'ACCEPTED' && <Btn onClick={() => setF({ ...empty, amount: String(left) })}>+ MONEY RECEIVED</Btn>
      }
    >
      {i.payments.length > 0 && (
        <Table heads={['DAY', 'AMOUNT', 'REFERENCE', '']}>
          {i.payments.map(p => (
            <tr key={p.id}>
              <Data>{p.on}</Data>
              <Money of={p.amount} currency={i.currency} />
              <Data>{p.reference}</Data>
              <Td>
                {mine && (
                  <ReasonButton
                    busy={busy}
                    label="TAKE BACK"
                    run={async why =>
                      (await change(db => undoPayment(db, { p_payment: p.id, p_why: why }), 'Payment taken back')).ok
                    }
                  />
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {f && (
        <RecordWindow
          kicker={i.no ?? ''}
          title="MONEY RECEIVED"
          busy={busy}
          close={() => setF(null)}
          save={async () => {
            if ((await change(db => savePayment(db, { p_invoice: i.id, p: f }), 'Payment saved')).ok) setF(null)
          }}
        >
          <div style={grid}>
            <Field label="DAY" required>
              <Box value={f.on} set={set('on')} type="date" />
            </Field>
            <Field label="AMOUNT" required>
              <Box value={f.amount} set={set('amount')} type="number" />
            </Field>
            <Field label="REFERENCE">
              <Box value={f.reference} set={set('reference')} max={100} />
            </Field>
          </div>
        </RecordWindow>
      )}
    </Card>
  )
}

export const PRINT = `@media print{body *{visibility:hidden}.byk-invoice,.byk-invoice *{visibility:visible;color:#000!important;background:#fff!important}.byk-invoice{position:absolute;inset:0 0 auto 0}}`

/** One invoice, for the service provider that wrote it and for its customer */
export function InvoicePage({ first, above }: { first: Invoice; above: [href: string, name: string] }) {
  const { flash, node } = useToast()
  const { now: i, setNow, busy, change } = useChange(first, flash)
  const [editing, setEditing] = useState(false)
  const m = { i, busy, change }
  const name = i.no ?? 'DRAFT'
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1200 }}>
      <style>{PRINT}</style>
      <Crumbs above={[above]} here={name} color={C.blue} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginBottom: 18 }}>
        <PageName sub={<Value>{i.side === 'PROVIDER' ? i.customer : i.provider}</Value>}>{name}</PageName>
        <Said of={stateOf(i)} />
        <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {i.side === 'CUSTOMER' && <CustomerActions {...m} />}
          {i.side === 'PROVIDER' && !editing && <ProviderActions {...m} edit={() => setEditing(true)} />}
          {!editing && (
            <Btn variant="ghost" onClick={() => window.print()}>
              PRINT
            </Btn>
          )}
        </span>
      </div>
      {i.reason && (
        <div role="note" style={{ color: C.sec, fontSize: 13, marginBottom: 14 }}>
          <Word>Reason</Word>: <Typed>{i.reason}</Typed>
        </div>
      )}
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr)' }}>
        {editing ? (
          <InvoiceForm
            invoice={i}
            customer={i.customer_id}
            close={() => setEditing(false)}
            saved={now => {
              setNow(now)
              setEditing(false)
            }}
          />
        ) : (
          <Sheet i={i} />
        )}
        <Payments {...m} />
        {i.decided && (
          <div style={{ ...grid }}>
            <Fact name="Answered by the customer">
              <Moment at={i.decided} /> · <Value>{i.decided_by}</Value>
            </Fact>
          </div>
        )}
        <Hint>
          This app does not send invoices to the tax authority. Where an electronic invoice is required, enter its
          number here.
        </Hint>
      </div>
      {node}
    </div>
  )
}
