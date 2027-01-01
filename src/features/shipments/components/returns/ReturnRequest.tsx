'use client'
// A return (docs/adr/0086, docs/adr/0103): first the shipment the goods came with, then its goods and why they come back.
import { useRouter } from '@/shared/lib/nav'
import { useCallback, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, Empty, Panel } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { returnChoices, startReturn } from '../../data/returns'
import { useRead } from '../../hooks/useRead'
import { allOf, isFromCustomer, isOverBorder, returnReady, returnSave, tooMuch, WAY_BACK } from '../../lib/returns'
import type { FirstShipment, ReturnChoices, ReturnForm, ReturnLine } from '../../lib/returns'
import { useChange } from '../detail/bookingPapers'
import { box, Day, Field, grid, Shown } from '../detail/fields'
import { Words, Wrong } from '../detail/journeyParts'
import { Hinted, lotRow } from '../detail/Lots'
import { font } from '../detail/look'

const row: React.CSSProperties = {
  ...{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', alignItems: 'center', padding: '12px 20px' },
  ...{ borderTop: '1px solid var(--byk-border)', fontFamily: font, fontSize: 14, color: 'var(--byk-text)' },
}
const off = (s: FirstShipment) =>
  `${s.off.join(', ')} is switched off for this organization. The Logistics Manager can switch it on in Settings.`

function First({ s, choose }: { s: FirstShipment; choose: () => void }) {
  return (
    <div style={row}>
      <strong translate="no">{s.ref}</strong>
      <Shown value={s.party ?? 'Several customers'} words={!s.party} />
      <Day at={s.at} />
      <span style={{ marginInlineStart: 'auto', color: 'var(--byk-sub)', fontSize: 13 }}>
        <strong translate="no">{s.back}</strong> <span>{WAY_BACK[s.back]}</span>
      </span>
      <Btn small disabled={s.off.length > 0} onClick={choose}>
        CHOOSE
      </Btn>
      {s.off.length > 0 && <Hinted alarm text={off(s)} />}
    </div>
  )
}

function FirstShipments({ choose }: { choose: (id: string) => void }) {
  const [typed, setTyped] = useState('')
  const [words, setWords] = useState('')
  const ask = useCallback(() => returnChoices(createClient(), words), [words])
  const { data, why, load } = useRead<ReturnChoices>(ask)
  if (!data) return <Waiting why={why} again={load} />
  if (!data.may)
    return (
      <Empty>Sales takes goods of a customer back, Purchasing sends goods back to a vendor. Ask one of them.</Empty>
    )
  const label = 'Shipment, organization, order or goods'
  return (
    <>
      <form
        style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: 20 }}
        onSubmit={e => {
          e.preventDefault()
          setWords(typed.trim())
        }}
      >
        <input
          aria-label={label}
          placeholder={label}
          style={{ ...box, width: 'auto', flex: '1 1 220px' }}
          value={typed}
          onChange={e => setTyped(e.target.value)}
        />
        <Btn type="submit">SEARCH</Btn>
      </form>
      {data.shipments.map(s => (
        <First key={s.id} s={s} choose={() => choose(s.id)} />
      ))}
      {!data.shipments.length && <Empty>NO SHIPMENT WITH GOODS THAT CAN COME BACK</Empty>}
    </>
  )
}

function Line({ l, qty, set }: { l: ReturnLine; qty: string; set: (qty: string) => void }) {
  const uom = l.uom ?? ''
  return (
    <div style={{ ...lotRow, borderInlineStart: 'none', paddingInlineStart: 0 }}>
      <Field shown label="GOODS">
        <Shown value={l.name ?? l.code ?? ''} />
      </Field>
      <Field shown label="ORDER LINE">
        <Shown value={`${l.order} / ${l.line}`} />
      </Field>
      <Field shown label="ON THE FIRST SHIPMENT">
        <Shown value={`${l.had} ${uom}`} />
      </Field>
      <Field shown label="CAN STILL COME BACK">
        <Shown value={`${l.left} ${uom}`} />
      </Field>
      <Field label="COMES BACK">
        <input
          type="number"
          min={0}
          step="any"
          inputMode="decimal"
          style={box}
          disabled={!l.left}
          value={qty}
          onChange={e => set(e.target.value)}
        />
      </Field>
      {tooMuch(l, qty) && <Hinted alarm text={`Only ${l.left} ${uom} can still come back`} />}
    </div>
  )
}

function Goods({ s, lines, other }: { s: FirstShipment; lines: ReturnLine[]; other: () => void }) {
  const router = useRouter()
  const [form, set] = useState<ReturnForm>({ why: '', lines: {} })
  // made once for this form: the same return sent twice counts once
  const key = useMemo(() => crypto.randomUUID(), [])
  const c = useChange<string>(id => router.push(`/shipments/${id}`))
  return (
    <section aria-label="GOODS THAT COME BACK" style={{ padding: 20 }}>
      <div style={{ ...grid, marginBottom: 12 }}>
        <Field shown label="FIRST SHIPMENT">
          <Shown value={s.ref} />
        </Field>
        <Field shown label={isFromCustomer(s) ? 'CUSTOMER' : 'VENDOR'}>
          <Shown value={s.party ?? 'Several customers'} words={!s.party} />
        </Field>
        <Field shown label="THE RETURN IS">
          <Shown value={s.back} />
        </Field>
      </div>
      {lines.map(l => (
        <Line
          key={l.id}
          l={l}
          qty={form.lines[l.id] ?? ''}
          set={qty => set({ ...form, lines: { ...form.lines, [l.id]: qty } })}
        />
      ))}
      <Btn small variant="ghost" onClick={() => set({ ...form, lines: allOf(lines) })}>
        ALL OF IT COMES BACK
      </Btn>
      <Words label="WHY *" value={form.why} set={why => set({ ...form, why })} />
      <Hinted text="Next comes THE PLAN: the Logistics team chooses the mode of transport and the route." />
      {isOverBorder(s) && (
        <Hinted text="These goods cross the customs border. Their customs file opens with the shipment and names the first declaration." />
      )}
      {s.off.length > 0 && <Hinted alarm text={off(s)} />}
      <Wrong text={c.why} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Btn
          disabled={c.busy || s.off.length > 0 || !returnReady(lines, form)}
          onClick={() => c.run(startReturn(createClient(), returnSave(s.id, key, form)))}
        >
          CREATE THE RETURN
        </Btn>
        <Btn variant="ghost" disabled={c.busy} onClick={other}>
          ANOTHER SHIPMENT
        </Btn>
      </div>
    </section>
  )
}

function Chosen({ id, other }: { id: string; other: () => void }) {
  const ask = useCallback(() => returnChoices(createClient(), '', id), [id])
  const { data, why, load } = useRead<ReturnChoices>(ask)
  if (!data) return <Waiting why={why} again={load} />
  const s = data.shipments[0]
  if (s?.lines) return <Goods s={s} lines={s.lines} other={other} />
  return (
    <div style={{ padding: 20 }}>
      <Hinted alarm text="The goods of this shipment cannot come back this way. Choose another one." />
      <Btn variant="ghost" onClick={other}>
        ANOTHER SHIPMENT
      </Btn>
    </div>
  )
}

export function ReturnRequest({ first }: { first?: string }) {
  const [chosen, choose] = useState(first ?? '')
  return (
    <Panel>
      {chosen ? <Chosen key={chosen} id={chosen} other={() => choose('')} /> : <FirstShipments choose={choose} />}
    </Panel>
  )
}
