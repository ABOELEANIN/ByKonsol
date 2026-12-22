'use client'
// Partners page on the scalable structure: each partner = one relationship of this tenant with one shared organisation.
// Shared company card (name, registration numbers, sites) vs private relationship data (code, roles, terms, contacts).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { findCity, listRoleTypes, openReviewItems, tenantIds } from '../data/reads'
import {
  deleteContact,
  deleteSite,
  insertContact,
  insertContactPoints,
  insertIdentifier,
  insertRole,
  insertSite,
  setReviewStatus,
  updateContact,
  updateRole,
  updateSite,
} from '../data/tables'
import {
  Badge,
  Btn,
  C,
  Drawer,
  Empty,
  Field,
  Input,
  PageHeader,
  Panel,
  Td,
  Th,
  errMsg,
  mono,
  useToast,
} from '@/shared/ui/kit'
import { NoTaxId } from '@/shared/ui/NoTaxId'
import { taxAnswered } from '@/shared/lib/taxId'
import { useLocale, useT } from '@/infra/i18n/client'
import { companyMap } from '@/infra/session/companies'
import {
  orgLookupByIdentifier,
  pv2Counts,
  pv2Decide,
  pv2Detail,
  pv2List,
  pv2RequestConnection,
  pv2SavePartner,
} from '../data/partners'

type ListRow = {
  id: string
  partner_code: string
  name: string
  legal_name: string
  legal_name_local: string | null
  country_code: string | null
  is_active: boolean
  approval_status: string
  roles: string[]
  sites: number
  contacts: number
  is_tenant: boolean
  connection: string | null
}
type Counts = {
  total: number
  roles: Record<string, number>
  countries: { code: string | null; name: string | null; n: number }[]
  pending: number
  review: number | null
}
type RoleType = { code: string; name: string; portal_only: boolean }
type Detail = {
  relationship: {
    id: string
    tenant_id: string
    partner_code: string
    alias: string | null
    approval_status: string
    is_active: boolean
    custom_fields: Record<string, any>
  }
  org: {
    id: string
    name: string
    legal_name_local: string | null
    country_code: string | null
    verification: string
    is_tenant: boolean
    parent: string | null
  }
  identifiers: { id: string; type: string; country: string; value: string }[]
  roles: {
    id: string
    role_type: string
    valid_from: string
    valid_to: string | null
    is_active: boolean
    details: Record<string, any>
    terms: {
      id: string
      currency: string | null
      incoterm: string | null
      payment_terms: string | null
      valid_from: string
    }[]
  }[]
  sites: {
    id: string
    name: string
    site_type: string | null
    city: string | null
    country_code: string | null
    address: string | null
    is_hq: boolean
    is_active: boolean
  }[]
  contacts: {
    id: string
    full_name: string
    department: string | null
    job_title: string | null
    is_main: boolean
    site_id: string | null
    phones: string[]
    emails: string[]
  }[]
  connection: { id: string; status: string } | null
  can_edit: boolean
  can_edit_org: boolean
}

const ROLE_COLOR: Record<string, string> = {
  VND: C.orange,
  CUS: C.green,
  LSP: C.blue,
  BNK: C.purple,
  GOV: C.indigo,
  NGO: C.amber,
  EMB: C.red,
  BRK: C.amber,
  INS: C.indigo,
  WHS: C.blue,
}
const ROLE_LABEL: Record<string, string> = {
  VND: 'Vendor',
  CUS: 'Customer',
  LSP: 'Logistics provider',
  BNK: 'Bank',
  GOV: 'Government',
  NGO: 'NGO',
  EMB: 'Embassy',
  BRK: 'Customs broker',
  INS: 'Insurer',
  WHS: 'Warehouse operator',
}
const PAGE = 100
const meta: React.CSSProperties = { fontFamily: mono, fontSize: 12, color: C.faint }
const select: React.CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '7px 10px',
  fontSize: 13,
}

export default function PartnersClient({
  companyName,
  tenantId,
  isPlatformAdmin,
  canEdit,
  initialQ,
}: {
  companyName: string
  tenantId: string
  isPlatformAdmin: boolean
  canEdit: boolean
  initialQ?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const t = useT()
  const locale = useLocale()
  const { flash, node: toast } = useToast()
  const regionNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([locale], { type: 'region' })
    } catch {
      return null
    }
  }, [locale])
  const cname = useCallback(
    (c: string | null) => {
      if (!c) return '—'
      try {
        return regionNames?.of(c) || c
      } catch {
        return c
      }
    },
    [regionNames],
  )
  const roleLabel = (r: string) => t(ROLE_LABEL[r] || r)

  const [tenant, setTenant] = useState(tenantId)
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([])
  const [roleTypes, setRoleTypes] = useState<RoleType[]>([])
  const [counts, setCounts] = useState<Counts | null>(null)
  const [rows, setRows] = useState<ListRow[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState(initialQ || '')
  const [qLive, setQLive] = useState(initialQ || '')
  const [role, setRole] = useState('')
  const [country, setCountry] = useState('')
  const [pendingOnly, setPendingOnly] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const reqId = useRef(0)

  useEffect(() => {
    const h = setTimeout(() => setQ(qLive.trim()), 300)
    return () => clearTimeout(h)
  }, [qLive])
  useEffect(() => {
    listRoleTypes(supabase).then(({ data }) => setRoleTypes((data || []) as RoleType[]))
    if (isPlatformAdmin)
      tenantIds(supabase).then(async ({ data }) => {
        const rows = data || []
        const names = await companyMap(
          supabase,
          rows.map(r => r.id),
        )
        setTenants(
          rows
            .map(r => ({ id: r.id, name: names.get(r.id)?.name || r.id }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        )
      })
  }, [supabase, isPlatformAdmin])

  const loadCounts = useCallback(() => {
    pv2Counts(supabase, { p_tenant: tenant, p_role: role || null }).then(({ data }) => {
      const c = data as Counts
      setCounts(c)
      setCountry(cur => (cur && !(c?.countries || []).some(x => x.code === cur) ? '' : cur))
    })
  }, [supabase, tenant, role])
  useEffect(() => {
    loadCounts()
  }, [loadCounts])

  const load = useCallback(
    async (after: string | null) => {
      const my = ++reqId.current
      setLoading(true)
      const { data, error } = await pv2List(supabase, {
        p_tenant: tenant,
        p_role: role || null,
        p_country: country || null,
        p_q: q || null,
        p_after: after,
        p_limit: PAGE,
      })
      if (my !== reqId.current) return
      setLoading(false)
      if (error) {
        flash(errMsg(error), false)
        return
      }
      const d = data as { rows: ListRow[]; next: string | null }
      setRows(prev => (after ? [...prev, ...d.rows] : d.rows))
      setNext(d.next)
    },
    [supabase, tenant, role, country, q, flash],
  )
  useEffect(() => {
    load(null)
  }, [load])

  const shown = pendingOnly ? rows.filter(r => r.approval_status === 'pending') : rows
  const assignable = roleTypes.filter(r => isPlatformAdmin || !r.portal_only)
  const refresh = () => {
    load(null)
    loadCounts()
  }

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1400 }}>
      {toast}
      <PageHeader
        kicker={t('MY ORGANIZATION')}
        title={t('Partners')}
        sub={t('Organizations {company} works with: vendors, customers and logistics providers.', {
          company: companyName,
        })}
        right={
          <span style={{ display: 'flex', gap: 8 }}>
            {isPlatformAdmin && counts?.review ? (
              <Btn variant="ghost" color={C.amber} onClick={() => setReviewOpen(true)}>
                {t('Review list')} · {counts.review}
              </Btn>
            ) : null}
            <Btn onClick={() => setAdding(true)}>{canEdit ? t('Add partner') : t('Request partner')}</Btn>
          </span>
        }
      />

      {isPlatformAdmin && tenants.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <select
            aria-label={t('Tenant')}
            value={tenant}
            onChange={e => {
              setTenant(e.target.value)
              setOpenId(null)
            }}
            style={select}
          >
            {tenants.map(x => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* role chips */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <Chip on={!role} onClick={() => setRole('')} color={C.sec}>
          {t('All roles')} · {(counts?.total ?? 0).toLocaleString(locale)}
        </Chip>
        {Object.entries(counts?.roles || {})
          .sort((a, b) => b[1] - a[1])
          .map(([r, n]) => (
            <Chip key={r} on={role === r} onClick={() => setRole(role === r ? '' : r)} color={ROLE_COLOR[r] || C.sec}>
              {roleLabel(r)} · {n.toLocaleString(locale)}
            </Chip>
          ))}
        {(counts?.pending || 0) > 0 && (
          <Chip on={pendingOnly} onClick={() => setPendingOnly(p => !p)} color={C.amber}>
            {t('Waiting for approval')} · {counts!.pending}
          </Chip>
        )}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <Input
          value={qLive}
          onChange={e => setQLive(e.target.value)}
          placeholder={t('Search name, code or tax ID…')}
          style={{ maxWidth: 340 }}
        />
        <select aria-label={t('Country')} value={country} onChange={e => setCountry(e.target.value)} style={select}>
          <option value="">{t('All countries')}</option>
          {(counts?.countries || [])
            .filter(c => c.code)
            .map(c => (
              <option key={c.code!} value={c.code!}>
                {cname(c.code)} · {c.n}
              </option>
            ))}
        </select>
      </div>

      <Panel>
        {shown.length === 0 ? (
          <Empty>{loading ? t('Loading…') : t('No partners match')}</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>{t('Code')}</Th>
                  <Th>{t('Name')}</Th>
                  <Th>{t('Country')}</Th>
                  <Th>{t('Roles')}</Th>
                  <Th>{t('Sites')}</Th>
                  <Th>{t('Contacts')}</Th>
                  <Th>{t('Status')}</Th>
                </tr>
              </thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id} onClick={() => setOpenId(r.id)} style={{ cursor: 'pointer' }} className="byk-row">
                    <Td style={{ fontFamily: mono, fontSize: 13, color: C.sec }}>
                      <span className="byk-ltr">{r.partner_code}</span>
                    </Td>
                    <Td style={{ color: C.text, fontWeight: 600 }}>
                      {r.name}
                      {r.legal_name_local && r.legal_name_local !== r.name && (
                        <div style={{ ...meta, fontWeight: 400 }}>{r.legal_name_local}</div>
                      )}
                    </Td>
                    <Td style={{ color: C.sec }}>{cname(r.country_code)}</Td>
                    <Td>
                      <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {r.roles.map(x => (
                          <Badge key={x} color={ROLE_COLOR[x] || C.sec}>
                            {roleLabel(x)}
                          </Badge>
                        ))}
                      </span>
                    </Td>
                    <Td style={{ color: C.sec }}>{r.sites || ''}</Td>
                    <Td style={{ color: C.sec }}>{r.contacts || ''}</Td>
                    <Td>
                      <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {r.approval_status === 'pending' && <Badge color={C.amber}>{t('Pending')}</Badge>}
                        {r.approval_status === 'rejected' && <Badge color={C.red}>{t('Rejected')}</Badge>}
                        {!r.is_active && <Badge color={C.muted}>{t('Inactive')}</Badge>}
                        {r.connection === 'accepted' ? (
                          <Badge color={C.green}>{t('Connected')}</Badge>
                        ) : (
                          r.is_tenant && <Badge color={C.blue}>{t('On ByKONSOL')}</Badge>
                        )}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {next && !pendingOnly && (
          <div style={{ padding: 12, textAlign: 'center' }}>
            <Btn small variant="ghost" color={C.sec} disabled={loading} onClick={() => load(next)}>
              {loading ? t('Loading…') : t('Load more')}
            </Btn>
          </div>
        )}
      </Panel>

      {openId && (
        <PartnerDrawer
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={refresh}
          roleTypes={assignable}
          cname={cname}
          roleLabel={roleLabel}
          flash={flash}
        />
      )}
      {adding && (
        <AddPartner
          tenant={tenant}
          canEdit={canEdit}
          roleTypes={assignable}
          roleLabel={roleLabel}
          flash={flash}
          onClose={() => setAdding(false)}
          onDone={id => {
            setAdding(false)
            refresh()
            setOpenId(id)
          }}
        />
      )}
      {reviewOpen && (
        <ReviewList
          onClose={() => {
            setReviewOpen(false)
            loadCounts()
          }}
          flash={flash}
        />
      )}
      <style>{'.byk-row:hover td{background:rgba(56,189,248,0.05)}'}</style>
    </div>
  )
}

function Chip({
  on,
  onClick,
  color,
  children,
}: {
  on: boolean
  onClick: () => void
  color: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      style={{
        background: on ? `${color}22` : 'transparent',
        color: on ? color : C.sec,
        border: `1px solid ${on ? color : C.border}`,
        borderRadius: 999,
        padding: '4px 12px',
        fontSize: 12,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

function Section({
  title,
  note,
  right,
  children,
}: {
  title: string
  note?: string
  right?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section style={{ marginBottom: 22 }}>
      <div
        style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}
      >
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: C.text }}>{title}</h3>
        {right}
      </div>
      {note && <div style={{ fontSize: 12, color: C.faint, marginBottom: 8, lineHeight: 1.5 }}>{note}</div>}
      {children}
    </section>
  )
}

const line: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  gap: 10,
  padding: '8px 0',
  borderBottom: `1px solid ${C.border}`,
}

function PartnerDrawer({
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
  const [card, setCard] = useState<{
    name: string
    local: string
    country: string
    alias: string
    code: string
    active: boolean
  } | null>(null)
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
      alias: x.relationship.alias || '',
      code: x.relationship.partner_code,
      active: x.relationship.is_active,
    })
  }, [supabase, id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load()
  }, [load])

  const run = async (fn: () => PromiseLike<{ error: any }>, ok = t('Saved')) => {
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
    const cid = (res.data as any).id as string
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
    if (pts.length) await insertContactPoints(supabase, pts as any[])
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
            : t('Shared organization card: changes are seen by every organization that works with this partner.')
        }
        right={
          <span style={{ display: 'flex', gap: 4 }}>
            {d.org.is_tenant && <Badge color={C.blue}>{t('On ByKONSOL')}</Badge>}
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

      <Section title={t('Partner code')} note={t('Private to your organization')}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'end' }}>
          <Field label={t('Partner code')}>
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

function AddPartner({
  tenant,
  canEdit,
  roleTypes,
  roleLabel,
  flash,
  onClose,
  onDone,
}: {
  tenant: string
  canEdit: boolean
  roleTypes: RoleType[]
  roleLabel: (r: string) => string
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onDone: (id: string) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const t = useT()
  const [f, setF] = useState({ name: '', local: '', country: 'EG', tax: '', noTax: false, code: '', alias: '' })
  const [roles, setRoles] = useState<string[]>(['VND'])
  const [found, setFound] = useState<{ org_id: string; name: string; is_tenant: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setFound(null)
    if (!taxAnswered({ tax: f.tax, none: false }) || f.country.length !== 2) return
    const h = setTimeout(async () => {
      const { data } = await orgLookupByIdentifier(supabase, {
        p_type: 'TAX',
        p_country: f.country,
        p_value: f.tax,
      })
      const hit = ((data || []) as any[])[0]
      if (hit) {
        setFound(hit)
        if (!f.name) setF(x => ({ ...x, name: hit.name }))
      }
    }, 400)
    return () => clearTimeout(h)
  }, [f.tax, f.country, supabase]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true)
    const { data, error } = await pv2SavePartner(supabase, {
      p: {
        tenant_id: tenant,
        name: f.name,
        legal_name_local: f.local || null,
        country: f.country,
        tax: f.noTax ? '' : f.tax,
        partner_code: f.code || null,
        alias: f.alias || null,
        roles,
      },
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(canEdit ? t('Saved') : t('Request sent for approval'))
    onDone(data as string)
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      title={canEdit ? t('Add partner') : t('Request partner')}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Btn variant="ghost" color={C.sec} onClick={onClose}>
            {t('Cancel')}
          </Btn>
          <Btn
            disabled={
              busy ||
              !f.name.trim() ||
              f.country.length !== 2 ||
              roles.length === 0 ||
              !taxAnswered({ tax: f.tax, none: f.noTax })
            }
            onClick={save}
          >
            {canEdit ? t('Save') : t('Request partner')}
          </Btn>
        </div>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 10 }}>
        <Field label={t('Country')} required>
          <Input
            value={f.country}
            maxLength={2}
            onChange={e => setF({ ...f, country: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label={t('Tax ID')} required={!f.noTax}>
          <Input value={f.tax} disabled={f.noTax} onChange={e => setF({ ...f, tax: e.target.value })} />
        </Field>
      </div>
      <div style={{ marginTop: 8 }}>
        <NoTaxId none={f.noTax} onChange={noTax => setF({ ...f, noTax, tax: noTax ? '' : f.tax })} />
      </div>
      <div style={{ fontSize: 12, color: found ? C.green : C.faint, margin: '6px 0 14px', lineHeight: 1.5 }}>
        {found
          ? t('Found on ByKONSOL: {name}. It will be linked, not duplicated.', { name: found.name })
          : t('If an organization with this tax ID already exists on ByKONSOL, it is linked instead of duplicated.')}
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        <Field label={t('Legal name')} required>
          <Input value={f.name} disabled={!!found} onChange={e => setF({ ...f, name: e.target.value })} />
        </Field>
        {!found && (
          <Field label={t('Local legal name')}>
            <Input value={f.local} onChange={e => setF({ ...f, local: e.target.value })} />
          </Field>
        )}
        <Field label={t('Roles')} required>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {roleTypes.map(r => (
              <Chip
                key={r.code}
                on={roles.includes(r.code)}
                color={ROLE_COLOR[r.code] || C.sec}
                onClick={() => setRoles(x => (x.includes(r.code) ? x.filter(y => y !== r.code) : [...x, r.code]))}
              >
                {roleLabel(r.code)}
                {r.portal_only ? ' · ' + t('Portal Team only') : ''}
              </Chip>
            ))}
          </div>
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label={t('Partner code')}>
            <Input
              value={f.code}
              placeholder={t('Leave empty to number it automatically.')}
              onChange={e => setF({ ...f, code: e.target.value })}
            />
          </Field>
          <Field label={t('Alias')}>
            <Input value={f.alias} onChange={e => setF({ ...f, alias: e.target.value })} />
          </Field>
        </div>
      </div>
    </Drawer>
  )
}

function ReviewList({ onClose, flash }: { onClose: () => void; flash: (m: string, ok?: boolean) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const t = useT()
  const [rows, setRows] = useState<
    { id: string; legacy_prt_code: string; name: string; country_code: string | null; reason: string }[]
  >([])
  const load = useCallback(() => {
    openReviewItems(supabase).then(({ data }) => setRows((data || []) as any[]))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  return (
    <Drawer
      open
      onClose={onClose}
      width={760}
      title={t('Review list')}
      kicker={t('Partners to check after the move to the new structure')}
    >
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>{t('Code')}</Th>
            <Th>{t('Name')}</Th>
            <Th>{t('Country')}</Th>
            <Th>{t('Reason')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{r.legacy_prt_code}</Td>
              <Td style={{ color: C.text }}>{r.name}</Td>
              <Td>{r.country_code}</Td>
              <Td style={{ fontSize: 12, color: C.sec }}>{r.reason}</Td>
              <Td>
                <Btn
                  small
                  variant="ghost"
                  color={C.green}
                  onClick={async () => {
                    const { error } = await setReviewStatus(supabase, r.id, 'done')
                    if (error) flash(errMsg(error), false)
                    else load()
                  }}
                >
                  {t('Mark checked')}
                </Btn>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </Drawer>
  )
}
