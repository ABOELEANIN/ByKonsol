'use client'
import { Btn, C, Drawer, Field, Input, exo } from '@/shared/ui/kit'
import type { OrdersM } from '../useOrders'

/** Says to the other organization that its order does not belong to this one */
export function RejectLink({ m }: { m: OrdersM }) {
  const { rejecting, setRejecting, busy, confirmReject } = m
  return (
    <Drawer
      open={!!rejecting}
      onClose={() => setRejecting(null)}
      width={460}
      kicker="REJECT LINK"
      title={
        rejecting
          ? `${rejecting.k.company.toUpperCase()} · ${rejecting.k.their_kind} ${rejecting.k.their_order_no}`
          : ''
      }
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setRejecting(null)}>
            KEEP THE LINK
          </Btn>
          <Btn color={C.red} disabled={busy} onClick={confirmReject}>
            {busy ? 'SAVING…' : 'NOT THIS ORDER'}
          </Btn>
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
        {rejecting?.k.company} linked their {rejecting?.k.their_kind} {rejecting?.k.their_order_no} to this order. If
        that is wrong, say so and they can link the right one.
      </div>
      <Field label="WHY (OPTIONAL)">
        <Input
          value={rejecting?.note || ''}
          onChange={e => setRejecting(r => r && { ...r, note: e.target.value })}
          placeholder="It belongs to our PO-1022"
        />
      </Field>
    </Drawer>
  )
}
