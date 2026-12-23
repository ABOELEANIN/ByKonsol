'use client'

import { useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Badge, Field, Input } from '@/shared/ui/kit'
import { updateContact, insertContact, deleteContact } from '../data/tables'
import { Section, line, select, meta } from './partnersShared'
import type { Detail } from './partnersShared'
import type { PartnerModel } from './usePartner'

/** The own contacts there. */
export function PartnerContacts({ m }: { m: PartnerModel }) {
  const t = useT()
  const { d, busy, run, supabase, setConfirm } = m
  const [contact, setContact] = useState<
    (Partial<Detail['contacts'][number]> & { phone?: string; email?: string }) | null
  >(null)
  const rel = d.relationship
  const departments: string[] = Array.isArray(rel.custom_fields?.departments)
    ? rel.custom_fields.departments.filter(Boolean)
    : []

  const saveContact = async () => {
    if (!contact?.full_name?.trim()) return
    const row = {
      relationship_id: rel.id,
      tenant_id: rel.tenant_id,
      full_name: contact.full_name.trim(),
      department: contact.department || null,
      job_title: contact.job_title || null,
      is_main: !!contact.is_main,
      site_id: contact.site_id || null,
    }
    // phone and e-mail are asked only for a new contact
    const added = { ...row, phone: contact.phone?.trim() || null, email: contact.email?.trim() || null }
    const okd = await run(() =>
      contact.id ? updateContact(supabase, contact.id, row) : insertContact(supabase, added),
    )
    if (okd) setContact(null)
  }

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
      {contact && (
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
          <Field label={t('Full name')} required>
            <Input
              value={contact.full_name || ''}
              onChange={e => setContact({ ...contact, full_name: e.target.value })}
            />
          </Field>
          <Field label={t('Job title')}>
            <Input
              value={contact.job_title || ''}
              onChange={e => setContact({ ...contact, job_title: e.target.value })}
            />
          </Field>
          <Field label={t('Department')}>
            <Input
              value={contact.department || ''}
              onChange={e => setContact({ ...contact, department: e.target.value })}
            />
          </Field>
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
          {!contact.id && (
            <Field label={t('Phone')}>
              <Input value={contact.phone || ''} onChange={e => setContact({ ...contact, phone: e.target.value })} />
            </Field>
          )}
          {!contact.id && (
            <Field label={t('Email')}>
              <Input value={contact.email || ''} onChange={e => setContact({ ...contact, email: e.target.value })} />
            </Field>
          )}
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
            <Btn small disabled={busy || !contact.full_name?.trim()} onClick={saveContact}>
              {t('Save')}
            </Btn>
          </span>
        </div>
      )}
      {d.contacts.map(c => (
        <div key={c.id} style={line}>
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
              <Btn small variant="ghost" color={C.sec} onClick={() => setContact({ ...c })}>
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
      ))}
      {departments.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: C.faint }}>
          {t('Departments known')}: {departments.join(' · ')}
        </div>
      )}
    </Section>
  )
}
