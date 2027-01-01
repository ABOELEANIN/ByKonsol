'use client'
import { Btn, C, Field, Input, exo, mono } from '@/shared/ui/kit'
import { BILLING } from '../../lib/billing'
import type { Draft, NewParty } from '../../lib/orderRules'
import { CATEGORIES } from '../../lib/ordersShared'
import { cellIn } from '../orderStyles'
import type { OrdersM } from '../useOrders'

function CreateNew({ create }: { create: () => void }) {
  return (
    <button
      type="button"
      onClick={create}
      style={{
        marginTop: 6,
        background: 'none',
        border: 'none',
        padding: 0,
        color: C.amber,
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      NOT IN THE LIST? + CREATE A NEW EXTERNAL ORGANIZATION
    </button>
  )
}

/** Who sends the invoice of a purchase, or gets the invoice of a sale, when it is somebody else (docs/adr/0122) */
export function BillingField({ m, draft }: { m: OrdersM; draft: Draft }) {
  const { label, same, hint } = BILLING[m.kind]
  const { text, fresh } = draft.billing
  return (
    <Field label={label}>
      {fresh ? (
        <Btn small variant="ghost" color={C.sec} onClick={() => m.setBilling('')}>
          CHOOSE AN EXISTING ONE INSTEAD
        </Btn>
      ) : (
        <>
          <input
            aria-label={label}
            list="billing-list"
            value={text}
            style={cellIn}
            placeholder={same}
            onChange={e => m.setBilling(e.target.value)}
          />
          <PartyList id="billing-list" m={m} />
          {text && !draft.billing.id && !draft.billing.key && <CreateNew create={() => m.newBilling(text)} />}
        </>
      )}
      <div style={{ fontSize: 12, color: C.faint, marginTop: 4 }}>{hint}</div>
    </Field>
  )
}

const PartyList = ({ id, m: { approvedParties, partyLabel } }: { id: string; m: OrdersM }) => (
  <datalist id={id}>
    {approvedParties.map(p => (
      <option key={p.key} value={partyLabel(p)}>
        {p.approval === 'pending' ? 'Awaiting approval' : p.category}
      </option>
    ))}
  </datalist>
)

/** The external organization of an order: one of the list, or a new one */
export function PartyField({ m }: { m: OrdersM }) {
  const { kind, newParty, setNewParty, partyText, pickParty, approvedParties } = m
  return (
    <Field label="EXTERNAL ORGANIZATION" required>
      {newParty ? (
        <Btn small variant="ghost" color={C.sec} onClick={() => setNewParty(null)}>
          CHOOSE AN EXISTING ONE INSTEAD
        </Btn>
      ) : (
        <>
          <input
            aria-label="External organization"
            list="partner-list"
            value={partyText}
            style={cellIn}
            placeholder={`Search ${approvedParties.length.toLocaleString()} external organizations by name, tax ID or code…`}
            onChange={e => pickParty(e.target.value)}
          />
          <PartyList id="partner-list" m={m} />
          <CreateNew
            create={() =>
              setNewParty({
                name: partyText.split(' · ')[0] || '',
                tax_id: '',
                country: 'EG',
                category: kind === 'PO' ? 'VENDOR' : 'CUSTOMER',
              })
            }
          />
        </>
      )}
    </Field>
  )
}

/** The fields of a new external organization */
export function NewPartyForm({
  m: { isManager },
  newParty,
  change,
  title,
}: {
  m: OrdersM
  newParty: NewParty
  change: (party: NewParty) => void
  title?: string
}) {
  const set = (part: Partial<NewParty>) => change({ ...newParty, ...part })
  return (
    <div
      style={{
        border: `1px dashed ${C.amber}`,
        borderRadius: 8,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {title && <div style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>{title}</div>}
      <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
        {isManager
          ? 'New external organization. It is added to your organization when you save.'
          : 'New external organization. The Logistics Manager has to approve it; the order shows as awaiting approval until then.'}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        <Field label="NAME" required>
          <Input value={newParty.name} onChange={e => set({ name: e.target.value })} />
        </Field>
        <Field label="TAX ID" required>
          <Input value={newParty.tax_id} onChange={e => set({ tax_id: e.target.value })} />
        </Field>
        <Field label="COUNTRY">
          <Input
            value={newParty.country}
            maxLength={2}
            onChange={e => set({ country: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="CATEGORY">
          <select
            aria-label="Category"
            value={newParty.category}
            onChange={e => set({ category: e.target.value })}
            style={cellIn}
          >
            {CATEGORIES.map(c => (
              <option key={c} value={c}>
                {c.replace('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </div>
  )
}
