'use client'

import { useMemo, useCallback, useState, useRef, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT, useLocale } from '@/infra/i18n/client'
import {
  useToast,
  errMsg,
  PageHeader,
  Btn,
  C,
  Input,
  Panel,
  Empty,
  Th,
  Td,
  mono,
  Badge,
  Drawer,
  Field,
} from '@/shared/ui/kit'
import { listRoleTypes, tenantIds, openReviewItems } from '../data/reads'
import { companyMap } from '@/infra/session/companies'
import { pv2Counts, pv2List, orgLookupByIdentifier, pv2SavePartner } from '../data/partners'
import { taxAnswered } from '@/shared/lib/taxId'
import { NoTaxId } from '@/shared/ui/NoTaxId'
import { rowsOf } from '@/shared/lib/answers'
import { setReviewStatus } from '../data/tables'
import { ROLE_LABEL, PAGE, select, Chip, ROLE_COLOR, meta } from './partnersShared'
import type { RoleType, Counts, ListRow } from './partnersShared'
import { PartnerDrawer } from './PartnerDrawer'
import { useOrgTypes, OrgTypeSelect } from '@/features/company/orgTypes'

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
  const [orgType, setOrgType] = useState('')
  const { types, nameOf } = useOrgTypes()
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
    pv2Counts(supabase, { p_tenant: tenant, p_role: role || null, p_type: orgType || null }).then(({ data }) => {
      const c = data as Counts
      setCounts(c)
      setCountry(cur => (cur && !(c?.countries || []).some(x => x.code === cur) ? '' : cur))
    })
  }, [supabase, tenant, role, orgType])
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
        p_type: orgType || null,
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
    [supabase, tenant, role, country, q, orgType, flash],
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
        title={t('External Organizations')}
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
            <Btn onClick={() => setAdding(true)}>
              {canEdit ? t('Add external organization') : t('Request external organization')}
            </Btn>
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
        <ListFilters counts={counts} cname={cname} {...{ country, setCountry, orgType, setOrgType, types }} />
      </div>

      <Panel>
        {shown.length === 0 ? (
          <Empty>{loading ? t('Loading…') : t('No external organizations match')}</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>{t('Code')}</Th>
                  <Th>{t('Name')}</Th>
                  <Th>{t('Country')}</Th>
                  <Th>{t('Organization type')}</Th>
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
                    <Td style={{ color: C.sec }}>{nameOf(r.org_type)}</Td>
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
                        {/* An external organization that was upgraded is a Portal Client. */}
                        {r.is_tenant && <Badge color={C.blue}>{t('Portal Client')}</Badge>}
                        {r.connection === 'accepted' && <Badge color={C.green}>{t('Connected')}</Badge>}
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

/** Country and organization type, each with its number of organizations. */
function ListFilters({
  counts,
  cname,
  country,
  setCountry,
  orgType,
  setOrgType,
  types,
}: {
  counts: Counts | null
  cname: (c: string | null) => string
  country: string
  setCountry: (c: string) => void
  orgType: string
  setOrgType: (c: string) => void
  types: { code: string; name: string }[]
}) {
  const t = useT()
  const n = counts?.types || {}
  return (
    <>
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
      <select
        aria-label={t('Organization type')}
        value={orgType}
        onChange={e => setOrgType(e.target.value)}
        style={select}
      >
        <option value="">{t('All organization types')}</option>
        {[...types, { code: 'NONE', name: t('No type yet') }].map(x => (
          <option key={x.code} value={x.code}>
            {x.name} · {n[x.code] || 0}
          </option>
        ))}
      </select>
    </>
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
  const [f, setF] = useState({
    name: '',
    local: '',
    country: 'EG',
    tax: '',
    noTax: false,
    code: '',
    alias: '',
    type: '',
  })
  const { types } = useOrgTypes()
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
      const hit = rowsOf<NonNullable<typeof found>>(data)[0]
      if (hit) {
        setFound(hit)
        setF(x => (x.name ? x : { ...x, name: hit.name })) // a name typed meanwhile stays
      }
    }, 400)
    return () => clearTimeout(h)
  }, [f.tax, f.country, supabase])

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
        org_type: found ? null : f.type || null,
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
      title={canEdit ? t('Add external organization') : t('Request external organization')}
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
            {canEdit ? t('Save') : t('Request external organization')}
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
        {!found && (
          <Field label={t('Organization type')}>
            <OrgTypeSelect value={f.type} onChange={type => setF({ ...f, type })} types={types} />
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
          <Field label={t('External organization code')}>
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
    openReviewItems(supabase).then(({ data }) => setRows(rowsOf<(typeof rows)[number]>(data)))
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
      kicker={t('External organizations to check after the move to the new structure')}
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
