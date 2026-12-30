'use client'
/**
 * Shared shipment: one record for every Portal Customer on the shipment.
 * Shows the companies on it and the common milestones. Each company's own steps and documents stay private
 * to that company: they are shown only on its own run of the shipment.
 */
import { plural } from '@/shared/lib/format'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/infra/supabase/client'
import { dayText } from '@/shared/lib/when'
import { addParty as addPartyRpc, getShared, joinShipment, partyCandidates } from '../data/sharing'
import { CollapseCard } from '@/shared/ui/Collapse'
import { rowsOf, unread } from '@/shared/lib/answers'

type Party = { organization_id: string; name: string; role: string; run_id: string | null; run_status: string | null }
type Milestone = {
  step: string
  company: string
  status: string
  started_at: string | null
  completed_at: string | null
  due_at: string | null
}
export type Shared = {
  root: string
  reference: string | null
  description: string | null
  status: string
  owner_id: string
  owner_name: string
  port_of_loading: string | null
  port_of_discharge: string | null
  incoterm: string | null
  due_at: string | null
  created_at: string
  my_company: string
  my_run: string | null
  parties: Party[]
  milestones: Milestone[]
}

const F = "'Poppins',sans-serif"
const statusColor: Record<string, string> = {
  PENDING: 'var(--byk-dim)',
  IN_PROGRESS: '#129AF1',
  WAITING_EXTERNAL: '#FBBF24',
  COMPLETED: '#22C55E',
  SKIPPED: 'var(--byk-sub)',
  BLOCKED: '#FB7185',
}
const roleLabel: Record<string, string> = {
  owner: 'OWNER',
  counterparty: 'COUNTERPARTY',
  consignee: 'CONSIGNEE',
  party: 'PARTY',
}
const btn = (color: string): React.CSSProperties => ({
  fontFamily: F,
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '0.03em',
  color,
  background: 'transparent',
  border: `1px solid ${color}`,
  borderRadius: 6,
  padding: '5px 12px',
  cursor: 'pointer',
})

const selS: React.CSSProperties = {
  fontFamily: F,
  fontSize: 12,
  padding: '5px 8px',
  borderRadius: 6,
  border: '1px solid var(--byk-border)',
  background: 'var(--byk-surface)',
  color: 'var(--byk-text)',
}

type Props = { shipmentId: string; initial: Shared; isLogisticsManager: boolean }
type Model = ReturnType<typeof useShared>

/** The shared shipment and what this organization may do with it: join it, or add another one as its owner. */
function useShared({ shipmentId, initial, isLogisticsManager }: Props) {
  const supabase = createClient()
  const router = useRouter()
  const [data, setData] = useState<Shared>(initial)
  const [candidates, setCandidates] = useState<{ organization_id: string; name: string }[]>([])
  const [pick, setPick] = useState('')
  const [mod, setMod] = useState('FIN')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null)

  const isOwner = data.owner_id === data.my_company
  const iAmParty = data.parties.some(p => p.organization_id === data.my_company)
  const canJoin = iAmParty && !data.my_run && isLogisticsManager
  const canAdd = isOwner && isLogisticsManager && candidates.length > 0

  const reload = async () => {
    const answer = await getShared(supabase, shipmentId)
    if (answer.data) setData(answer.data as Shared)
    else if (answer.error) setMsg({ t: unread(answer), ok: false })
  }
  useEffect(() => {
    if (!isOwner || !isLogisticsManager) return
    partyCandidates(supabase, data.root).then(answer => {
      if (answer.error) return setMsg({ t: unread(answer), ok: false })
      setCandidates(rowsOf<{ organization_id: string; name: string }>(answer.data))
    })
  }, [isOwner, isLogisticsManager, data.parties.length, supabase, data.root])

  const addParty = async () => {
    if (!pick) return
    setBusy(true)
    const { error } = await addPartyRpc(supabase, data.root, pick)
    setBusy(false)
    if (error) {
      setMsg({ t: error.message, ok: false })
      return
    }
    setPick('')
    setMsg({ t: 'Organization added to the shipment', ok: true })
    reload()
  }
  const join = async () => {
    setBusy(true)
    const { data: run, error } = await joinShipment(supabase, data.root, mod)
    setBusy(false)
    if (error) {
      setMsg({ t: error.message, ok: false })
      return
    }
    router.push(`/shipments/${run}`)
  }
  return { data, candidates, pick, setPick, mod, setMod, busy, msg, canJoin, canAdd, addParty, join }
}

function PartyRow({ p, mine }: { p: Party; mine: boolean }) {
  const [state, color] = p.run_id
    ? [p.run_status || 'RUNNING', statusColor[p.run_status || ''] || 'var(--byk-sub)']
    : ['NOT STARTED', 'var(--byk-dim)']
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '7px 10px',
        border: '1px solid var(--byk-border)',
        borderRadius: 8,
      }}
    >
      <span style={{ fontFamily: F, fontWeight: 600, fontSize: 13, color: 'var(--byk-text)', flex: 1 }}>
        {p.name}
        {mine && <span style={{ color: 'var(--byk-dim)', fontWeight: 400 }}> (your organization)</span>}
      </span>
      <span
        style={{
          fontFamily: F,
          fontSize: 11,
          color: '#8844F5',
          border: '1px solid #8844F555',
          borderRadius: 4,
          padding: '1px 6px',
        }}
      >
        {roleLabel[p.role] || p.role}
      </span>
      <span
        style={{
          fontFamily: F,
          fontSize: 12,
          color,
          minWidth: 110,
          textAlign: 'end',
        }}
      >
        {state}
      </span>
    </div>
  )
}

function MilestoneRow({ m, last }: { m: Milestone; last: boolean }) {
  const done = m.completed_at && dayText(m.completed_at)
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '6px 0',
        borderBottom: last ? 'none' : '1px solid var(--byk-border)',
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: statusColor[m.status] || 'var(--byk-dim)',
          flexShrink: 0,
        }}
      />
      <span style={{ fontFamily: F, fontSize: 13, color: 'var(--byk-text)', flex: 1 }}>{m.step}</span>
      <span style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-dim)' }}>{m.company}</span>
      <span
        style={{
          fontFamily: F,
          fontSize: 12,
          color: statusColor[m.status] || 'var(--byk-sub)',
          minWidth: 96,
          textAlign: 'end',
        }}
      >
        {m.status}
        {done ? ` · ${done}` : ''}
      </span>
    </div>
  )
}
function Milestones({ list }: { list: Milestone[] }) {
  if (!list.length)
    return (
      <div style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-dim)', marginBottom: 14 }}>
        No milestones yet. Mark steps as milestones in each organization&apos;s process (Processes › Phases &amp; Steps
        › edit a step › Milestone).
      </div>
    )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 14 }}>
      {list.map((m, i) => (
        <MilestoneRow key={i} m={m} last={i === list.length - 1} />
      ))}
    </div>
  )
}

function Join({ m: { mod, setMod, busy, join } }: { m: Model }) {
  return (
    <>
      <span style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-sub)' }}>
        Start your organization&apos;s process on this shipment:
      </span>
      <select value={mod} onChange={e => setMod(e.target.value)} style={selS}>
        <option value="FIN">FIN · Foreign Inbound</option>
        <option value="LIN">LIN · Local Inbound</option>
        <option value="FOU">FOU · Foreign Outbound</option>
        <option value="LOU">LOU · Local Outbound</option>
      </select>
      <button type="button" style={btn('#22C55E')} disabled={busy} onClick={join}>
        START OUR PROCESS
      </button>
    </>
  )
}
function AddParty({ m: { pick, setPick, busy, candidates, addParty } }: { m: Model }) {
  return (
    <>
      <select value={pick} onChange={e => setPick(e.target.value)} style={selS}>
        <option value="">Add a Portal Customer…</option>
        {candidates.map(c => (
          <option key={c.organization_id} value={c.organization_id}>
            {c.name}
          </option>
        ))}
      </select>
      <button type="button" style={btn('#8844F5')} disabled={busy || !pick} onClick={addParty}>
        ADD ORGANIZATION
      </button>
    </>
  )
}

export default function SharedShipmentCard(p: Props) {
  const m = useShared(p)
  const { data, msg, canJoin, canAdd } = m
  const onRun = p.shipmentId === data.my_run
  return (
    <CollapseCard
      id={'shared-' + data.root}
      style={{ borderInlineStart: '3px solid #8844F5', padding: '18px 22px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 12 }}
      header={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            style={{ fontFamily: F, fontWeight: 700, fontSize: 13, color: 'var(--byk-text)', letterSpacing: '0.03em' }}
          >
            SHARED SHIPMENT
          </span>
          <span style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-dim)' }}>
            {data.parties.length} {data.parties.length === 1 ? 'organization' : 'organizations'} ·{' '}
            {plural(data.milestones.length, 'common milestone')}
          </span>
        </div>
      }
    >
      <div style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-dim)', marginBottom: 12, lineHeight: 1.5 }}>
        Every organization on this shipment sees the organizations and the common milestones below. Each
        organization&apos;s own steps and documents stay private to that organization.
      </div>

      {/* Companies */}
      <div style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-sub)', letterSpacing: '0.03em', marginBottom: 6 }}>
        ORGANIZATIONS
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
        {data.parties.map(p => (
          <PartyRow key={p.organization_id} p={p} mine={p.organization_id === data.my_company} />
        ))}
      </div>

      {/* Common milestones */}
      <div style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-sub)', letterSpacing: '0.03em', marginBottom: 6 }}>
        COMMON MILESTONES
      </div>
      <Milestones list={data.milestones} />

      {/* Actions */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {canJoin && <Join m={m} />}
        {data.my_run && !onRun && (
          <Link href={`/shipments/${data.my_run}`} style={{ ...btn('#129AF1'), textDecoration: 'none' }}>
            OPEN OUR STEPS
          </Link>
        )}
        {canAdd && <AddParty m={m} />}
      </div>
      {msg && (
        <div style={{ fontFamily: F, fontSize: 12, marginTop: 8, color: msg.ok ? '#22C55E' : '#FB7185' }}>{msg.t}</div>
      )}
    </CollapseCard>
  )
}
