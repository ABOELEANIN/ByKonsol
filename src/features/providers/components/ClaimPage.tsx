'use client'
import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { Btn, C, Td, useToast } from '@/shared/ui/kit'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { Card, grid, Hint, Table, Tick, Typed, Value, Word } from '@/shared/ui/register'
import { decideClaim } from '../data/provider'
import { useChange, type Change } from '../hooks/useChange'
import type { Invoice, Line } from '../lib/invoice'
import { isOver, money, nodeName, stateOf } from '../lib/provider'
import { ClaimForm } from './ClaimForm'
import { Payments, PRINT, ProviderActions } from './InvoicePage'
import { link } from './JobsTab'
import { Box, Data, Fact, Moment, Money, pad, Said } from './parts'
import { ReceiptFile } from './Receipt'

/** The lines that the customer refuses, by their id, each with its reason */
type Refused = Record<string, string>
type Deciding = { refused: Refused; set: (to: (now: Refused) => Refused) => void }

/** The choice of the customer for one line: pay it, or not and why */
function Choice({ l, refused, set }: Deciding & { l: Line }) {
  const why = refused[l.id]
  const turn = (on: boolean) => set(({ [l.id]: _, ...others }) => (on ? { ...others, [l.id]: '' } : others))
  return (
    <div style={{ minWidth: 170 }}>
      <Tick on={why !== undefined} set={turn}>
        Do not pay
      </Tick>
      {why !== undefined && (
        <Box name="Reason" hint="Reason" value={why} set={v => set(now => ({ ...now, [l.id]: v }))} max={2000} />
      )}
    </div>
  )
}

/** Whether an accepted line is in the landed cost of the customer */
function Landed({ l }: { l: Line }) {
  if (l.landed) return <Hint>In the landed cost</Hint>
  if (l.landed_why)
    return (
      <div style={{ color: C.orange, fontSize: 12 }}>
        <Word>Not in the landed cost</Word>: <Typed>{l.landed_why}</Typed>
      </div>
    )
  return l.charge ? <Hint>Goes into the landed cost when the goods are there</Hint> : null
}

/** What became of a line */
function Outcome({ l, i }: { l: Line; i: Invoice }) {
  if (l.refused)
    return (
      <>
        <Said of={['REFUSED', C.red]} /> <Typed>{l.refused}</Typed>
      </>
    )
  if (!['ACCEPTED', 'PAID'].includes(i.status)) return <>—</>
  return (
    <>
      <Said of={['ACCEPTED', C.green]} />
      {i.side === 'CUSTOMER' && <Landed l={l} />}
    </>
  )
}

function LineRow({ l, i, deciding }: { l: Line; i: Invoice; deciding?: Deciding }) {
  const over = isOver(l.net, l.expected)
  return (
    <tr>
      <Td>
        <Link href={i.side === 'PROVIDER' ? `/provider/jobs/${l.job}` : `/shipments/${l.shipment}`} style={link}>
          <Value>{l.ref}</Value>
        </Link>
      </Td>
      <Data>{l.description}</Data>
      <Td>
        <Word>{nodeName(l.node)}</Word>
      </Td>
      <Data>{l.party}</Data>
      <Td>
        <Value>{[l.receipt, l.on].filter(Boolean).join(' · ') || '—'}</Value>
        <div>
          <ReceiptFile path={l.path} file={l.file} />
        </div>
      </Td>
      <Money of={l.net} currency={i.currency} color={over ? C.red : undefined} />
      <Td>
        {l.expected ? <Value>{money(l.expected, i.currency)}</Value> : <Word>No tariff to compare</Word>}
        {over && (
          <div style={{ color: C.red, fontSize: 12 }}>
            <Word>Above the tariff</Word>
          </div>
        )}
      </Td>
      <Td>{deciding ? <Choice l={l} {...deciding} /> : <Outcome l={l} i={i} />}</Td>
    </tr>
  )
}

const HEADS = ['SHIPMENT', 'CHARGE', 'PAID AT', 'PAID TO', 'PAYMENT RECEIPT', 'AMOUNT', 'BY THE TARIFF', 'DECISION']
/** The paper itself; it is what PRINT puts on the page */
function Sheet({ i, deciding }: { i: Invoice; deciding?: Deciding }) {
  const facts: [name: string, value: string | null, color?: string][] = [
    ['From', i.provider],
    ['To', i.customer],
    ['Claim request number', i.no],
    ['Day of the claim request', i.issued],
    ['To pay until', i.due, i.late ? C.red : undefined],
  ]
  const claimed = i.lines.reduce((n, l) => n + Math.round(l.net * 100), 0) / 100
  return (
    <div className="byk-invoice">
      <Card title="CLAIM REQUEST">
        <div style={{ ...grid, ...pad }}>
          {facts.map(([name, value, color]) => (
            <Fact key={name} name={name}>
              <span style={{ color }}>
                <Value>{value ?? '—'}</Value>
              </span>
            </Fact>
          ))}
          {i.note && (
            <Fact name="Note">
              <Typed>{i.note}</Typed>
            </Fact>
          )}
        </div>
        <Table heads={HEADS}>
          {i.lines.map(l => (
            <LineRow key={l.id} {...{ l, i, deciding }} />
          ))}
        </Table>
        <div style={{ ...grid, ...pad, borderTop: `1px solid ${C.border}` }}>
          <Fact name="Claimed amount">
            <Value>{money(claimed, i.currency)}</Value>
          </Fact>
          <Fact name="To pay">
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

const press = (refused: number, all: number) =>
  refused === 0 ? 'ACCEPT ALL' : refused === all ? 'REFUSE ALL' : 'ACCEPT THE OTHER LINES'
type M = { i: Invoice; busy: boolean; change: Change }
function Decide({ i, busy, change, refused }: M & { refused: Refused }) {
  const reasons = Object.values(refused)
  return (
    <Btn
      color={reasons.length === i.lines.length ? C.red : C.green}
      disabled={busy || reasons.some(r => !r.trim())}
      onClick={() => void change(db => decideClaim(db, { p_claim: i.id, p_refused: refused }), 'Decision saved')}
    >
      {press(reasons.length, i.lines.length)}
    </Btn>
  )
}

const Answered = ({ i }: { i: Invoice }) =>
  i.decided && (
    <div style={grid}>
      <Fact name="Answered by the customer">
        <Moment at={i.decided} /> · <Value>{i.decided_by}</Value>
      </Fact>
    </div>
  )

/** Why it was refused or cancelled as a whole */
const Why = ({ of }: { of: string | null }) =>
  of && (
    <div role="note" style={{ color: C.sec, fontSize: 13, marginBottom: 14 }}>
      <Word>Reason</Word>: <Typed>{of}</Typed>
    </div>
  )

/** One CLAIM REQUEST: money that a service provider paid for its customer and claims back (docs/adr/0108) */
export function ClaimPage({ first, above }: { first: Invoice; above: [href: string, name: string] }) {
  const { flash, node } = useToast()
  const { now: i, setNow, busy, change } = useChange(first, flash)
  const [editing, setEditing] = useState(false)
  const [refused, set] = useState<Refused>({})
  const m = { i, busy, change }
  const name = i.no ?? 'DRAFT'
  const deciding = i.side === 'CUSTOMER' && i.status === 'SENT'
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1300 }}>
      <style>{PRINT}</style>
      <Crumbs above={[above]} here={name} color={C.blue} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginBottom: 18 }}>
        <PageName sub={<Value>{i.side === 'PROVIDER' ? i.customer : i.provider}</Value>}>{name}</PageName>
        <Said of={stateOf(i)} />
        <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {deciding && <Decide {...m} refused={refused} />}
          {i.side === 'PROVIDER' && !editing && <ProviderActions {...m} edit={() => setEditing(true)} />}
          {!editing && (
            <Btn variant="ghost" onClick={() => window.print()}>
              PRINT
            </Btn>
          )}
        </span>
      </div>
      <Why of={i.reason} />
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr)' }}>
        {editing ? (
          <ClaimForm
            claim={i}
            customer={i.customer_id}
            close={() => setEditing(false)}
            saved={now => {
              setNow(now)
              setEditing(false)
            }}
          />
        ) : (
          <Sheet i={i} deciding={deciding ? { refused, set } : undefined} />
        )}
        <Payments {...m} />
        <Answered i={i} />
        <Hint>A claim request is no invoice: it asks for money back that was paid for the customer, without tax.</Hint>
      </div>
      {node}
    </div>
  )
}
