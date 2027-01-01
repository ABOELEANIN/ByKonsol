'use client'
import { useState, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useRouter } from '@/shared/lib/nav'
import { taxAnswered } from '@/shared/lib/taxId'
import { NoTaxId } from '@/shared/ui/NoTaxId'
import { EntryNote } from '@/shared/ui/EntryNote'
import { AreaFields, placeGiven } from '@/features/company/places'
import { useEntryMode } from '@/shared/ui/useEntryMode'
import { partyAreasChanged } from '@/infra/i18n/partnerAreas'
import { LSP_NOTE, SOURCE_ONLY } from './partnersShared'
import { companyUpdate, requestStakeholder } from '../data/partners'

/** The partner being edited (core.organizations row fields this form shows). */
type StakeholderIn = {
  id?: string | null
  name?: string | null
  country_code?: string | null
  tax_id?: string | null
  contact_email?: string | null
  contact_phone?: string | null
  is_active?: boolean | null
}

const poppins = "'Poppins',sans-serif"
const inp: React.CSSProperties = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 5,
  color: 'var(--byk-text)',
  padding: '8px 11px',
  fontFamily: poppins,
  fontSize: 14,
  outline: 'none',
  width: '100%',
}
const label: React.CSSProperties = {
  display: 'block',
  fontFamily: poppins,
  fontSize: 12,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
  marginBottom: 5,
}
const two: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }

const formOf = (s: StakeholderIn = {}) => ({
  name: s.name || '',
  country_code: s.country_code || 'EG',
  tax_id: s.tax_id || '',
  contact_email: s.contact_email || '',
  contact_phone: s.contact_phone || '',
  is_active: s.is_active ?? true,
  lsp: false,
  place: { area: '', zone: '' },
})
type Form = ReturnType<typeof formOf>

/** A logistics service provider in Egypt says where it is */
const needsPlace = (form: Form) => form.lsp && countryOf(form) === 'EG'
/** A new partner says its tax ID or that it has none. The area of another organization may wait: the booking asks a vendor or customer for it. */
const answered = (form: Form, noTax: boolean) =>
  taxAnswered({ tax: form.tax_id, none: noTax }) && ((!form.place.area && !needsPlace(form)) || placeGiven(form.place))
const countryOf = (form: Form) => form.country_code.trim().toUpperCase() || 'EG'

/** A partner is an organization (core.organizations): edits go through fn_company_update, new partners go through the same request rule as the External Organizations page */
function store(form: Form, stakeholder: StakeholderIn | undefined, tenantId: string) {
  const supabase = createClient()
  const name = form.name.trim()
  const { area, zone } = form.place
  const tax = form.tax_id.trim()
  const country = countryOf(form)
  const email = form.contact_email.trim() || null
  const phone = form.contact_phone.trim() || null
  if (!stakeholder)
    return requestStakeholder(supabase, {
      ...{ p_name: name, p_tax_id: tax, p_country: country, p_email: email, p_phone: phone },
      p_company: tenantId || null,
      ...(form.lsp && { p_category: 'FREIGHT_3PL' }),
      ...(country === 'EG' && area && { p_area: area, p_zone: zone.trim() }),
    })
  const p = { name, country_code: country, tax_id: tax, contact_email: email, contact_phone: phone }
  return companyUpdate(supabase, { p_id: stakeholder.id ?? null, p: { ...p, is_active: form.is_active } })
}

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <div
    style={{
      background: 'var(--byk-surface)',
      border: '1px solid var(--byk-border)',
      borderRadius: 10,
      padding: '20px 24px',
    }}
  >
    <div
      style={{
        fontFamily: poppins,
        fontWeight: 700,
        fontSize: 13,
        color: 'var(--byk-sub)',
        letterSpacing: '0.03em',
        marginBottom: 16,
      }}
    >
      {title}
    </div>
    {children}
  </div>
)

function Tick({ on, set, children }: { on: boolean; set: (on: boolean) => void; children: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={on}
          onChange={e => set(e.target.checked)}
          style={{ accentColor: '#129AF1', width: 15, height: 15 }}
        />
        <span style={{ fontFamily: poppins, fontSize: 12, color: 'var(--byk-sub)', letterSpacing: '0.03em' }}>
          {children}
        </span>
      </label>
    </div>
  )
}

type PartProps = { form: Form; update: (part: Partial<Form>) => void }

function Identity({ form, update, isEdit, noTax, setNoTax }: PartProps & TaxAnswer & { isEdit: boolean }) {
  const taxNeeded = !isEdit && !noTax
  return (
    <Card title="IDENTITY">
      <div style={{ marginBottom: 14 }}>
        <label style={label}>ORGANIZATION / PARTY NAME *</label>
        <input
          style={inp}
          value={form.name}
          onChange={e => update({ name: e.target.value })}
          required
          placeholder="Full legal name"
        />
      </div>
      <div style={two}>
        <div>
          <label style={label}>COUNTRY CODE</label>
          <input
            style={inp}
            value={form.country_code}
            onChange={e => update({ country_code: e.target.value.toUpperCase() })}
            placeholder="EG, US, DE..."
            maxLength={3}
          />
        </div>
        <div>
          <label style={label}>TAX ID / VAT NUMBER{taxNeeded ? ' *' : ''}</label>
          <input
            style={inp}
            value={form.tax_id}
            disabled={noTax}
            required={taxNeeded}
            onChange={e => update({ tax_id: e.target.value })}
            placeholder="Tax registration number"
          />
        </div>
      </div>
      {!isEdit && (
        <div style={{ marginTop: 14 }}>
          <Tick on={form.lsp} set={lsp => update({ lsp })}>
            LOGISTICS SERVICE PROVIDER (LSP)
          </Tick>
          {form.lsp && <div style={{ ...label, marginTop: 6, lineHeight: 1.5 }}>{LSP_NOTE}</div>}
        </div>
      )}
      {!isEdit && countryOf(form) === 'EG' && (
        <div style={{ marginTop: 14 }}>
          <AreaFields
            required={form.lsp}
            none={form.lsp ? undefined : 'Not chosen yet: no sign is shown'}
            place={form.place}
            set={place => update({ place })}
          />
        </div>
      )}
      {!isEdit && (
        <div style={{ marginTop: 10 }}>
          <NoTaxId
            none={noTax}
            onChange={none => {
              setNoTax(none)
              if (none) update({ tax_id: '' })
            }}
          />
        </div>
      )}
    </Card>
  )
}
type TaxAnswer = { noTax: boolean; setNoTax: (none: boolean) => void }

const Contact = ({ form, update }: PartProps) => (
  <Card title="CONTACT">
    <div style={two}>
      <div>
        <label style={label}>EMAIL</label>
        <input
          type="email"
          style={inp}
          value={form.contact_email}
          onChange={e => update({ contact_email: e.target.value })}
          placeholder="contact@company.com"
        />
      </div>
      <div>
        <label style={label}>PHONE</label>
        <input
          style={inp}
          value={form.contact_phone}
          onChange={e => update({ contact_phone: e.target.value })}
          placeholder="+1 555 000 0000"
        />
      </div>
    </div>
  </Card>
)

const button: React.CSSProperties = {
  borderRadius: 6,
  fontFamily: poppins,
  fontWeight: 700,
  fontSize: 13,
  letterSpacing: '0.03em',
}
const SaveButton = ({ off, children }: { off: boolean; children: string }) => (
  <button
    type="submit"
    disabled={off}
    style={{
      ...button,
      background: off ? 'var(--byk-muted)' : '#129AF1',
      color: off ? 'var(--byk-sub)' : 'var(--byk-bg)',
      border: 'none',
      padding: '10px 24px',
      cursor: off ? 'not-allowed' : 'pointer',
    }}
  >
    {children}
  </button>
)

export default function StakeholderForm({ stakeholder, tenantId }: { stakeholder?: StakeholderIn; tenantId: string }) {
  const router = useRouter()
  const isEdit = !!stakeholder
  const [form, setForm] = useState(() => formOf(stakeholder))
  // Only a new partner must answer the tax question: partners from before it can still be edited without one.
  const [noTax, setNoTax] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  // an organization that reads them from a source only adds none by hand
  const ways = useEntryMode(isEdit ? '' : tenantId, 'EXT', setErr)
  const ready = ways.manual && !!form.name.trim() && (isEdit || answered(form, noTax))
  const update = (part: Partial<Form>) => setForm(f => ({ ...f, ...part }))

  async function save() {
    setSaving(true)
    setErr('')
    const { error } = await store(form, stakeholder, tenantId)
    setSaving(false)
    if (error) {
      setErr(error.message)
      return
    }
    partyAreasChanged()
    router.push('/external-organizations')
    router.refresh()
  }
  const now = isEdit ? 'UPDATE EXTERNAL ORGANIZATION' : 'CREATE EXTERNAL ORGANIZATION'

  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        save()
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
    >
      <EntryNote mode={ways.manual ? 'BOTH' : 'SOURCE'} manual="" source={SOURCE_ONLY} />
      <Identity {...{ form, update, isEdit, noTax, setNoTax }} />
      <Contact form={form} update={update} />
      <Tick on={form.is_active} set={is_active => update({ is_active })}>
        ACTIVE
      </Tick>
      {err && <div style={{ fontFamily: poppins, fontSize: 14, color: '#F87171' }}>{err}</div>}
      <div style={{ display: 'flex', gap: 10 }}>
        <SaveButton off={saving || !ready}>{saving ? 'SAVING...' : now}</SaveButton>
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            ...button,
            background: 'transparent',
            border: '1px solid var(--byk-border)',
            color: 'var(--byk-sub)',
            padding: '10px 20px',
            cursor: 'pointer',
          }}
        >
          CANCEL
        </button>
      </div>
    </form>
  )
}
