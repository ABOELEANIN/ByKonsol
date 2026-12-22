'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useRouter } from 'next/navigation'
import { taxAnswered } from '@/shared/lib/taxId'
import { NoTaxId } from '@/shared/ui/NoTaxId'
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

export default function StakeholderForm({ stakeholder, tenantId }: { stakeholder?: StakeholderIn; tenantId: string }) {
  const router = useRouter()
  const isEdit = !!stakeholder
  const [form, setForm] = useState({
    name: stakeholder?.name || '',
    country_code: stakeholder?.country_code || 'EG',
    tax_id: stakeholder?.tax_id || '',
    contact_email: stakeholder?.contact_email || '',
    contact_phone: stakeholder?.contact_phone || '',
    is_active: stakeholder?.is_active ?? true,
  })
  // Only a new partner must answer the tax question: partners from before it can still be edited without one.
  const [noTax, setNoTax] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const ready = !!form.name.trim() && (isEdit || taxAnswered({ tax: form.tax_id, none: noTax }))

  function update(field: string, value: string | boolean) {
    setForm(f => ({ ...f, [field]: value }))
  }

  // A partner is an organization (core.organizations): edits go through fn_company_update, new partners go through the same request rule as the External Organizations page
  async function save() {
    setSaving(true)
    setErr('')
    const supabase = createClient()
    const { error } = isEdit
      ? await companyUpdate(supabase, {
          p_id: stakeholder.id ?? null,
          p: {
            name: form.name.trim(),
            country_code: form.country_code.trim().toUpperCase() || 'EG',
            tax_id: form.tax_id.trim(),
            contact_email: form.contact_email.trim() || null,
            contact_phone: form.contact_phone.trim() || null,
            is_active: form.is_active,
          },
        })
      : await requestStakeholder(supabase, {
          p_name: form.name.trim(),
          p_tax_id: form.tax_id.trim(),
          p_country: form.country_code.trim().toUpperCase() || 'EG',
          p_email: form.contact_email.trim() || null,
          p_phone: form.contact_phone.trim() || null,
          p_company: tenantId || null,
        })
    setSaving(false)
    if (error) {
      setErr(error.message)
      return
    }
    router.push('/external-organizations')
    router.refresh()
  }

  const inp: React.CSSProperties = {
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    borderRadius: 5,
    color: 'var(--byk-text)',
    padding: '8px 11px',
    fontFamily: "'Poppins',sans-serif",
    fontSize: 14,
    outline: 'none',
    width: '100%',
  }
  const label: React.CSSProperties = {
    display: 'block',
    fontFamily: "'Poppins',sans-serif",
    fontSize: 12,
    color: 'var(--byk-sub)',
    letterSpacing: '0.03em',
    marginBottom: 5,
  }

  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        save()
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
    >
      {/* Identity */}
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
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            color: 'var(--byk-sub)',
            letterSpacing: '0.03em',
            marginBottom: 16,
          }}
        >
          IDENTITY
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, marginBottom: 14 }}>
          <div>
            <label style={label}>ORGANIZATION / PARTY NAME *</label>
            <input
              style={inp}
              value={form.name}
              onChange={e => update('name', e.target.value)}
              required
              placeholder="Full legal name"
            />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div>
            <label style={label}>COUNTRY CODE</label>
            <input
              style={inp}
              value={form.country_code}
              onChange={e => update('country_code', e.target.value.toUpperCase())}
              placeholder="EG, US, DE..."
              maxLength={3}
            />
          </div>
          <div>
            <label style={label}>TAX ID / VAT NUMBER{isEdit || noTax ? '' : ' *'}</label>
            <input
              style={inp}
              value={form.tax_id}
              disabled={noTax}
              required={!isEdit && !noTax}
              onChange={e => update('tax_id', e.target.value)}
              placeholder="Tax registration number"
            />
          </div>
        </div>
        {!isEdit && (
          <div style={{ marginTop: 10 }}>
            <NoTaxId
              none={noTax}
              onChange={none => {
                setNoTax(none)
                if (none) update('tax_id', '')
              }}
            />
          </div>
        )}
      </div>

      {/* Contact */}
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
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            color: 'var(--byk-sub)',
            letterSpacing: '0.03em',
            marginBottom: 16,
          }}
        >
          CONTACT
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div>
            <label style={label}>EMAIL</label>
            <input
              type="email"
              style={inp}
              value={form.contact_email}
              onChange={e => update('contact_email', e.target.value)}
              placeholder="contact@company.com"
            />
          </div>
          <div>
            <label style={label}>PHONE</label>
            <input
              style={inp}
              value={form.contact_phone}
              onChange={e => update('contact_phone', e.target.value)}
              placeholder="+1 555 000 0000"
            />
          </div>
        </div>
      </div>

      {/* Status */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={e => update('is_active', e.target.checked)}
            style={{ accentColor: '#38BDF8', width: 15, height: 15 }}
          />
          <span
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-sub)',
              letterSpacing: '0.03em',
            }}
          >
            ACTIVE
          </span>
        </label>
      </div>

      {err && <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 14, color: '#F87171' }}>{err}</div>}
      <div style={{ display: 'flex', gap: 10 }}>
        <button
          type="submit"
          disabled={saving || !ready}
          style={{
            background: saving || !ready ? 'var(--byk-muted)' : '#38BDF8',
            color: saving || !ready ? 'var(--byk-sub)' : 'var(--byk-bg)',
            border: 'none',
            borderRadius: 6,
            padding: '10px 24px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            letterSpacing: '0.03em',
            cursor: saving || !ready ? 'not-allowed' : 'pointer',
          }}
        >
          {saving ? 'SAVING...' : isEdit ? 'UPDATE EXTERNAL ORGANIZATION' : 'CREATE EXTERNAL ORGANIZATION'}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            background: 'transparent',
            border: '1px solid var(--byk-border)',
            borderRadius: 6,
            color: 'var(--byk-sub)',
            padding: '10px 20px',
            cursor: 'pointer',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            letterSpacing: '0.03em',
          }}
        >
          CANCEL
        </button>
      </div>
    </form>
  )
}
