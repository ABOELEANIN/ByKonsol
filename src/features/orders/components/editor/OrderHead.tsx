'use client'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { incotermOptions } from '@/shared/lib/incotermOptions'
import { C, Field, Input, Select } from '@/shared/ui/kit'
import CompanyColumnsButton, { CompanyFields } from '@/features/master-data/companyColumns'
import { BILLING } from '../../lib/billing'
import type { Draft } from '../../lib/orderRules'
import { today } from '../../lib/ordersShared'
import { cellIn } from '../orderStyles'
import type { OrdersM } from '../useOrders'
import { BillingField, NewPartyForm, PartyField } from './PartyField'
import { PartTitle } from './PartTitle'

/** The upper part of the order editor, with the organization's own columns */
export function OrderHead({ m, draft }: { m: OrdersM; draft: Draft }) {
  const { kind, L, incoterms, headCols, reloadHead, setDraft, newParty, setNewParty } = m
  const { fresh } = draft.billing
  return (
    <>
      <PartTitle title="HEADER">
        <CompanyColumnsButton code={kind} small onChanged={reloadHead} />
      </PartTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <PartyField m={m} />
        <BillingField m={m} draft={draft} />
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
        <Field label="READINESS DAY">
          <Input type="date" value={draft.ready_on} onChange={e => setDraft({ ...draft, ready_on: e.target.value })} />
        </Field>
        <Field label="INCOTERM">
          <Select
            aria-label="Incoterm"
            value={draft.incoterm}
            onChange={v => setDraft({ ...draft, incoterm: v })}
            style={cellIn}
            placeholder="Select…"
            options={incotermOptions(incoterms)}
          />
        </Field>
        <Field label="CURRENCY">
          <CurrencySelect value={draft.currency} onChange={v => setDraft({ ...draft, currency: v })} style={cellIn} />
        </Field>
      </div>
      {newParty && <NewPartyForm m={m} newParty={newParty} change={setNewParty} />}
      {fresh && (
        <NewPartyForm
          m={m}
          newParty={fresh}
          title={BILLING[kind].label}
          change={to => setDraft({ ...draft, billing: { text: '', fresh: to } })}
        />
      )}
      <PartTitle title="APPROVAL IN THE ERP" />
      <div style={{ fontSize: 12, color: C.faint }}>
        The order counts as approved as soon as it is saved. Leave these empty to keep your name and today.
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
      <CompanyFields
        cols={headCols}
        values={draft.extra || {}}
        onChange={v => setDraft(d => d && { ...d, extra: v })}
      />
    </>
  )
}
