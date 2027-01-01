'use client'
// Sessions (2026-12-15): open sessions per user (phone / computer browser), forced sign-outs, and the Super Admin settings.
import Link from '@/shared/lib/nav'
import { Btn, C, Input, PageHeader, exo, mono, useToast } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import type { SessionLimits } from '../lib/sessions'
import { SignOuts, UsersTable } from './sessions/SessionTables'
import { useSessions } from './sessions/useSessions'

function Tile({ label, value, color }: { label: string; value: number | '—'; color: string }) {
  return (
    <div
      style={{
        flex: '1 1 150px',
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: 8,
        padding: '12px 16px',
      }}
    >
      <div style={{ fontFamily: exo, fontSize: 12, color: C.sec, letterSpacing: '0.03em' }}>{label}</div>
      <div style={{ fontFamily: mono, fontSize: 26, fontWeight: 700, color }}>{value}</div>
    </div>
  )
}

function Limits({ limits, isSuperAdmin }: { limits: SessionLimits; isSuperAdmin: boolean }) {
  return (
    <div
      style={{
        fontFamily: exo,
        fontSize: 13,
        color: C.sec,
        marginBottom: 6,
        display: 'flex',
        gap: 10,
        flexWrap: 'wrap',
        alignItems: 'center',
      }}
    >
      <span>{limits.enabled ? 'Session limit on' : 'Session limit off'}</span>
      <span>·</span>
      <span>Phones per user</span>
      <b style={{ fontFamily: mono, color: C.text }}>{limits.max_mobile}</b>
      <span>·</span>
      <span>Browsers per user</span>
      <b style={{ fontFamily: mono, color: C.text }}>{limits.max_browser}</b>
      <span>·</span>
      <span>{limits.bot_check ? 'AI agent check on' : 'AI agent check off'}</span>
      {isSuperAdmin && (
        <Link href="/settings?open=super-admin" style={{ color: C.blue, fontFamily: exo, fontSize: 13 }}>
          CHANGE IN SUPER ADMIN SETTINGS
        </Link>
      )}
    </div>
  )
}

export default function SessionsClient({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const { flash, node } = useToast()
  const m = useSessions(flash)
  const out = m.events.length
  const shown = (n: number) => (m.known ? n : '—')
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {node}
      <PageHeader kicker="PLATFORM" title="SESSIONS" sub="WHO IS SIGNED IN, ON WHICH DEVICE, AND WHO WAS SIGNED OUT" />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <Tile label="USERS SIGNED IN" value={shown(m.totals.users)} color={C.blue} />
        <Tile label="PHONE SESSIONS" value={shown(m.totals.mobile)} color={C.green} />
        <Tile label="BROWSER SESSIONS" value={shown(m.totals.browser)} color="#8844F5" />
        <Tile label="FORCED SIGN-OUTS (7 DAYS)" value={shown(out)} color={out ? C.amber : C.faint} />
      </div>
      {m.limits && <Limits limits={m.limits} isSuperAdmin={isSuperAdmin} />}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', margin: '18px 0 10px' }}>
        <div style={{ minWidth: 260 }}>
          <Input value={m.q} placeholder="Search" onChange={e => m.setQ(e.target.value)} />
        </div>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontFamily: exo,
            fontSize: 14,
            color: C.text,
            cursor: 'pointer',
          }}
        >
          <input type="checkbox" checked={m.onlyOpen} onChange={e => m.setOnlyOpen(e.target.checked)} />
          <span>Only users signed in now</span>
        </label>
        <Btn small variant="ghost" color={C.sec} onClick={m.load}>
          REFRESH
        </Btn>
      </div>
      {m.known ? <UsersTable m={m} /> : <Waiting why={m.why} again={m.load} />}
      <div
        style={{
          fontFamily: exo,
          fontWeight: 700,
          fontSize: 14,
          color: C.text,
          letterSpacing: '0.03em',
          margin: '22px 0 8px',
        }}
      >
        FORCED SIGN-OUTS · LAST 7 DAYS
      </div>
      {m.known && <SignOuts events={m.events} />}
    </div>
  )
}
