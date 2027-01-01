'use client'
import Link from '@/shared/lib/nav'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { C, exo } from '@/shared/ui/kit'
import { orderChoices } from '../data/shipmentOrders'
import { choiceLabel, KIND_PAGE, type OrderChoice, type OrderChoices } from '../lib/shipmentOrders'

const box = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  padding: '10px 14px',
  color: 'var(--byk-text)',
  fontFamily: exo,
  fontSize: 14,
  width: '100%',
} as const

const WORDS = {
  PO: {
    label: 'APPROVED PURCHASE ORDER *',
    none: 'There is no open, approved purchase order.',
    open: 'PURCHASE ORDERS',
  },
  SO: { label: 'APPROVED SALES ORDER *', none: 'There is no open, approved sales order.', open: 'SALES ORDERS' },
}

function None({ kind }: { kind: 'PO' | 'SO' }) {
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
      <span>{WORDS[kind].none}</span> <span>Enter who approved the order on its page first.</span>{' '}
      <Link href={KIND_PAGE[kind]} style={{ color: C.blue, textDecoration: 'underline' }}>
        {WORDS[kind].open}
      </Link>
    </div>
  )
}

function Chosen({ label, remove }: { label: string; remove: () => void }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontFamily: exo, fontSize: 13, color: C.text }}>
      <span translate="no">{label}</span>
      <button
        type="button"
        onClick={remove}
        style={{ background: 'none', border: 'none', color: C.red, cursor: 'pointer', fontFamily: exo, fontSize: 12 }}
      >
        REMOVE
      </button>
    </div>
  )
}

interface Props {
  module: string
  /** Names of orders that are on the shipment already and may not be offered any more */
  known?: { id: string; order_no: string }[]
  chosen: string[]
  set: (ids: string[], added?: OrderChoice) => void
}

/** The approved orders of a shipment: one is chosen from the list, more can be added. */
export default function OrderPicker({ module, known = [], chosen, set }: Props) {
  const [home, setHome] = useState<OrderChoices | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const answer = await orderChoices(createClient(), module)
    setWhy(unread(answer))
    setHome(recordOf<OrderChoices>(answer.data))
  }, [module])
  useEffect(() => {
    void load()
  }, [load])
  if (why) return <NoAnswer why={why} again={() => void load()} />
  if (!home?.kind) return null
  const { kind, orders } = home
  const left = orders.filter(o => !chosen.includes(o.id))
  const labelOf = (id: string) => {
    const offered = orders.find(o => o.id === id)
    return offered ? choiceLabel(offered) : (known.find(o => o.id === id)?.order_no ?? '')
  }
  const add = (id: string) => {
    const added = orders.find(o => o.id === id)
    if (added) set([...chosen, id], added)
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={{ fontFamily: exo, fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}>
        {WORDS[kind].label}
      </span>
      {chosen.map(id => (
        <Chosen key={id} label={labelOf(id)} remove={() => set(chosen.filter(x => x !== id))} />
      ))}
      {!orders.length && !chosen.length && <None kind={kind} />}
      {left.length > 0 && (
        <select aria-label={WORDS[kind].label} style={box} value="" onChange={e => add(e.target.value)}>
          <option value="">{chosen.length ? 'Add another order' : 'Choose the order'}</option>
          {left.map(o => (
            <option key={o.id} value={o.id}>
              {choiceLabel(o)}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
