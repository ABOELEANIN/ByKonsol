'use client'
import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Drawer, Field, Input, Select, errMsg, mono } from '@/shared/ui/kit'
import { companyCreate } from '../data/structure'
import { orgTypeSet } from '../data/orgTypes'
import { NEW_COMPANY } from '../lib/companies'
import { OrgTypeSelect, useOrgTypes } from './OrgTypes'

function whyNot(error: { code?: string; message: string }) {
  const known = error.code === '23505' || error.message.includes('already exists')
  return known ? 'An organization with this Tax ID already exists' : errMsg(error)
}

/** The form of a new organization. */
export function CompanyNew({
  open,
  onClose,
  onCreated,
  flash,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
  flash: (text: string, ok?: boolean) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const { types } = useOrgTypes()
  const [form, setForm] = useState(NEW_COMPANY)
  const [busy, setBusy] = useState(false)
  const set = (key: string, value: string) => setForm(f => ({ ...f, [key]: value }))

  async function create() {
    setBusy(true)
    const { data: newId, error } = await companyCreate(supabase, {
      p_name: form.name?.trim(),
      p_tax: form.tax_id?.trim(),
      p_country: form.country_code || 'EG',
      p_type: form.company_type === 'customer' ? 'customer' : 'partner',
    })
    setBusy(false)
    if (error) return flash(whyNot(error), false)
    const typed = form.org_type ? await orgTypeSet(supabase, { p_company: newId, p_type: form.org_type }) : null
    flash(typed?.error ? errMsg(typed.error) : 'Organization created', !typed?.error)
    setForm(NEW_COMPANY)
    onCreated()
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      kicker="PLATFORM"
      title="NEW ORGANIZATION"
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !form.name?.trim() || !form.tax_id?.trim()} onClick={create}>
            {busy ? 'SAVING…' : 'CREATE'}
          </Btn>
        </>
      }
    >
      <Field label="ORGANIZATION NAME" required>
        <Input value={form.name || ''} onChange={e => set('name', e.target.value)} />
      </Field>
      <Field label="TAX ID" required>
        <Input value={form.tax_id || ''} onChange={e => set('tax_id', e.target.value)} placeholder="000-000-000" />
      </Field>
      <Field label="TYPE" required>
        <Select
          value={form.company_type}
          onChange={v => set('company_type', v)}
          options={[
            { value: 'customer', label: 'Portal Customer — has a logistics manager and processes' },
            { value: 'stakeholder', label: 'External organization — receives step assignments' },
          ]}
        />
      </Field>
      <Field label="ORGANIZATION TYPE">
        <OrgTypeSelect value={form.org_type || ''} onChange={v => set('org_type', v)} types={types} />
      </Field>
      <Field label="COUNTRY (ISO-2)">
        <Input
          value={form.country_code || ''}
          maxLength={2}
          onChange={e => set('country_code', e.target.value.toUpperCase())}
        />
      </Field>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        AFTER CREATING, OPEN THE ORGANIZATION AND ADD ITS LOGISTICS MANAGER (PORTAL CUSTOMER) OR EXTERNAL ADMIN WITH A
        LOGIN. EXTERNAL ORGANIZATIONS GET A DEFAULT “SALES” DEPARTMENT AUTOMATICALLY.
      </div>
    </Drawer>
  )
}
