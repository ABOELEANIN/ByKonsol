'use client'
import type { OrdersM } from './useOrders'
import { Btn, C, Drawer, Field, Input, exo, mono } from '@/shared/ui/kit'
import { money } from '../lib/ordersShared'
import { OrderHead } from './editor/OrderHead'
import { OrderLines } from './editor/OrderLines'
import { RejectLink } from './editor/RejectLink'
import { LinkPicker } from './OrderLinks'

const TakenOver = () => (
  <div
    role="alert"
    style={{
      fontFamily: exo,
      fontSize: 13,
      color: C.amber,
      border: `1px solid ${C.amber}`,
      borderRadius: 6,
      padding: '10px 14px',
    }}
  >
    Another person opened or changed this order while you were away. Close it and open it again to see the latest.
  </div>
)

const totalText = (total: number, currency = '') => `TOTAL ${money(total)}${currency && ` ${currency}`}`

/** The windows of an order list: linking an order, rejecting a link, and the editor of one order */
export default function OrderEditor({ m }: { m: OrdersM }) {
  const { kind, L, supabase, flash, orders, busy, linking, setLinking, loadLinks, lock } = m
  const { draft, setDraft, closeDraft, saveDraft, draftTotal } = m
  return (
    <>
      <LinkPicker
        supabase={supabase}
        order={linking}
        myKind={kind}
        flash={flash}
        onClose={() => setLinking(null)}
        onLinked={loadLinks}
        myOrders={orders.map(o => ({
          id: o.id,
          order_no: o.order_no,
          order_date: o.order_date,
          partner: o.stakeholders?.name || '',
          status: o.status,
        }))}
      />
      <RejectLink m={m} />
      <Drawer
        open={!!draft}
        onClose={closeDraft}
        kicker={draft?.id ? `EDIT ${kind}` : `NEW ${kind}`}
        title={(draft?.order_no || L.one).toUpperCase()}
        footer={
          <>
            <span
              style={{ marginInlineEnd: 'auto', fontFamily: mono, fontSize: 13, color: C.text, alignSelf: 'center' }}
            >
              {totalText(draftTotal, draft?.currency)}
            </span>
            <Btn variant="ghost" color={C.muted} onClick={closeDraft}>
              CANCEL
            </Btn>
            <Btn disabled={busy || lock.lost} onClick={saveDraft}>
              {busy ? 'SAVING…' : `SAVE ${kind}`}
            </Btn>
          </>
        }
      >
        {draft && (
          <>
            {lock.lost && <TakenOver />}
            <OrderHead m={m} draft={draft} />
            <OrderLines m={m} draft={draft} />
            <Field label="NOTES">
              <Input value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} />
            </Field>
          </>
        )}
      </Drawer>
    </>
  )
}
