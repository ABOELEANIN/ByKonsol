'use client'
import { useEffect, useMemo, useState } from 'react'
import { Empty, useToast } from '@/shared/ui/kit'
import {
  NO_FILTERS,
  filtersOfLink,
  rowsByCompany,
  shownGroups,
  type Filters,
  type ULCompany,
  type ULInvite,
  type ULUser,
} from '../lib/logins'
import { LoginFilters } from './LoginFilters'
import { LoginGroup } from './LoginGroup'
import ResetPasswordDrawer from './ResetPasswordDrawer'
import { useLoginActions } from './useLoginActions'

export default function UsersLoginsClient({
  companies,
  users,
  invites,
  departments,
  viewerId,
}: {
  companies: ULCompany[]
  users: ULUser[]
  invites: ULInvite[]
  departments: { id: string; name: string }[]
  viewerId: string
}) {
  const { flash, node } = useToast()
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [focusUser, setFocusUser] = useState('')
  const [reset, setReset] = useState<ReadonlySet<string>>(new Set())
  const viewer = { id: viewerId, role: users.find(u => u.id === viewerId)?.portal_role ?? null }
  const a = useLoginActions(viewer, focusUser, flash)

  // A link from the search of the portal: its organization is opened, and the person is shown
  const [link, setLink] = useState('')
  useEffect(() => setLink(window.location.search), [])
  useEffect(() => {
    if (!link) return
    const { filters, user } = filtersOfLink(link, users)
    setFilters(filters)
    setFocusUser(user)
    if (filters.company) setOpen(new Set([filters.company]))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each link; new data must not undo what was chosen since
  }, [link])
  useEffect(() => {
    document.getElementById(`ul-${focusUser}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusUser])

  const all = useMemo(() => rowsByCompany(users, invites, departments, reset), [users, invites, departments, reset])
  const groups = useMemo(() => shownGroups(companies, all, filters), [companies, all, filters])
  const allOpen = groups.every(g => open.has(g.c.id))
  const toggle = (id: string) => {
    const next = new Set(open)
    if (!next.delete(id)) next.add(id)
    setOpen(next)
  }

  return (
    <div>
      <LoginFilters
        f={filters}
        set={part => setFilters(f => ({ ...f, ...part }))}
        companies={companies}
        people={groups.reduce((n, g) => n + g.rows.length, 0)}
        organizations={groups.length}
        allOpen={allOpen}
        onClear={() => {
          setFilters(NO_FILTERS)
          setFocusUser('')
        }}
        onToggleAll={() => setOpen(allOpen ? new Set() : new Set(groups.map(g => g.c.id)))}
      />

      {groups.length === 0 && (
        <div style={{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', borderRadius: 10 }}>
          <Empty>NOBODY MATCHES THESE FILTERS</Empty>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {groups.map(({ c, rows }) => (
          <LoginGroup
            key={c.id}
            a={a}
            c={c}
            rows={rows}
            total={all.get(c.id)?.length ?? 0}
            waiting={(all.get(c.id) || []).filter(r => r.status === 'awaiting').length}
            open={open.has(c.id)}
            onToggle={() => toggle(c.id)}
          />
        ))}
      </div>

      <ResetPasswordDrawer
        person={a.resetting}
        onClose={() => a.setResetting(null)}
        onDone={id => setReset(s => new Set(s).add(id))}
        flash={flash}
      />
      {node}
    </div>
  )
}
