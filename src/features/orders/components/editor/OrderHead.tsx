'use client'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { C, Field, Input } from '@/shared/ui/kit'
import CompanyColumnsButton, { CompanyFields } from '@/features/master-data/companyColumns'
import type { Draft } from '../../lib/orderRules'
import { today } from '../../lib/ordersShared'
import { cellIn } from '../orderStyles'
import type { OrdersM } from '../useOrders'
import { NewPartyForm, PartyField } from './PartyField'
import { PartTitle } from './PartTitle'

/** The upper part of the order editor, with the organization's own columns */
export function OrderHead({ m, draft }: { m: OrdersM; draft: Draft }) {
  const { kind, L, incoterms, headCols, reloadHead, setDraft, newParty } = m
  return (
    <>
      <PartTitle title="HEADER">
        <CompanyColumnsButton code={kind} small onChanged={reloadHead} />
      </PartTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <PartyField m={m} />
        <Field label={L.no.toUpperCase()} required>
          <Input value={draft.order_no} onChange={e => setDraft({ ...draft, order_no: e.target.value })} />
        </Field>
        <Field label={L.date.toUpperCase()} required>
          <Input
            type="date"
            value={draft.order_date}
            onChange={e => setDraft({ ...draft, order_date: e.target.value })}
          />
        </Field>
        <Field label="INCOTERM">
          <select
            aria-label="Incoterm"
            value={draft.incoterm}
            onChange={e => setDraft({ ...draft, incoterm: e.target.value })}
            style={cellIn}
          >
            <option value="">Select…</option>
            {incoterms.map(i => (
              <option key={i.code} value={i.code}>
                {i.code} · {i.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="CURRENCY">
          <CurrencySelect value={draft.currency} onChange={v => setDraft({ ...draft, currency: v })} style={cellIn} />
        </Field>
      </div>
      <PartTitle title="APPROVAL IN THE ERP" />
      <div style={{ fontSize: 12, color: C.faint }}>
        Another manager compares it with the ERP on the page APPROVALS. Goods may go after that. A change of the terms
        needs the new approval.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <Field label="APPROVED ON">
          <Input
            type="date"
            max={today()}
            value={draft.approved_on}
            onChange={e => setDraft({ ...draft, approved_on: e.target.value })}
          />
        </Field>
        <Field label="APPROVED BY">
          <Input
            value={draft.approved_by}
            maxLength={200}
            onChange={e => setDraft({ ...draft, approved_by: e.target.value })}
          />
        </Field>
        <Field label="APPROVAL NUMBER">
          <Input
            value={draft.approval_ref}
            maxLength={200}
            onChange={e => setDraft({ ...draft, approval_ref: e.target.value })}
          />
        </Field>
      </div>
      {newParty && <NewPartyForm m={m} newParty={newParty} />}
      <CompanyFields
        cols={headCols}
        values={draft.extra || {}}
        onChange={v => setDraft(d => d && { ...d, extra: v })}
      />
    </>
  )
}
