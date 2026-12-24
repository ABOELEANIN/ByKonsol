'use client'

import { useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Badge, Field, Input } from '@/shared/ui/kit'
import { updateContact, insertContact, deleteContact } from '../data/tables'
import { Section, line, select, meta } from './partnersShared'
import type { Detail } from './partnersShared'
import type { PartnerModel } from './usePartner'

type One = Detail['contacts'][number]
type Draft = Partial<One> & { phone?: string; email?: string }
type FormProps = { m: PartnerModel; contact: Draft; setContact: (c: Draft | null) => void }

const TEXTS: ['full_name' | 'job_title' | 'department', string][] = [
  ['full_name', 'Full name'],
  ['job_title', 'Job title'],
  ['department', 'Department'],
]
/** Phone and e-mail are asked only for a new contact */
const NEW_ONLY: ['phone' | 'email', string][] = [
  ['phone', 'Phone'],
  ['email', 'Email'],
]
const orNull = (v?: string | null) => v?.trim() || null
/** The contact as it is saved */
const rowOf = (contact: Draft, rel: Detail['relationship']) => ({
  relationship_id: rel.id,
  tenant_id: rel.tenant_id,
  full_name: (contact.full_name || '').trim(),
  department: contact.department || null,
  job_title: contact.job_title || null,
  is_main: !!contact.is_main,
  site_id: contact.site_id || null,
})

function ContactForm({ m, contact, setContact }: FormProps) {
  const t = useT()
  const { d, busy, run, supabase } = m
  const unnamed = !contact.full_name?.trim()
  const { id } = contact
  const saveContact = async () => {
    const row = rowOf(contact, d.relationship)
    const added = { ...row, phone: orNull(contact.phone), email: orNull(contact.email) }
    const okd = await run(() => (id ? updateContact(supabase, id, row) : insertContact(supabase, added)))
    if (okd) setContact(null)
  }
  return (
    <div
      style={{
        border: `1px solid ${C.border}`,
        borderRadius: 8,
        padding: 12,
        marginBottom: 10,
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 10,
      }}
    >
      {TEXTS.map(([k, name]) => (
        <Field key={k} label={t(name)} required={k === 'full_name'}>
          <Input value={contact[k] || ''} onChange={e => setContact({ ...contact, [k]: e.target.value })} />
        </Field>
      ))}
      <Field label={t('Sites')}>
        <select
          value={contact.site_id || ''}
          onChange={e => setContact({ ...contact, site_id: e.target.value || null })}
          style={{ ...select, width: '100%' }}
        >
          <option value="">—</option>
          {d.sites.map(s => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      {!id &&
        NEW_ONLY.map(([k, name]) => (
          <Field key={k} label={t(name)}>
            <Input value={contact[k] || ''} onChange={e => setContact({ ...contact, [k]: e.target.value })} />
          </Field>
        ))}
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: C.sec }}>
        <input
          type="checkbox"
          checked={!!contact.is_main}
          onChange={e => setContact({ ...contact, is_main: e.target.checked })}
        />
        {t('Main contact')}
      </label>
      <span style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <Btn small variant="ghost" color={C.sec} onClick={() => setContact(null)}>
          {t('Cancel')}
        </Btn>
        <Btn small disabled={busy || unnamed} onClick={saveContact}>
          {t('Save')}
        </Btn>
      </span>
    </div>
  )
}

/** One contact, with what can be done to it */
function Contact({ m, c, edit }: { m: PartnerModel; c: One; edit: () => void }) {
  const t = useT()
  const { d, run, supabase, setConfirm } = m
  return (
    <div style={line}>
      <div>
        <div style={{ color: C.text, fontSize: 13, fontWeight: 600 }}>
          {c.full_name} {c.is_main && <Badge color={C.green}>{t('Main contact')}</Badge>}
        </div>
        <div style={meta}>{[c.job_title, c.department].filter(Boolean).join(' · ')}</div>
        {(c.phones.length > 0 || c.emails.length > 0) && (
          <div style={{ fontSize: 12, color: C.sec }} className="byk-ltr">
            {[...c.phones, ...c.emails].join(' · ')}
          </div>
        )}
      </div>
      {d.can_edit && (
        <span style={{ display: 'flex', gap: 4 }}>
          <Btn small variant="ghost" color={C.sec} onClick={edit}>
            {t('Edit')}
          </Btn>
          <Btn
            small
            variant="ghost"
            color={C.red}
            onClick={() =>
              setConfirm({
                msg: t('Delete this contact?'),
                run: async () => {
                  await run(() => deleteContact(supabase, c.id))
                },
              })
            }
          >
            {t('Delete')}
          </Btn>
        </span>
      )}
    </div>
  )
}

/** The own contacts there. */
export function PartnerContacts({ m }: { m: PartnerModel }) {
  const t = useT()
  const { d } = m
  const [contact, setContact] = useState<Draft | null>(null)
  const known = d.relationship.custom_fields?.departments
  const departments: string[] = Array.isArray(known) ? known.filter(Boolean) : []

  return (
    <Section
      title={`${t('Contacts')} · ${d.contacts.length}`}
      note={t('Private to your organization')}
      right={
        d.can_edit && !contact ? (
          <Btn small variant="ghost" color={C.blue} onClick={() => setContact({})}>
            + {t('Add contact')}
          </Btn>
        ) : undefined
      }
    >
      {contact && <ContactForm m={m} contact={contact} setContact={setContact} />}
      {d.contacts.map(c => (
        <Contact key={c.id} m={m} c={c} edit={() => setContact({ ...c })} />
      ))}
      {departments.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: C.faint }}>
          {t('Departments known')}: {departments.join(' · ')}
        </div>
      )}
    </Section>
  )
}
