'use client'

import type { Dispatch, SetStateAction } from 'react'
import { C, mono, exo, Btn, Th, Td, Drawer, Field, Select, Input } from '@/shared/ui/kit'
import { incotermOptions } from '@/shared/lib/incotermOptions'
import { textCell, hsCell } from './customsCells'
import { dt, money, INV_DIRS } from '../lib/customs'
import type { Customs } from '../hooks/useCustoms'
import type { Inv, ILine } from '../lib/customs'
import { invOther, withOther, type Billing } from '../lib/invoiceBilling'
import { useInvoiceBilling } from '../hooks/useInvoiceBilling'
import { Search } from './custody/Search'

type SetInv = Dispatch<SetStateAction<Inv | null>>

const lineVal = (l: ILine) =>
  l.line_value !== '' && l.line_value != null
    ? Number(l.line_value)
    : (Number(l.unit_price) || 0) * (Number(l.quantity) || 0)

function InvoiceLines({ lines, setInv, findHs }: { lines: ILine[]; setInv: SetInv; findHs: (text: string) => void }) {
  const setIL = (i: number, k: keyof ILine, v: ILine[keyof ILine]) =>
    setInv(d => d && { ...d, lines: d.lines.map((l: ILine, j: number) => (j === i ? { ...l, [k]: v } : l)) })
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {[
              '#',
              'GOODS/SERVICE CODE',
              'DESCRIPTION',
              'HS CODE',
              'ORIGIN',
              'QTY',
              'UNIT',
              'UNIT PRICE',
              'LINE VALUE',
              'NET KG',
              'GROSS KG',
              '',
            ].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l: ILine, i: number) => (
            <tr key={l.id || 'n' + i}>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{i + 1}</Td>
              <Td>{textCell(l.item_code, v => setIL(i, 'item_code', v), 90, '', mono)}</Td>
              <Td>{textCell(l.description, v => setIL(i, 'description', v), 170)}</Td>
              <Td>{hsCell(findHs, l.hs_code, v => setIL(i, 'hs_code', v))}</Td>
              <Td>
                {textCell(l.origin_country, v => setIL(i, 'origin_country', v.toUpperCase().slice(0, 2)), 46, 'CN')}
              </Td>
              <Td>{textCell(l.quantity, v => setIL(i, 'quantity', v), 70)}</Td>
              <Td>{textCell(l.uom, v => setIL(i, 'uom', v.toUpperCase()), 56, 'PCE')}</Td>
              <Td>{textCell(l.unit_price, v => setIL(i, 'unit_price', v), 80)}</Td>
              <Td>
                {textCell(l.line_value, v => setIL(i, 'line_value', v), 90, money(lineVal({ ...l, line_value: '' })))}
              </Td>
              <Td>{textCell(l.net_kg, v => setIL(i, 'net_kg', v), 64)}</Td>
              <Td>{textCell(l.gross_kg, v => setIL(i, 'gross_kg', v), 64)}</Td>
              <Td>
                <Btn
                  small
                  variant="ghost"
                  color={C.red}
                  onClick={() => setInv(d => d && { ...d, lines: d.lines.filter((_, j) => j !== i) })}
                >
                  ✕
                </Btn>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** What the orders of the shipment say, so that an invoice of somebody else is noticed */
function FromOrders({ billing, why }: { billing?: Billing; why?: string }) {
  if (why) return <div style={{ color: C.red, fontSize: 12 }}>{why}</div>
  if (!billing?.parties.length) return null
  const names = billing.parties.map(p => [p.name, p.country, p.orders.join(', ')].filter(Boolean).join(' · '))
  return (
    <div style={{ gridColumn: '1 / -1', fontFamily: exo, fontSize: 12, color: C.faint }}>
      <span>
        {billing.direction === 'SALE'
          ? 'According to its orders, this shipment is billed to:'
          : 'According to its orders, this shipment is billed by:'}
      </span>{' '}
      <span translate="no">{names.join(' | ')}</span>
    </div>
  )
}

/** Who sold to whom, when, and for which shipment */
function InvoiceHead({ m, inv, setInv }: { m: Customs; inv: Inv; setInv: SetInv }) {
  const { supabase, shipOpts } = m
  const fromOrders = useInvoiceBilling(supabase, inv.shipment_id, setInv)
  const setI = (k: keyof Inv, v: Inv[keyof Inv]) => setInv(d => d && { ...d, [k]: v })
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
      <Field label="TYPE" required>
        <Select
          value={inv.direction || ''}
          onChange={(v: string) => setInv(d => d && withOther({ ...d, direction: v }, invOther(d), d.other_name))}
          options={INV_DIRS}
        />
      </Field>
      <Field label={inv.direction === 'SALE' ? 'BUYER' : 'SELLER'} required>
        <Search
          key={inv.id || 'new'}
          rpc="fn_cmp_partner_search"
          supabase={supabase}
          value={inv.other_name || ''}
          placeholder="Type 2 letters of the name"
          keyOf={h => h.name}
          render={h => `${h.name} · ${h.country_code || ''}`}
          onPick={h => setInv(d => d && withOther(d, h.partner_uid ?? null, h.name))}
          onType={() => setInv(d => d && withOther(d, null, d.other_name))}
        />
      </Field>
      <Field label="INVOICE NO" required>
        <Input value={inv.invoice_no || ''} onChange={e => setI('invoice_no', e.target.value)} />
      </Field>
      <Field label="INVOICE DATE">
        <Input type="date" value={dt(inv.invoice_date)} onChange={e => setI('invoice_date', e.target.value)} />
      </Field>
      <Field label="CURRENCY">
        <Input
          value={inv.currency || ''}
          maxLength={3}
          onChange={e => setI('currency', e.target.value.toUpperCase())}
        />
      </Field>
      <Field label="INCOTERM">
        <Select
          value={inv.incoterm || ''}
          onChange={(v: string) => setI('incoterm', v)}
          placeholder="None"
          options={incotermOptions()}
        />
      </Field>
      <Field label="SHIPMENT">
        <Select
          value={inv.shipment_id || ''}
          onChange={(v: string) => setI('shipment_id', v)}
          placeholder="None"
          options={shipOpts}
        />
      </Field>
      <FromOrders {...fromOrders} />
    </div>
  )
}
function InvoiceTotal({ inv, setInv }: { inv: Inv; setInv: SetInv }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', marginTop: 10 }}>
      <Btn
        small
        variant="ghost"
        color={C.blue}
        onClick={() => setInv(d => d && { ...d, lines: [...d.lines, { quantity: '' }] })}
      >
        + ADD LINE
      </Btn>
      <span style={{ flex: 1 }} />
      <span style={{ fontFamily: mono, fontSize: 12, color: C.text }}>
        TOTAL {inv.currency || ''} {money(inv.lines.reduce((s: number, l: ILine) => s + lineVal(l), 0))}
      </span>
    </div>
  )
}

/** The form of one commercial invoice */
export default function InvoiceDrawer({ m }: { m: Customs }) {
  const { record: inv, setRecord: setInv, busy, show } = m.invoice
  const close = () => show(null)

  return (
    <Drawer
      open={!!inv}
      onClose={close}
      kicker="COMMERCIAL INVOICE"
      title={inv?.invoice_no || 'NEW'}
      width={980}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={close}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={m.saveInvoice}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {inv && (
        <>
          <InvoiceHead m={m} inv={inv} setInv={setInv} />
          <Field label="REMARK">
            <Input value={inv.remark || ''} onChange={e => setInv(d => d && { ...d, remark: e.target.value })} />
          </Field>
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '16px 0 8px' }}>LINES</div>
          <InvoiceLines lines={inv.lines} setInv={setInv} findHs={m.hs.find} />
          <InvoiceTotal inv={inv} setInv={setInv} />
          <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 12, lineHeight: 1.6 }}>
            Purchase invoice lines link to import declarations (ICD); sales invoice lines link to export declarations
            (ECD). A line that a declaration links to cannot be removed.
          </div>
        </>
      )}
    </Drawer>
  )
}
