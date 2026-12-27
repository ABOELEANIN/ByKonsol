'use client'
// LD/LM Management: one page for the Logistics Manager of each company and the Logistics Directors.
// Super Admin: every Portal Customer + the Directors list. Portal Admin: every Portal Customer's Logistics Manager.
// Logistics Director: the Logistics Manager of each of his companies (or himself). The database checks every call.
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { directorDelegate, directorPeople, directorTakeLm, lmldOverview, setLogisticsManager } from '../data/director'
import { Btn, C, exo, mono, errMsg } from '@/shared/ui/kit'
import { DirectorsAdmin } from './DirectorsAdmin'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { NoAnswer } from '@/shared/ui/NoAnswer'

const GOLD = '#EAB308'
const GREEN = '#22C55E'
type P = { id: string; full_name: string; username?: string | null; director?: boolean }
type Row = {
  id: string
  name: string
  managers: P[]
  director_lm: P[]
  directors: P[]
  i_am_lm: boolean
  lm_approves: string | null
}
type Person = { id: string; full_name: string; username: string | null; portal_role: string | null; is_active: boolean }
const lab: CSSProperties = {
  fontFamily: "'Poppins',sans-serif",
  fontSize: 11,
  letterSpacing: '0.08em',
  color: C.sec,
  textTransform: 'uppercase',
}
const card: CSSProperties = { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }
const th: CSSProperties = {
  ...lab,
  textAlign: 'start',
  padding: '8px 10px',
  borderBottom: `1px solid ${C.border}`,
  whiteSpace: 'nowrap',
}
const td: CSSProperties = {
  fontFamily: exo,
  fontSize: 13,
  color: C.text,
  padding: '8px 10px',
  borderBottom: `1px solid ${C.border}`,
  verticalAlign: 'top',
}
const selS: CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
}

const who = (p: P) => (
  <div key={p.id} style={{ display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' }}>
    <span>{p.full_name}</span>
    {p.username && <span style={{ fontFamily: mono, fontSize: 11, color: C.sec }}>{p.username}</span>}
    {p.director && <span style={{ ...lab, fontSize: 10, color: GOLD }}>LD</span>}
  </div>
)

type Seat = { co: string; mode: 'assign' | 'me'; people: Person[]; user: string }
type Setter = (pick: Seat | null) => void
type RowProps = {
  r: Row
  view: string
  pick: Seat | null
  setPick: Setter
  busy: boolean
  confirm: () => void
  openAssign: (co: string) => void
  takeSeat: (co: string) => void
  delegate: (co: string, on: boolean) => void
}
/** Choosing the new Logistics Manager of one organization */
function Picking({
  pick,
  setPick,
  busy,
  confirm,
}: {
  pick: Seat
  setPick: Setter
  busy: boolean
  confirm: () => void
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {pick.mode === 'assign' && (
        <select
          aria-label="Choose a person"
          value={pick.user}
          onChange={e => setPick({ ...pick, user: e.target.value })}
          style={selS}
        >
          <option value="">Choose a person</option>
          {pick.people.map(p => (
            <option key={p.id} value={p.id}>
              {p.full_name}
              {p.username ? ` (${p.username})` : ''}
            </option>
          ))}
        </select>
      )}
      {pick.mode === 'assign' && pick.people.length === 0 && (
        <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>
          This organization has no other active people yet. Add them in Users &amp; Logins.
        </span>
      )}
      <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>
        The current Logistics Manager becomes an internal user, and what they own moves to the new one.
      </span>
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn small color={GREEN} disabled={busy || (pick.mode === 'assign' && !pick.user)} onClick={confirm}>
          CONFIRM
        </Btn>
        <Btn small variant="ghost" color={C.sec} onClick={() => setPick(null)}>
          CANCEL
        </Btn>
      </div>
    </div>
  )
}
const Change = ({ r, view, busy, openAssign, takeSeat, label }: RowProps & { label: string }) => (
  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
    <Btn small variant="ghost" color={GREEN} disabled={busy} onClick={() => openAssign(r.id)}>
      {label}
    </Btn>
    {view === 'director' && !r.i_am_lm && (
      <Btn small variant="ghost" color={GOLD} disabled={busy} onClick={() => takeSeat(r.id)}>
        MAKE ME ITS LOGISTICS MANAGER
      </Btn>
    )}
  </div>
)
/** Who approves: the Logistics Director where there is one, unless the Director delegated it (docs/adr/0049) */
function Approver({ r, busy, delegate }: RowProps) {
  if (!r.directors?.length) return <span>Logistics Manager</span>
  const on = !!r.lm_approves
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
      <span>{on ? 'Delegated to the Logistics Manager' : 'Logistics Director'}</span>
      <Btn small variant="ghost" color={GOLD} disabled={busy} onClick={() => delegate(r.id, !on)}>
        {on ? 'TAKE THE APPROVALS BACK' : 'DELEGATE THE APPROVALS TO THE LM'}
      </Btn>
    </div>
  )
}
function CompanyRow(p: RowProps) {
  const { r, pick, setPick, busy, confirm } = p
  const lms = [...(r.managers || []), ...(r.director_lm || [])]
  return (
    <tr>
      <td className="byk-st-title" style={{ ...td, fontWeight: 700 }}>
        {r.name}
      </td>
      <td style={td}>
        <div className="byk-st-lab" style={{ ...lab, display: 'none' }}>
          LOGISTICS MANAGER
        </div>
        {lms.length ? lms.map(who) : <span style={{ color: C.red }}>No Logistics Manager</span>}
        {r.i_am_lm && <div style={{ ...lab, color: GOLD, marginTop: 4 }}>YOU ARE ITS LOGISTICS MANAGER</div>}
      </td>
      <td style={td}>
        <div className="byk-st-lab" style={{ ...lab, display: 'none' }}>
          LOGISTICS DIRECTORS
        </div>
        {(r.directors || []).length ? r.directors.map(who) : <span style={{ color: C.faint }}>—</span>}
      </td>
      <td style={td}>
        <div className="byk-st-lab" style={{ ...lab, display: 'none' }}>
          APPROVALS
        </div>
        <Approver {...p} />
      </td>
      <td className="byk-st-actions" style={{ ...td, minWidth: 280 }}>
        {pick?.co === r.id ? (
          <Picking pick={pick} setPick={setPick} busy={busy} confirm={confirm} />
        ) : (
          <Change {...p} label={lms.length ? 'CHANGE LM' : 'SET LM'} />
        )}
      </td>
    </tr>
  )
}

export default function LmLdClient({ view }: { view: 'super' | 'admin' | 'director' }) {
  const [supabase] = useState(() => createClient())
  const [rows, setRows] = useState<Row[] | null>(null)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState<Seat | null>(null)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(() => {
    lmldOverview(supabase).then(answer => {
      setWhy(unread(answer))
      if (!answer.error) setRows((answer.data || []) as Row[])
    })
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function openAssign(co: string) {
    setMsg('')
    setOk('')
    const current = latest()
    const { data, error } = await directorPeople(supabase, { p_company: co })
    if (!current()) return
    if (error) {
      setMsg(errMsg(error))
      return
    }
    const people = ((data || []) as Person[]).filter(
      p =>
        p.is_active &&
        !['logistics_manager', 'logistics_director', 'super_admin', 'portal_admin'].includes(p.portal_role || ''),
    )
    setPick({ co, mode: 'assign', people, user: '' })
  }
  async function confirm() {
    if (!pick) return
    setBusy(true)
    setMsg('')
    setOk('')
    const { error } =
      pick.mode === 'me'
        ? await directorTakeLm(supabase, { p_company: pick.co })
        : await setLogisticsManager(supabase, { p_company: pick.co, p_user: pick.user })
    setBusy(false)
    if (error) {
      setMsg(errMsg(error))
      return
    }
    setPick(null)
    setOk('Logistics Manager set')
    load()
  }
  async function delegate(co: string, on: boolean) {
    setBusy(true)
    setMsg('')
    setOk('')
    const { data, error } = await directorDelegate(supabase, { p_company: co, p_on: on })
    setBusy(false)
    if (error) return setMsg(errMsg(error))
    setRows(data as Row[])
    setOk(on ? 'The Logistics Manager approves now' : 'The Logistics Director approves again')
  }
  const takeSeat = (co: string) => {
    setMsg('')
    setOk('')
    latest()
    setPick({ co, mode: 'me', people: [], user: '' })
  }

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1200 }}>
      <div>
        <div style={{ ...lab, color: GOLD }}>{view === 'director' ? 'DIRECTOR' : 'PLATFORM'}</div>
        <div style={{ fontFamily: exo, fontSize: 22, fontWeight: 700, color: C.text, marginTop: 4 }}>
          LD/LM Management
        </div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6, maxWidth: 860 }}>
          <span>LM = Logistics Manager of one organization. LD = Logistics Director over several organizations.</span>{' '}
          <span>
            Approvals go to the Logistics Manager. Where there is a Logistics Director they go to the Director, who can
            delegate them here.
          </span>{' '}
          {view === 'director' ? (
            <span>Choose the Logistics Manager of each of your organizations, or take the seat yourself.</span>
          ) : (
            <span>Choose the Logistics Manager of each Portal Customer organization here.</span>
          )}{' '}
          {view === 'super' && (
            <span>Below, make Logistics Directors and tick the organizations each one directs.</span>
          )}
        </div>
      </div>
      {msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{msg}</div>}
      {ok && <div style={{ fontFamily: exo, fontSize: 13, color: GREEN }}>{ok}</div>}

      <div style={card}>
        <div style={{ ...lab, color: GREEN, marginBottom: 10 }}>LOGISTICS MANAGERS</div>
        <NoAnswer why={why} again={load} />
        {!rows ? (
          !why && <div style={lab}>LOADING…</div>
        ) : rows.length === 0 ? (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
            No organizations are linked to you yet. Ask the Portal Super Admin to add your organizations.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="byk-stack-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>ORGANIZATION</th>
                  <th style={th}>LOGISTICS MANAGER</th>
                  <th style={th}>LOGISTICS DIRECTORS</th>
                  <th style={th}>APPROVALS</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <CompanyRow
                    key={r.id}
                    {...{ r, view, pick, setPick, busy, confirm, openAssign, takeSeat, delegate }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {view === 'super' && <DirectorsAdmin embedded onChange={load} />}
    </div>
  )
}
