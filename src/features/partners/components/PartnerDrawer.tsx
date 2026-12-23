'use client'

import { useMemo, useState, useCallback, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT } from '@/infra/i18n/client'
import { pv2Detail, pv2SavePartner, pv2Decide, pv2RequestConnection } from '../data/partners'
import { errMsg, Drawer, Empty, Btn, C, Badge, Field, Input, mono } from '@/shared/ui/kit'
import { findCity } from '../data/reads'
import {
  updateSite,
  insertSite,
  updateContact,
  insertContact,
  insertContactPoints,
  insertIdentifier,
  insertRole,
  updateRole,
  deleteSite,
  deleteContact,
} from '../data/tables'
import { Section, line, select, meta, ROLE_COLOR } from './partnersShared'
import type { RoleType, Detail } from './partnersShared'
import { OrgTypeField } from '@/features/company/orgTypes'

type Card = {
  name: string
  local: string
  country: string
  /** Code in core.org_type, '' = no type yet */
  type: string
  alias: string
  code: string
  active: boolean
}

export function PartnerDrawer({
  id,
  onClose,
  onChanged,
  roleTypes,
  cname,
  roleLabel,
  flash,
}: {
  id: string
  onClose: () => void
  onChanged: () => void
  roleTypes: RoleType[]
  cname: (c: string | null) => string
  roleLabel: (r: string) => string
  flash: (m: string, ok?: boolean) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const t = useT()
  const [d, setD] = useState<Detail | null>(null)
  const [busy, setBusy] = useState(false)
  const [card, setCard] = useState<Card | null>(null)
  const [site, setSite] = useState<(Partial<Detail['sites'][number]> & { city_name?: string }) | null>(null)
  const [contact, setContact] = useState<
    (Partial<Detail['contacts'][number]> & { phone?: string; email?: string }) | null
  >(null)
  const [newId, setNewId] = useState<{ type: string; country: string; value: string } | null>(null)
  const [addRole, setAddRole] = useState('')
  const [confirm, setConfirm] = useState<{ msg: string; run: () => Promise<void> } | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await pv2Detail(supabase, { p_rel: id })
    if (error) {
      flash(errMsg(error), false)
      onClose()
      return
    }
    const x = data as Detail
    setD(x)
    setCard({
      name: x.org.name,
      local: x.org.legal_name_local || '',
      country: x.org.country_code || '',
      type: x.org.org_type || '',
      alias: x.relationship.alias || '',
      code: x.relationship.partner_code,
      active: x.relationship.is_active,
    })
  }, [supabase, id]) // eslint-disable-line react-hooks/exhaustive-deps -- onClose is made again on every redraw of the list behind the drawer
  useEffect(() => {
    load()
  }, [load])

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok = t('Saved')) => {
    setBusy(true)
    const { error } = await fn()
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash(ok)
    await load()
    onChanged()
    return true
  }

  if (!d || !card)
    return (
      <Drawer open onClose={onClose} title={t('Loading…')} width={680}>
        <Empty>{t('Loading…')}</Empty>
      </Drawer>
    )
  const rel = d.relationship
  const activeRoles = d.roles.filter(
    r => r.is_active && (!r.valid_to || r.valid_to >= new Date().toISOString().slice(0, 10)),
  )
  const departments: string[] = Array.isArray(rel.custom_fields?.departments)
    ? rel.custom_fields.departments.filter(Boolean)
    : []

  const saveCard = () =>
    run(() =>
      pv2SavePartner(supabase, {
        p: {
          rel_id: rel.id,
          name: d.can_edit_org ? card.name : undefined,
          legal_name_local: d.can_edit_org ? card.local : undefined,
          country: d.can_edit_org ? card.country : undefined,
          org_type: d.can_edit_org ? card.type : undefined,
          alias: card.alias,
          partner_code: card.code,
          is_active: card.active,
        },
      }),
    )

  const saveSite = async () => {
    if (!site?.name?.trim()) return
    let city_id: string | null = null
    if (site.city_name?.trim() && site.country_code) {
      const { data } = await findCity(supabase, site.country_code, site.city_name.trim())
      city_id = data?.id || null
    }
    const row = {
      org_id: d.org.id,
      name: site.name.trim(),
      site_type: site.site_type || null,
      country_code: site.country_code || null,
      city_id,
      address: site.address || null,
      is_hq: !!site.is_hq,
    }
    const okd = await run(() => (site.id ? updateSite(supabase, site.id, row) : insertSite(supabase, row)))
    if (okd) setSite(null)
  }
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
    setBusy(true)
    const res = contact.id
      ? await updateContact(supabase, contact.id, row).select('id').single()
      : await insertContact(supabase, row).select('id').single()
    if (res.error) {
      setBusy(false)
      flash(errMsg(res.error), false)
      return
    }
    const cid = res.data.id
    const pts = [
      contact.phone?.trim() && {
        owner_type: 'contact',
        owner_id: cid,
        channel: 'phone',
        value: contact.phone.trim(),
        is_primary: true,
      },
      contact.email?.trim() && {
        owner_type: 'contact',
        owner_id: cid,
        channel: 'email',
        value: contact.email.trim(),
        is_primary: true,
      },
    ].filter(Boolean)
    if (pts.length) await insertContactPoints(supabase, pts as Exclude<(typeof pts)[number], '' | undefined | false>[])
    setBusy(false)
    flash(t('Saved'))
    setContact(null)
    await load()
    onChanged()
  }

  const verification =
    d.org.verification === 'verified'
      ? t('Verified')
      : d.org.verification === 'claimed'
        ? t('Claimed')
        : t('Unverified')

  return (
    <Drawer
      open
      onClose={onClose}
      width={680}
      kicker={rel.partner_code}
      title={rel.alias || d.org.name}
      footer={
        rel.approval_status === 'pending' && d.can_edit ? (
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Btn
              variant="ghost"
              color={C.red}
              disabled={busy}
              onClick={() => run(() => pv2Decide(supabase, { p_rel: rel.id, p_approve: false }))}
            >
              {t('Reject')}
            </Btn>
            <Btn
              color={C.green}
              disabled={busy}
              onClick={() => run(() => pv2Decide(supabase, { p_rel: rel.id, p_approve: true }))}
            >
              {t('Approve')}
            </Btn>
          </div>
        ) : undefined
      }
    >
      <Section
        title={t('Organization')}
        note={
          d.org.is_tenant && !d.can_edit_org
            ? t('This organization manages its own card on ByKONSOL; only it can change these details.')
            : t('Shared organization card: changes are seen by every organization that works with it.')
        }
        right={
          <span style={{ display: 'flex', gap: 4 }}>
            {d.org.is_tenant && <Badge color={C.blue}>{t('Portal Client')}</Badge>}
            <Badge color={d.org.verification === 'verified' ? C.green : C.muted}>{verification}</Badge>
          </span>
        }
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label={t('Legal name')}>
            <Input
              value={card.name}
              disabled={!d.can_edit_org}
              onChange={e => setCard({ ...card, name: e.target.value })}
            />
          </Field>
          <Field label={t('Local legal name')}>
            <Input
              value={card.local}
              disabled={!d.can_edit_org}
              onChange={e => setCard({ ...card, local: e.target.value })}
            />
          </Field>
          <Field label={t('Country')}>
            <Input
              value={card.country}
              maxLength={2}
              disabled={!d.can_edit_org}
              onChange={e => setCard({ ...card, country: e.target.value.toUpperCase() })}
            />
          </Field>
          <OrgTypeField value={card.type} edit={d.can_edit_org} onChange={type => setCard({ ...card, type })} />
          {d.org.parent && (
            <div style={{ fontSize: 12, color: C.sec, alignSelf: 'end' }}>
              {t('Group organization of {name}', { name: d.org.parent })}
            </div>
          )}
        </div>
      </Section>

      <Section
        title={t('Registration numbers')}
        right={
          d.can_edit_org && !newId ? (
            <Btn
              small
              variant="ghost"
              color={C.blue}
              onClick={() => setNewId({ type: 'TAX', country: d.org.country_code || '', value: '' })}
            >
              + {t('Add')}
            </Btn>
          ) : undefined
        }
      >
        {d.identifiers.map(i => (
          <div key={i.id} style={line}>
            <span style={{ color: C.sec, fontSize: 13 }}>
              {i.type} · {cname(i.country)}
            </span>
            <span className="byk-ltr" style={{ fontFamily: mono, fontSize: 13, color: C.text }}>
              {i.value}
            </span>
          </div>
        ))}
        {newId && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '110px 70px 1fr auto',
              gap: 8,
              alignItems: 'end',
              marginTop: 8,
            }}
          >
            <select value={newId.type} onChange={e => setNewId({ ...newId, type: e.target.value })} style={select}>
              {['TAX', 'CR', 'VAT', 'EORI', 'SWIFT', 'CUSTOMS'].map(x => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <Input
              value={newId.country}
              maxLength={2}
              onChange={e => setNewId({ ...newId, country: e.target.value.toUpperCase() })}
            />
            <Input value={newId.value} onChange={e => setNewId({ ...newId, value: e.target.value })} />
            <span style={{ display: 'flex', gap: 6 }}>
              <Btn
                small
                disabled={busy || !newId.value.trim() || newId.country.length !== 2}
                onClick={async () => {
                  if (
                    await run(() =>
                      insertIdentifier(supabase, {
                        org_id: d.org.id,
                        id_type: newId.type,
                        country_code: newId.country,
                        value: newId.value.replace(/[^0-9A-Za-z]/g, ''),
                      }),
                    )
                  )
                    setNewId(null)
                }}
              >
                {t('Save')}
              </Btn>
              <Btn small variant="ghost" color={C.sec} onClick={() => setNewId(null)}>
                {t('Cancel')}
              </Btn>
            </span>
          </div>
        )}
      </Section>

      <Section title={t('External organization code')} note={t('Private to your organization')}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'end' }}>
          <Field label={t('External organization code')}>
            <Input
              value={card.code}
              disabled={!d.can_edit}
              onChange={e => setCard({ ...card, code: e.target.value })}
            />
          </Field>
          <Field label={t('Alias')}>
            <Input
              value={card.alias}
              disabled={!d.can_edit}
              onChange={e => setCard({ ...card, alias: e.target.value })}
            />
          </Field>
          <label
            style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: C.sec, paddingBottom: 8 }}
          >
            <input
              type="checkbox"
              checked={card.active}
              disabled={!d.can_edit}
              onChange={e => setCard({ ...card, active: e.target.checked })}
            />
            {t('Active')}
          </label>
        </div>
        {(d.can_edit || d.can_edit_org) && (
          <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
            <Btn small disabled={busy} onClick={saveCard}>
              {t('Save')}
            </Btn>
          </div>
        )}
      </Section>

      <Section
        title={t('Roles')}
        note={t('Private to your organization')}
        right={
          d.can_edit ? (
            <span style={{ display: 'flex', gap: 6 }}>
              <select
                aria-label={t('Add role')}
                value={addRole}
                onChange={e => setAddRole(e.target.value)}
                style={{ ...select, padding: '3px 6px', fontSize: 12 }}
              >
                <option value="">{t('Add role')}…</option>
                {roleTypes
                  .filter(r => !activeRoles.some(a => a.role_type === r.code))
                  .map(r => (
                    <option key={r.code} value={r.code}>
                      {roleLabel(r.code)}
                    </option>
                  ))}
              </select>
              {addRole && (
                <Btn
                  small
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await run(() =>
                        insertRole(supabase, { relationship_id: rel.id, tenant_id: rel.tenant_id, role_type: addRole }),
                      )
                    )
                      setAddRole('')
                  }}
                >
                  {t('Add')}
                </Btn>
              )}
            </span>
          ) : undefined
        }
      >
        {d.roles.length === 0 && <div style={meta}>—</div>}
        {d.roles.map(r => {
          const ended = !!r.valid_to && r.valid_to < new Date().toISOString().slice(0, 10)
          const info = Object.entries(r.details || {}).filter(
            ([k, v]) =>
              v !== null && v !== '' && !['PRT_CODE', 'PRT_TYPE', 'ACTIVE'].includes(k) && !k.endsWith('_NAME'),
          )
          return (
            <div
              key={r.id}
              style={{ ...line, opacity: ended ? 0.55 : 1, flexDirection: 'column', alignItems: 'stretch' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Badge color={ROLE_COLOR[r.role_type] || C.sec}>{roleLabel(r.role_type)}</Badge>
                  <span style={meta}>
                    {t('Since')} {r.valid_from}
                    {r.valid_to ? ` · ${t('Until')} ${r.valid_to}` : ''}
                  </span>
                </span>
                {d.can_edit && !r.valid_to && (
                  <Btn
                    small
                    variant="ghost"
                    color={C.red}
                    disabled={busy}
                    title={t('Ends today. History is kept.')}
                    onClick={() =>
                      run(() =>
                        updateRole(supabase, r.id, {
                          valid_to: new Date().toISOString().slice(0, 10),
                          is_active: false,
                        }),
                      )
                    }
                  >
                    {t('End role')}
                  </Btn>
                )}
              </div>
              {r.terms.length > 0 && (
                <div style={{ fontSize: 12, color: C.sec, marginTop: 4 }}>
                  {t('Payment terms')}: <span className="byk-ltr">{r.terms[0].payment_terms}</span>
                </div>
              )}
              {info.length > 0 && (
                <details style={{ marginTop: 4 }}>
                  <summary style={{ fontSize: 12, color: C.faint, cursor: 'pointer' }}>{t('Details')}</summary>
                  <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 12px', marginTop: 4 }}>
                    {info.map(([k, v]) => [
                      <span key={k} style={meta}>
                        {k}
                      </span>,
                      <span key={k + 'v'} style={{ fontSize: 12, color: C.text }}>
                        {String(v)}
                      </span>,
                    ])}
                  </div>
                </details>
              )}
            </div>
          )
        })}
      </Section>

      <Section
        title={`${t('Sites')} · ${d.sites.length}`}
        right={
          d.can_edit_org && !site ? (
            <Btn
              small
              variant="ghost"
              color={C.blue}
              onClick={() => setSite({ country_code: d.org.country_code || '' })}
            >
              + {t('Add site')}
            </Btn>
          ) : undefined
        }
      >
        {site && (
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
            <Field label={t('Site name')} required>
              <Input value={site.name || ''} onChange={e => setSite({ ...site, name: e.target.value })} />
            </Field>
            <Field label={t('Site type')}>
              <Input
                value={site.site_type || ''}
                placeholder="HQ, WHS, BRN…"
                onChange={e => setSite({ ...site, site_type: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label={t('Country')}>
              <Input
                value={site.country_code || ''}
                maxLength={2}
                onChange={e => setSite({ ...site, country_code: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label={t('City')}>
              <Input
                value={site.city_name ?? site.city ?? ''}
                onChange={e => setSite({ ...site, city_name: e.target.value })}
              />
            </Field>
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label={t('Address')}>
                <Input value={site.address || ''} onChange={e => setSite({ ...site, address: e.target.value })} />
              </Field>
            </div>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: C.sec }}>
              <input
                type="checkbox"
                checked={!!site.is_hq}
                onChange={e => setSite({ ...site, is_hq: e.target.checked })}
              />
              {t('Head office')}
            </label>
            <span style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
              <Btn small variant="ghost" color={C.sec} onClick={() => setSite(null)}>
                {t('Cancel')}
              </Btn>
              <Btn small disabled={busy || !site.name?.trim()} onClick={saveSite}>
                {t('Save')}
              </Btn>
            </span>
          </div>
        )}
        {d.sites.map(s => (
          <div key={s.id} style={line}>
            <div>
              <div style={{ color: C.text, fontSize: 13, fontWeight: 600 }}>
                {s.name} {s.is_hq && <Badge color={C.blue}>{t('Head office')}</Badge>}
              </div>
              <div style={meta}>
                {[s.site_type, s.city, cname(s.country_code)].filter(Boolean).join(' · ')}
                {s.address ? ` · ${s.address}` : ''}
              </div>
            </div>
            {d.can_edit_org && (
              <span style={{ display: 'flex', gap: 4 }}>
                <Btn small variant="ghost" color={C.sec} onClick={() => setSite({ ...s })}>
                  {t('Edit')}
                </Btn>
                <Btn
                  small
                  variant="ghost"
                  color={C.red}
                  onClick={() =>
                    setConfirm({
                      msg: t('Delete this site?'),
                      run: async () => {
                        await run(() => deleteSite(supabase, s.id))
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
      </Section>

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

      {d.org.is_tenant && (
        <Section
          title={t('Connection')}
          note={t('This organization also uses ByKONSOL. Connect to share shipments and documents with it.')}
        >
          {d.connection ? (
            <Badge
              color={
                d.connection.status === 'accepted' ? C.green : d.connection.status === 'pending' ? C.amber : C.muted
              }
            >
              {t(
                d.connection.status === 'accepted'
                  ? 'Connected'
                  : d.connection.status === 'pending'
                    ? 'Pending'
                    : 'Rejected',
              )}
            </Badge>
          ) : (
            d.can_edit && (
              <Btn small disabled={busy} onClick={() => run(() => pv2RequestConnection(supabase, { p_rel: rel.id }))}>
                {t('Request connection')}
              </Btn>
            )
          )}
        </Section>
      )}

      {confirm && (
        <div
          role="alertdialog"
          style={{
            position: 'sticky',
            bottom: 0,
            background: C.surface,
            border: `1px solid ${C.red}`,
            borderRadius: 8,
            padding: 12,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 13, color: C.text }}>{confirm.msg}</span>
          <span style={{ display: 'flex', gap: 6 }}>
            <Btn small variant="ghost" color={C.sec} onClick={() => setConfirm(null)}>
              {t('Cancel')}
            </Btn>
            <Btn
              small
              color={C.red}
              disabled={busy}
              onClick={async () => {
                const c = confirm
                setConfirm(null)
                await c.run()
              }}
            >
              {t('Yes, delete')}
            </Btn>
          </span>
        </div>
      )}
    </Drawer>
  )
}
