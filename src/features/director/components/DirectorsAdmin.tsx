'use client'

import { useState, useCallback, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { directorList, directorPeople, directorMake, directorTakeLm, directorSetCompanies } from '../data/director'
import { errMsg, exo, C, Btn, mono } from '@/shared/ui/kit'
import { companyRows } from '@/infra/session/companies'
import { rowsOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { lab, GOLD, card, selS } from './directorShared'
import type { Dir, Person } from './directorShared'

type Org = { id: string; name: string }
type AddProps = {
  supabase: ReturnType<typeof createClient>
  customers: Org[]
  busy: string
  setMsg: (text: string) => void
  /** Whether the person is a director now */
  make: (user: string) => Promise<boolean>
}
function AddDirector({ supabase, customers, busy, setMsg, make }: AddProps) {
  const [addCo, setAddCo] = useState('')
  const [addPeople, setAddPeople] = useState<Person[]>([])
  const [addUser, setAddUser] = useState('')
  useEffect(() => {
    setAddUser('')
    setAddPeople([])
    if (!addCo) return
    let left = false
    directorPeople(supabase, { p_company: addCo }).then(({ data, error }) => {
      if (left) return
      if (error) setMsg(errMsg(error))
      setAddPeople(rowsOf<Person>(data).filter(p => p.is_active && p.portal_role !== 'logistics_director'))
    })
    return () => {
      left = true
    }
  }, [supabase, addCo, setMsg])
  return (
    <div style={{ ...card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ ...lab, color: GOLD }}>ADD A LOGISTICS DIRECTOR</span>
      <select aria-label="Choose an organization" value={addCo} onChange={e => setAddCo(e.target.value)} style={selS}>
        <option value="">Choose an organization</option>
        {customers.map(c => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Choose a person"
        value={addUser}
        disabled={!addCo}
        onChange={e => setAddUser(e.target.value)}
        style={selS}
      >
        <option value="">Choose a person</option>
        {addPeople.map(p => (
          <option key={p.id} value={p.id}>
            {p.full_name}
            {p.portal_role === 'logistics_manager' ? ' (LM)' : ''}
          </option>
        ))}
      </select>
      <Btn small color={GOLD} disabled={!addUser || !!busy} onClick={async () => (await make(addUser)) && setAddCo('')}>
        MAKE LOGISTICS DIRECTOR
      </Btn>
    </div>
  )
}

type CardProps = {
  d: Dir
  customers: Org[]
  /** The organizations that are ticked, per director */
  sel: Record<string, string[]>
  busy: string
  save: (d: Dir) => void
  make: (user: string, on: boolean) => void
  seat: (d: Dir, organization: string) => void
  toggle: (user: string, organization: string) => void
}
/** One organization that a director may direct, with the seat of its Logistics Manager */
function OneOf({ d, c, sel, busy, seat, toggle }: Omit<CardProps, 'customers' | 'save' | 'make'> & { c: Org }) {
  const on = (sel[d.user_id] || []).includes(c.id) || c.id === d.home_id
  return (
    <label
      style={{
        display: 'flex',
        gap: 6,
        alignItems: 'center',
        border: `1px solid ${on ? GOLD : C.border}`,
        borderRadius: 6,
        padding: '5px 10px',
        cursor: c.id === d.home_id ? 'default' : 'pointer',
        fontFamily: exo,
        fontSize: 13,
        color: C.text,
      }}
    >
      <input type="checkbox" checked={on} disabled={c.id === d.home_id} onChange={() => toggle(d.user_id, c.id)} />
      {c.name}
      {d.companies.some(x => x.id === c.id && x.is_lm) && <span style={{ ...lab, fontSize: 10, color: GOLD }}>LM</span>}
      {d.companies.some(x => x.id === c.id && !x.is_lm) && (
        <button
          type="button"
          disabled={!!busy}
          onClick={e => {
            e.preventDefault()
            seat(d, c.id)
          }}
          title="Make this Director the organization's Logistics Manager"
          style={{
            ...lab,
            fontSize: 10,
            color: GOLD,
            background: 'none',
            border: `1px solid ${GOLD}55`,
            borderRadius: 4,
            padding: '1px 5px',
            cursor: 'pointer',
          }}
        >
          SET AS ITS LM
        </button>
      )}
    </label>
  )
}

function DirectorCard({ d, customers, sel, busy, save, make, seat, toggle }: CardProps) {
  return (
    <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <span style={{ fontFamily: exo, fontSize: 16, fontWeight: 700, color: C.text }}>{d.full_name}</span>
          {d.username && <span style={{ fontFamily: mono, fontSize: 12, color: C.sec }}> · {d.username}</span>}
          <div style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>
            <span>Home organization</span>: {d.home}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn small color={GOLD} disabled={!!busy} onClick={() => save(d)}>
            {busy === d.user_id ? 'SAVING…' : 'SAVE ORGANIZATIONS'}
          </Btn>
          <Btn small variant="ghost" color={C.red} disabled={!!busy} onClick={() => make(d.user_id, false)}>
            STOP AS DIRECTOR
          </Btn>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {customers.map(c => (
          <OneOf key={c.id} {...{ d, c, sel, busy, seat, toggle }} />
        ))}
      </div>
    </div>
  )
}

/* ---------------- Platform admins: Directors and their companies ---------------- */
export function DirectorsAdmin({ embedded, onChange }: { embedded?: boolean; onChange?: () => void } = {}) {
  const [supabase] = useState(() => createClient())
  const [dirs, setDirs] = useState<Dir[] | null>(null)
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([])
  const [sel, setSel] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [why, setWhy] = useState('')
  const latest = useLatest()
  /** Reads the list; ticks that are not saved yet stay, except those of the director that was just saved */
  const load = useCallback(
    async (saved?: string) => {
      const current = latest()
      const [list, orgs] = await Promise.all([
        directorList(supabase, { p_user: null }),
        companyRows(supabase).select('id, name').eq('account_type', 'customer').order('name'),
      ])
      if (!current()) return
      setWhy(unread(list, orgs))
      if (list.error || orgs.error) return
      const l = rowsOf<Dir>(list.data)
      setDirs(l)
      setCustomers(orgs.data.map(c => ({ id: c.id ?? '', name: c.name ?? '' })))
      setSel(old =>
        Object.fromEntries(
          l.map(({ user_id: u, companies }) => [u, (u !== saved && old[u]) || companies.map(c => c.id)]),
        ),
      )
      onChange?.()
    },
    [supabase, onChange, latest],
  )
  useEffect(() => {
    void load()
  }, [load])
  async function make(u: string, on: boolean) {
    setBusy(u)
    setMsg('')
    const { error } = await directorMake(supabase, { p_user: u, p_on: on })
    setBusy('')
    if (error) setMsg(errMsg(error))
    else void load(u)
    return !error
  }
  async function seat(d: Dir, c: string) {
    setBusy(d.user_id)
    setMsg('')
    const { error } = await directorTakeLm(supabase, { p_company: c, p_director: d.user_id })
    setBusy('')
    if (error) setMsg(errMsg(error))
    else void load()
  }
  const toggle = (u: string, c: string) =>
    setSel(s => ({ ...s, [u]: (s[u] || []).includes(c) ? (s[u] || []).filter(x => x !== c) : [...(s[u] || []), c] }))
  async function save(d: Dir) {
    setBusy(d.user_id)
    setMsg('')
    const { error } = await directorSetCompanies(supabase, {
      p_user: d.user_id,
      p_companies: sel[d.user_id] || [],
    })
    setBusy('')
    if (error) setMsg(errMsg(error))
    else void load(d.user_id)
  }
  return (
    <div style={{ padding: embedded ? 0 : 24, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1200 }}>
      <div>
        <div style={{ ...lab, color: GOLD }}>{embedded ? 'LOGISTICS DIRECTORS' : 'PLATFORM'}</div>
        {!embedded && (
          <div style={{ fontFamily: exo, fontSize: 22, fontWeight: 700, color: C.text, marginTop: 4 }}>
            Logistics Directors
          </div>
        )}
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
          <span>
            A Logistics Director sees and works on all the organizations chosen here, and can act as the Logistics
            Manager of any of them.
          </span>{' '}
          <span>
            Pick a Portal Customer organization and a person below to make them a Logistics Director, then tick the
            organizations they direct and press SAVE ORGANIZATIONS.
          </span>{' '}
          <span>You can also do it in Users &amp; Logins with MAKE LD.</span>
        </div>
      </div>
      <AddDirector {...{ supabase, customers, busy, setMsg }} make={u => make(u, true)} />
      {msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{msg}</div>}
      <NoAnswer why={why} again={() => void load()} />
      {dirs && dirs.length === 0 && (
        <div style={card}>
          <span style={{ fontFamily: exo, color: C.sec }}>No Logistics Directors yet.</span>
        </div>
      )}
      {(dirs || []).map(d => (
        <DirectorCard key={d.user_id} {...{ d, customers, sel, busy, save, make, seat, toggle }} />
      ))}
    </div>
  )
}
