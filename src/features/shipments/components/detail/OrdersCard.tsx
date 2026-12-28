'use client'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Badge, Btn, C } from '@/shared/ui/kit'
import { Hint, Value, Word } from '@/shared/ui/register'
import { saveShipmentOrders } from '../../data/shipmentOrders'
import { approvalLine, KIND_PAGE, type ShipmentOrder, type ShipmentOrders } from '../../lib/shipmentOrders'
import { font } from './look'

// loaded when somebody changes the orders
const OrderPicker = dynamic(() => import('../OrderPicker'), { ssr: false })

function OneOrder({ o, page }: { o: ShipmentOrder; page: string }) {
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <Link href={page} style={{ color: C.blue, fontWeight: 600 }} translate="no">
        {o.order_no}
      </Link>
      {o.approved_on ? (
        <span>
          <Word>Approved in the ERP</Word>
          <Value>{`: ${approvalLine(o)}`}</Value>
        </span>
      ) : (
        <Badge color={C.amber}>No approval</Badge>
      )}
      {o.cancelled && <Badge color={C.red}>Cancelled</Badge>}
    </div>
  )
}

/** The approved orders a shipment started from, and changing them */
export default function OrdersCard({
  shipmentId,
  module,
  home,
}: {
  shipmentId: string
  module: string
  home: ShipmentOrders | null
}) {
  const router = useRouter()
  const [chosen, setChosen] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  if (!home?.kind) return null
  const { kind, orders } = home

  async function save() {
    if (!chosen) return
    setBusy(true)
    const { error } = await saveShipmentOrders(createClient(), shipmentId, chosen)
    setBusy(false)
    setWhy(error ? errorText(error) : '')
    if (error) return
    setChosen(null)
    router.refresh()
  }
  return (
    <CollapseCard
      id="shipment-orders"
      style={{ padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 14 }}
      header={
        <div style={{ fontFamily: font, fontWeight: 700, fontSize: 13 }}>
          <Word>ORDERS OF THE SHIPMENT</Word> <Value>{`· ${orders.length}`}</Value>
        </div>
      }
    >
      <div style={{ fontFamily: font, fontSize: 13, color: C.sec, display: 'grid', gap: 10 }}>
        {!orders.length && <Hint>This shipment began before orders were asked for. Its order can be added.</Hint>}
        {!chosen && orders.map(o => <OneOrder key={o.id} o={o} page={KIND_PAGE[kind]} />)}
        {chosen && <OrderPicker {...{ module, chosen }} known={orders} set={setChosen} />}
        {why && (
          <div role="alert" style={{ color: C.red }}>
            {why}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          {chosen ? (
            <>
              <Btn small disabled={busy} onClick={save}>
                SAVE
              </Btn>
              <Btn small variant="ghost" onClick={() => setChosen(null)}>
                CANCEL
              </Btn>
            </>
          ) : (
            <Btn small variant="ghost" onClick={() => setChosen(orders.map(o => o.id))}>
              CHANGE ORDERS
            </Btn>
          )}
        </div>
      </div>
    </CollapseCard>
  )
}
