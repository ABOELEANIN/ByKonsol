'use client'
/**
 * Shared shipment: one record for every Portal Customer on the shipment.
 * Shows the companies on it and the common milestones. Each company's own steps and documents stay private
 * to that company: they are shown only on its own run of the shipment.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/infra/supabase/client'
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
  IN_PROGRESS: '#38BDF8',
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

export default function SharedShipmentCard({
  shipmentId,
  initial,
  isLogisticsManager,
}: {
  shipmentId: string
  initial: Shared
  isLogisticsManager: boolean
}) {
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
  const onRun = shipmentId === data.my_run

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

  const date = (s: string | null) => (s ? new Date(s).toLocaleDateString() : '')
  const others = data.parties.filter(p => p.organization_id !== data.my_company)

  return (
    <CollapseCard
      id={'shared-' + data.root}
      style={{ borderLeft: '3px solid #A855F7', padding: '18px 22px', marginBottom: 20 }}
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
            {data.milestones.length} common milestone{data.milestones.length === 1 ? '' : 's'}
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
          <div
            key={p.organization_id}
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
              {p.organization_id === data.my_company && (
                <span style={{ color: 'var(--byk-dim)', fontWeight: 400 }}> (your organization)</span>
              )}
            </span>
            <span
              style={{
                fontFamily: F,
                fontSize: 11,
                color: '#A855F7',
                border: '1px solid #A855F755',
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
                color: p.run_id ? statusColor[p.run_status || ''] || 'var(--byk-sub)' : 'var(--byk-dim)',
                minWidth: 110,
                textAlign: 'right',
              }}
            >
              {p.run_id ? p.run_status || 'RUNNING' : 'NOT STARTED'}
            </span>
          </div>
        ))}
      </div>

      {/* Common milestones */}
      <div style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-sub)', letterSpacing: '0.03em', marginBottom: 6 }}>
        COMMON MILESTONES
      </div>
      {data.milestones.length === 0 ? (
        <div style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-dim)', marginBottom: 14 }}>
          No milestones yet. Mark steps as milestones in each organization&apos;s process (Processes › Phases &amp;
          Steps › edit a step › Milestone).
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 14 }}>
          {data.milestones.map((m, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 0',
                borderBottom: i < data.milestones.length - 1 ? '1px solid var(--byk-border)' : 'none',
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
                  textAlign: 'right',
                }}
              >
                {m.status}
                {m.completed_at ? ` · ${date(m.completed_at)}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {iAmParty && !data.my_run && isLogisticsManager && (
          <>
            <span style={{ fontFamily: F, fontSize: 12, color: 'var(--byk-sub)' }}>
              Start your organization&apos;s process on this shipment:
            </span>
            <select
              value={mod}
              onChange={e => setMod(e.target.value)}
              style={{
                fontFamily: F,
                fontSize: 12,
                padding: '5px 8px',
                borderRadius: 6,
                border: '1px solid var(--byk-border)',
                background: 'var(--byk-surface)',
                color: 'var(--byk-text)',
              }}
            >
              <option value="FIN">FIN · Foreign Inbound</option>
              <option value="LIN">LIN · Local Inbound</option>
              <option value="FOU">FOU · Foreign Outbound</option>
              <option value="LOU">LOU · Local Outbound</option>
            </select>
            <button type="button" style={btn('#22C55E')} disabled={busy} onClick={join}>
              START OUR PROCESS
            </button>
          </>
        )}
        {data.my_run && !onRun && (
          <Link href={`/shipments/${data.my_run}`} style={{ ...btn('#38BDF8'), textDecoration: 'none' }}>
            OPEN OUR STEPS
          </Link>
        )}
        {isOwner && isLogisticsManager && candidates.length > 0 && (
          <>
            <select
              value={pick}
              onChange={e => setPick(e.target.value)}
              style={{
                fontFamily: F,
                fontSize: 12,
                padding: '5px 8px',
                borderRadius: 6,
                border: '1px solid var(--byk-border)',
                background: 'var(--byk-surface)',
                color: 'var(--byk-text)',
              }}
            >
              <option value="">Add a Portal Customer…</option>
              {candidates.map(c => (
                <option key={c.organization_id} value={c.organization_id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" style={btn('#A855F7')} disabled={busy || !pick} onClick={addParty}>
              ADD ORGANIZATION
            </button>
          </>
        )}
        {others.length === 0 && !isOwner && null}
      </div>
      {msg && (
        <div style={{ fontFamily: F, fontSize: 12, marginTop: 8, color: msg.ok ? '#22C55E' : '#FB7185' }}>{msg.t}</div>
      )}
    </CollapseCard>
  )
}
