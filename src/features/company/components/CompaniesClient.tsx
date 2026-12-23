'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import CompanyPeople from './CompanyPeople'
import { UpgradeRequests } from '@/features/access'
import { NewRegistrations } from '@/features/signup'
import CompanyDepartments from './CompanyDepartments'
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
  Select,
  errMsg,
  exo,
  mono,
  orb,
  useToast,
} from '@/shared/ui/kit'
import { orgTypeLabel } from '@/shared/lib/orgType'
import { companyRows } from '@/infra/session/companies'
import { companyCreate, makePortalCompany, portalCompanyCandidates } from '../data/structure'
import { allDepartments, allOpenInvites, allUsers } from '../data/reads'
import { orgTypeSet } from '../data/orgTypes'
import { OrgTypeEditor, OrgTypeSelect, useOrgTypes } from './OrgTypes'

type Role = 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'
interface Company {
  id: string
  name: string
  tax_id: string
  country_code: string | null
  company_type: 'client' | 'stakeholder'
  is_active: boolean
}
interface UserRow {
  id: string
  tenant_id: string
  full_name: string
  portal_role: Role | null
  is_active: boolean
}
interface InviteRow {
  id: string
  company_id: string
  full_name: string
  portal_role: Role
}
interface DeptRow {
  id: string
  company_id: string
}

const becameText = (r: { name: string; type: string }) =>
  `${r.name} is now ${r.type === 'client' ? 'a portal client' : 'an external organization'}`

function ManagerOf({ lm }: { lm: { name: string; pending: boolean } | null }) {
  return (
    <div style={{ textAlign: 'right' }}>
      <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em' }}>LOGISTICS MANAGER</div>
      <div style={{ fontFamily: exo, fontSize: 14, color: lm ? C.green : C.amber, fontWeight: 600 }}>
        {lm ? lm.name : 'Not assigned'}
      </div>
      {lm?.pending && <div style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>AWAITING LOGIN</div>}
    </div>
  )
}

export default function CompaniesClient({ viewerId, viewerRole }: { viewerId: string; viewerRole: Role | null }) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const { types } = useOrgTypes()
  const [companies, setCompanies] = useState<Company[]>([])
  const [users, setUsers] = useState<UserRow[]>([])
  const [invites, setInvites] = useState<InviteRow[]>([])
  const [depts, setDepts] = useState<DeptRow[]>([])
  const [peopleRev, setPeopleRev] = useState(0)
  const [filter, setFilter] = useState<'all' | 'client' | 'stakeholder'>('all')
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<Record<string, string>>({ company_type: 'client', country_code: 'EG' })
  const [busy, setBusy] = useState(false)
  // Make a partner record (or a partner account) a portal company
  type Cand = {
    id: string
    name: string
    tax_id: string
    country: string | null
    account_type: 'none' | 'partner'
    temporary: boolean
    listed_by: number
  }
  const [making, setMaking] = useState(false)
  const [mq, setMq] = useState('')
  const [cands, setCands] = useState<Cand[]>([])
  const [pick, setPick] = useState<Cand | null>(null)
  const [mtype, setMtype] = useState<'client' | 'partner'>('client')

  const load = useCallback(async () => {
    const [c, u, i, d] = await Promise.all([
      // ByKonsol first, then the clients, then the partners, each A to Z. The data API returns 1,000 rows at most, so the
      // clients come before the thousands of partners. A column in .order() must also be in .select().
      companyRows(supabase)
        .select('id,name,tax_id,country_code,company_type,is_active,is_platform')
        .neq('account_type', 'none')
        .order('is_platform', { ascending: false })
        .order('company_type')
        .order('name', { ascending: true }),
      allUsers(supabase),
      allOpenInvites(supabase),
      allDepartments(supabase),
    ])
    setCompanies((c.data || []) as Company[])
    setUsers((u.data || []) as UserRow[])
    setInvites((i.data || []) as InviteRow[])
    setDepts((d.data || []) as DeptRow[])
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  // Deep link from search or Users & Logins: /platform/organizations?company=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('company')
    if (id) setSelected(id)
  }, [])

  const shown = useMemo(
    () =>
      companies.filter(
        c =>
          (filter === 'all' || c.company_type === filter) &&
          (!q || c.name.toLowerCase().includes(q.toLowerCase()) || c.tax_id.includes(q)),
      ),
    [companies, filter, q],
  )
  const sel = companies.find(c => c.id === selected) || null

  const lmOf = (cid: string) => {
    const u = users.find(x => x.tenant_id === cid && x.portal_role === 'logistics_manager' && x.is_active)
    if (u) return { name: u.full_name, pending: false }
    const i = invites.find(x => x.company_id === cid && x.portal_role === 'logistics_manager')
    return i ? { name: i.full_name, pending: true } : null
  }

  useEffect(() => {
    if (!making) return
    const term = mq.trim()
    if (term.length < 2) {
      setCands([])
      return
    }
    const t = setTimeout(async () => {
      const { data } = await portalCompanyCandidates(supabase, { p_q: term })
      setCands((data || []) as Cand[])
    }, 250)
    return () => clearTimeout(t)
  }, [mq, making, supabase])

  function openMake(c?: Cand) {
    setMq(c ? c.name : '')
    setCands(c ? [c] : [])
    setPick(c || null)
    setMtype('client')
    setMaking(true)
  }

  async function makePortal() {
    if (!pick) return
    setBusy(true)
    const { data, error } = await makePortalCompany(supabase, {
      p_company: pick.id,
      p_type: pick.account_type === 'partner' ? 'client' : mtype,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const r = data as { name: string; type: string; departments: number; connection_requests: number }
    const parts = [becameText(r), `${r.departments} departments`]
    if (r.connection_requests)
      parts.push(`${r.connection_requests} connection request${r.connection_requests === 1 ? '' : 's'} sent`)
    flash(parts.join(' · '))
    setMaking(false)
    setPick(null)
    await load()
    setSelected(pick.id)
  }

  async function createCompany() {
    setBusy(true)
    const { data: newId, error } = await companyCreate(supabase, {
      p_name: form.name?.trim(),
      p_tax: form.tax_id?.trim(),
      p_country: form.country_code || 'EG',
      p_type: form.company_type === 'client' ? 'client' : 'partner',
    })
    setBusy(false)
    if (error) {
      flash(
        error.code === '23505' || error.message.includes('already exists')
          ? 'An organization with this Tax ID already exists'
          : errMsg(error),
        false,
      )
      return
    }
    const typed = form.org_type ? await orgTypeSet(supabase, { p_company: newId, p_type: form.org_type }) : null
    flash(typed?.error ? errMsg(typed.error) : 'Organization created', !typed?.error)
    setCreating(false)
    setForm({ company_type: 'client', country_code: 'EG' })
    load()
  }

  return (
    <div style={{ padding: '24px 32px' }}>
      <PageHeader
        kicker="PLATFORM"
        title="ORGANIZATIONS"
        sub={`${companies.filter(c => c.company_type === 'client').length} CLIENTS · ${companies.filter(c => c.company_type === 'stakeholder').length} EXTERNAL ORGANIZATIONS`}
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn variant="ghost" color={C.indigo} onClick={() => openMake()}>
              FROM AN EXTERNAL ORGANIZATION
            </Btn>
            <Btn onClick={() => setCreating(true)}>+ NEW ORGANIZATION</Btn>
          </div>
        }
      />
      {viewerRole === 'super_admin' && <NewRegistrations onChanged={() => load()} />}
      <UpgradeRequests onChanged={() => load()} />

      <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 16, alignItems: 'start' }}>
        <Panel>
          <div
            style={{
              padding: 12,
              borderBottom: `1px solid ${C.border}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name or Tax ID…" />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(['all', 'client', 'stakeholder'] as const).map(f => (
                <Btn
                  key={f}
                  small
                  variant={filter === f ? 'solid' : 'ghost'}
                  color={C.indigo}
                  onClick={() => setFilter(f)}
                >
                  {orgTypeLabel(f)}
                </Btn>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <Empty>NO ORGANIZATIONS</Empty>
          ) : (
            shown.map(c => {
              const lm = lmOf(c.id)
              const active = c.id === selected
              return (
                <button
                  key={c.id}
                  onClick={() => setSelected(c.id)}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '12px 14px',
                    cursor: 'pointer',
                    background: active ? 'rgba(99,102,241,0.08)' : 'transparent',
                    border: 'none',
                    borderLeft: `2px solid ${active ? C.indigo : 'transparent'}`,
                    borderBottom: `1px solid ${C.border}`,
                  }}
                >
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                    <Badge color={c.company_type === 'client' ? C.green : C.orange}>
                      {orgTypeLabel(c.company_type)}
                    </Badge>
                    <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{c.tax_id}</span>
                  </div>
                  <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: active ? C.text : C.sec }}>
                    {c.name}
                  </div>
                  <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 3 }}>
                    {users.filter(u => u.tenant_id === c.id).length} USERS ·{' '}
                    {depts.filter(d => d.company_id === c.id).length} DEPTS
                    {c.company_type === 'client' && (
                      <>
                        {' '}
                        · LM:{' '}
                        {lm ? (
                          `${lm.name}${lm.pending ? ' (no login yet)' : ''}`
                        ) : (
                          <span style={{ color: C.amber }}>NONE</span>
                        )}
                      </>
                    )}
                  </div>
                </button>
              )
            })
          )}
        </Panel>

        <div>
          {!sel ? (
            <Panel>
              <Empty>SELECT AN ORGANIZATION TO MANAGE ITS DEPARTMENTS, PEOPLE AND LOGINS</Empty>
            </Panel>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Panel>
                <div style={{ padding: '16px 20px', display: 'flex', gap: 24, alignItems: 'center' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: orb, fontWeight: 700, fontSize: 16, color: C.text }}>
                      {sel.name.toUpperCase()}
                    </div>
                    <div
                      style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 4, letterSpacing: '0.03em' }}
                    >
                      TAX ID {sel.tax_id} · {sel.country_code || '—'} · {orgTypeLabel(sel.company_type)}
                    </div>
                  </div>
                  {/* In the same row as the name: a second row would be folded away behind EXPAND */}
                  <OrgTypeEditor companyId={sel.id} flash={flash} />
                  {sel.company_type === 'stakeholder' && (
                    <Btn
                      small
                      color={C.green}
                      onClick={() =>
                        openMake({
                          id: sel.id,
                          name: sel.name,
                          tax_id: sel.tax_id,
                          country: sel.country_code,
                          account_type: 'partner',
                          temporary: false,
                          listed_by: 0,
                        })
                      }
                    >
                      UPGRADE TO CLIENT
                    </Btn>
                  )}
                  {sel.company_type === 'client' && <ManagerOf lm={lmOf(sel.id)} />}
                </div>
              </Panel>
              <CompanyDepartments
                key={'d' + sel.id}
                companyId={sel.id}
                companyName={sel.name}
                isSuperAdmin={viewerRole === 'super_admin'}
                onChanged={() => {
                  load()
                  setPeopleRev(r => r + 1)
                }}
              />
              <CompanyPeople
                key={sel.id + ':' + peopleRev}
                companyId={sel.id}
                companyType={sel.company_type}
                viewerRole={viewerRole}
                viewerId={viewerId}
              />
            </div>
          )}
        </div>
      </div>

      <Drawer
        open={creating}
        onClose={() => setCreating(false)}
        kicker="PLATFORM"
        title="NEW ORGANIZATION"
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setCreating(false)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || !form.name || !form.tax_id} onClick={createCompany}>
              {busy ? 'SAVING…' : 'CREATE'}
            </Btn>
          </>
        }
      >
        <Field label="ORGANIZATION NAME" required>
          <Input value={form.name || ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
        </Field>
        <Field label="TAX ID" required>
          <Input
            value={form.tax_id || ''}
            onChange={e => setForm(f => ({ ...f, tax_id: e.target.value }))}
            placeholder="000-000-000"
          />
        </Field>
        <Field label="TYPE" required>
          <Select
            value={form.company_type}
            onChange={v => setForm(f => ({ ...f, company_type: v }))}
            options={[
              { value: 'client', label: 'Client — has a logistics manager and processes' },
              { value: 'stakeholder', label: 'External organization — receives step assignments' },
            ]}
          />
        </Field>
        <Field label="ORGANIZATION TYPE">
          <OrgTypeSelect
            value={form.org_type || ''}
            onChange={v => setForm(f => ({ ...f, org_type: v }))}
            types={types}
          />
        </Field>
        <Field label="COUNTRY (ISO-2)">
          <Input
            value={form.country_code || ''}
            maxLength={2}
            onChange={e => setForm(f => ({ ...f, country_code: e.target.value.toUpperCase() }))}
          />
        </Field>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
          AFTER CREATING, OPEN THE ORGANIZATION AND ADD ITS LOGISTICS MANAGER (CLIENT) OR EXTERNAL ADMIN WITH A LOGIN.
          EXTERNAL ORGANIZATIONS GET A DEFAULT “SALES” DEPARTMENT AUTOMATICALLY.
        </div>
      </Drawer>
      <Drawer
        open={making}
        onClose={() => setMaking(false)}
        kicker="PLATFORM"
        title={pick?.account_type === 'partner' ? 'UPGRADE TO CLIENT' : 'MAKE A PORTAL ORGANIZATION'}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setMaking(false)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || !pick || pick.temporary} onClick={makePortal}>
              {busy
                ? 'SAVING…'
                : pick?.account_type === 'partner' || mtype === 'client'
                  ? 'MAKE PORTAL CLIENT'
                  : 'MAKE EXTERNAL ORGANIZATION'}
            </Btn>
          </>
        }
      >
        {pick?.account_type !== 'partner' && (
          <Field label="FIND THE EXTERNAL ORGANIZATION">
            <Input
              autoFocus
              value={mq}
              onChange={e => {
                setMq(e.target.value)
                setPick(null)
              }}
              placeholder="Name or Tax ID, at least 2 characters"
            />
          </Field>
        )}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            border: `1px solid ${C.border}`,
            borderRadius: 4,
            maxHeight: 280,
            overflowY: 'auto',
          }}
        >
          {cands.length === 0 ? (
            <div style={{ padding: 14, fontFamily: exo, fontSize: 13, color: C.muted }}>
              {mq.trim().length < 2
                ? 'Type a name or Tax ID to find an external organization.'
                : 'No external organization matches. Use + NEW ORGANIZATION for an organization that is not in any list yet.'}
            </div>
          ) : (
            cands.map(c => {
              const on = pick?.id === c.id
              return (
                <button
                  key={c.id}
                  onClick={() => setPick(c)}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    cursor: 'pointer',
                    border: 'none',
                    borderBottom: `1px solid ${C.border}`,
                    background: on ? 'rgba(99,102,241,0.10)' : 'transparent',
                    borderLeft: `2px solid ${on ? C.indigo : 'transparent'}`,
                  }}
                >
                  <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: on ? C.text : C.sec }}>
                    {c.name}
                  </div>
                  <div style={{ fontFamily: mono, fontSize: 12, color: c.temporary ? C.amber : C.muted, marginTop: 3 }}>
                    {c.tax_id} · {c.country || '—'} ·{' '}
                    {c.account_type === 'partner'
                      ? 'EXTERNAL ORGANIZATION'
                      : `LISTED AS EXTERNAL ORGANIZATION BY ${c.listed_by} ${c.listed_by === 1 ? 'ORGANIZATION' : 'ORGANIZATIONS'}`}
                    {c.temporary && ' · TEMPORARY TAX ID'}
                  </div>
                </button>
              )
            })
          )}
        </div>
        {pick && pick.account_type === 'none' && (
          <Field label="IT BECOMES" required>
            <Select
              value={mtype}
              onChange={v => setMtype(v as 'client' | 'partner')}
              options={[
                { value: 'client', label: 'Client — its own Logistics Manager, processes and orders' },
                { value: 'partner', label: 'External organization — receives step assignments' },
              ]}
            />
          </Field>
        )}
        {pick?.temporary && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.amber, lineHeight: 1.6 }}>
            This organization has a temporary Tax ID. Verify its real Tax ID in the External Organizations list first.
          </div>
        )}
        {pick && !pick.temporary && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.7 }}>
            {pick.name} keeps its ID, so every order, shipment and Master Data link that already points to it stays in
            place. It gets its default departments
            {(pick.account_type === 'partner' || mtype === 'client') && pick.listed_by > 0
              ? `, and the ${pick.listed_by === 1 ? 'client that lists' : `${pick.listed_by} clients that list`} it as an external organization get${pick.listed_by === 1 ? 's' : ''} a connection request it can accept or decline`
              : ''}
            . Then add its {pick.account_type === 'partner' || mtype === 'client' ? 'Logistics Manager' : 'admin'}{' '}
            below.
          </div>
        )}
      </Drawer>
      {node}
    </div>
  )
}
