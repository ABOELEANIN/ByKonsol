'use client'

import { useMemo, useState, useCallback, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useToast, errMsg, C, exo, mono, Badge, Btn, PageHeader, Empty, Panel } from '@/shared/ui/kit'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import Composer, { type ComposeMailbox } from './Composer'
import {
  googleOauthStatus,
  microsoftOauthStatus,
  amIPlatformAdmin,
  emailSyncNow,
  emailDisconnect,
} from '../data/messaging'
import { myMailbox, companyMailboxes, companyDepartments, companyFunctions } from '../data/reads'
import { StatusChip, ago } from './emailSetupShared'
import type { Mailbox, Dept, Func, Kind } from './emailSetupShared'
import { OAuthSetup } from './EmailOAuthSetup'
import { ConnectDrawer } from './EmailConnectDrawer'

export default function EmailSetupClient({
  companyId,
  companyName,
  isCompanyAdmin,
  myEmail,
}: {
  companyId: string
  companyName: string
  isCompanyAdmin: boolean
  myEmail: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const [personal, setPersonal] = useState<Mailbox | null>(null)
  const [shared, setShared] = useState<Mailbox[]>([])
  const [depts, setDepts] = useState<Dept[]>([])
  const [funcs, setFuncs] = useState<Func[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<{ kind: Kind; func?: Func; mailbox?: Mailbox | null } | null>(null)
  const [composing, setComposing] = useState<ComposeMailbox | null>(null)
  const [confirmOff, setConfirmOff] = useState<{ kind: Kind; id: string; email: string } | null>(null)
  const [google, setGoogle] = useState<{ ready: boolean; client_id: string | null }>({ ready: false, client_id: null })
  const [microsoft, setMicrosoft] = useState<{ ready: boolean; client_id: string | null }>({
    ready: false,
    client_id: null,
  })
  const [platformAdmin, setPlatformAdmin] = useState(false)
  const loadGoogle = useCallback(async () => {
    const [{ data: g }, { data: ms }, { data: pa }] = await Promise.all([
      googleOauthStatus(supabase),
      microsoftOauthStatus(supabase),
      amIPlatformAdmin(supabase),
    ])
    setGoogle({ ready: !!g?.ready, client_id: g?.client_id || null })
    setMicrosoft({ ready: !!ms?.ready, client_id: ms?.client_id || null })
    setPlatformAdmin(!!pa)
  }, [supabase])
  useEffect(() => {
    loadGoogle()
  }, [loadGoogle])
  // Back from Google: say how it went, then tidy the address bar.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const ok = q.get('google') || q.get('oauth_ok'),
      bad = q.get('google_error') || q.get('oauth_error'),
      via = q.get('google') ? 'Google' : q.get('via') || 'sign-in'
    if (!ok && !bad) return
    if (ok) flash(`${ok} connected with ${via}. The first sync has started.`)
    else flash(bad!, false)
    window.history.replaceState(null, '', window.location.pathname + window.location.hash)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    const p = await myMailbox(supabase)
    setPersonal(recordOf<Mailbox>(p.data))
    if (isCompanyAdmin) {
      const [m, d, f] = await Promise.all([
        companyMailboxes(supabase, companyId),
        companyDepartments(supabase, companyId),
        companyFunctions(supabase, companyId),
      ])
      setShared(rowsOf<Mailbox>(m.data))
      setDepts(d.data || [])
      setFuncs(f.data || [])
    }
    setLoading(false)
  }, [supabase, companyId, isCompanyAdmin])
  useEffect(() => {
    load()
  }, [load])
  // refresh while a first sync is running
  useEffect(() => {
    const busy = [personal, ...shared].some(m => m?.is_active && m.sync_status === 'pending')
    if (!busy) return
    const t = setInterval(load, 8000)
    return () => clearInterval(t)
  }, [personal, shared, load])

  const syncNow = async (kind: Kind, id: string) => {
    const { error } = await emailSyncNow(supabase, { p_kind: kind, p_mailbox: id })
    if (error) flash(errMsg(error), false)
    else {
      flash('Sync started. New mail appears within a minute.')
      setTimeout(load, 15000)
    }
  }
  const disconnect = async (kind: Kind, id: string) => {
    setConfirmOff(null)
    const { error } = await emailDisconnect(supabase, { p_kind: kind, p_mailbox: id })
    if (error) flash(errMsg(error), false)
    else {
      flash('Mailbox disconnected')
      load()
    }
  }
  // Coming from Organisation → CONNECT: scroll to that function's row.
  useEffect(() => {
    if (loading || typeof window === 'undefined' || !window.location.hash) return
    const el = document.getElementById(window.location.hash.slice(1))
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.style.outline = `1px solid ${C.blue}`
      setTimeout(() => {
        el.style.outline = ''
      }, 2500)
    }
  }, [loading])
  const providerLabel = (m: Mailbox) =>
    m.provider === 'gmail'
      ? 'GMAIL · GOOGLE SIGN-IN'
      : m.provider === 'outlook'
        ? 'OUTLOOK · MICROSOFT SIGN-IN'
        : /gmail|googlemail/i.test(m.imap_host || '')
          ? 'GMAIL'
          : /office365|outlook/i.test(m.imap_host || '')
            ? 'OUTLOOK'
            : /zoho/i.test(m.imap_host || '')
              ? 'ZOHO'
              : m.provider.toUpperCase()

  const row = (kind: Kind, m: Mailbox | null | undefined, title: string, sub: string, func?: Func) => (
    <div
      key={func?.id || 'personal'}
      id={func ? `fn-${func.id}` : 'personal'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '12px 16px',
        borderBottom: `1px solid ${C.border}`,
        flexWrap: 'wrap',
        opacity: func && func.is_active === false ? 0.55 : 1,
      }}
    >
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ fontFamily: exo, fontSize: 14, color: C.text }}>
          {title}
          {func?.module_code && (
            <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginLeft: 8 }}>{func.module_code}</span>
          )}
          {func && func.is_active === false && (
            <span style={{ fontFamily: mono, fontSize: 12, color: C.amber, marginLeft: 8 }}>FUNCTION SWITCHED OFF</span>
          )}
        </div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 3 }}>
          {m?.is_active ? m.email_address : sub}
        </div>
        {m?.is_active && m.sync_status === 'error' && m.sync_error && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.red, marginTop: 4 }}>{m.sync_error}</div>
        )}
      </div>
      {m?.is_active && <Badge color={C.indigo}>{providerLabel(m)}</Badge>}
      <StatusChip m={m} />
      {m?.is_active && (
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>synced {ago(m.last_synced_at)}</span>
      )}
      <div style={{ display: 'flex', gap: 6 }}>
        {m?.is_active && (
          <Btn
            small
            variant="ghost"
            onClick={() => setComposing({ kind, id: m.id, email: m.email_address, label: func?.name || 'My mailbox' })}
          >
            COMPOSE
          </Btn>
        )}
        {m?.is_active && (
          <Btn small variant="ghost" onClick={() => syncNow(kind, m.id)}>
            SYNC NOW
          </Btn>
        )}
        <Btn small variant={m?.is_active ? 'ghost' : 'solid'} onClick={() => setEditing({ kind, func, mailbox: m })}>
          {m?.is_active ? 'RECONNECT' : 'CONNECT'}
        </Btn>
        {m?.is_active &&
          (confirmOff?.id === m.id ? (
            <span
              style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: exo, fontSize: 13, color: C.sec }}
            >
              Stop reading this mailbox? Synced mail stays.
              <Btn small color={C.red} onClick={() => disconnect(kind, m.id)}>
                DISCONNECT
              </Btn>
              <Btn small variant="ghost" onClick={() => setConfirmOff(null)}>
                KEEP
              </Btn>
            </span>
          ) : (
            <Btn
              small
              variant="ghost"
              color={C.red}
              onClick={() => setConfirmOff({ kind, id: m.id, email: m.email_address })}
            >
              DISCONNECT
            </Btn>
          ))}
      </div>
    </div>
  )

  const byDept = depts.map(d => ({ d, fs: funcs.filter(f => f.department_id === d.id) })).filter(x => x.fs.length)
  const loose = funcs.filter(f => !f.department_id || !depts.find(d => d.id === f.department_id))
  const connected = shared.filter(m => m.is_active).length

  return (
    <div style={{ padding: '24px 32px', maxWidth: 980 }}>
      <PageHeader
        kicker="EMAIL"
        title="EMAIL SETUP"
        sub={`${companyName.toUpperCase()} · CONNECT THE MAILBOXES BYKONSOL READS AND SENDS FROM`}
      />
      {loading ? (
        <Empty>LOADING…</Empty>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {platformAdmin && (
            <OAuthSetup
              provider="google"
              status={google}
              onSaved={() => {
                loadGoogle()
                flash('Google sign-in saved')
              }}
              onError={m => flash(m, false)}
            />
          )}
          {platformAdmin && (
            <OAuthSetup
              provider="microsoft"
              status={microsoft}
              onSaved={() => {
                loadGoogle()
                flash('Microsoft sign-in saved')
              }}
              onError={m => flash(m, false)}
            />
          )}
          <Panel title="MY EMAIL · PERSONAL INBOX">
            <div style={{ padding: '10px 16px 0', fontFamily: exo, fontSize: 13, color: C.sec }}>
              This inbox is private — only you can see it. Not even your organization admin can open it.
            </div>
            {row('personal', personal, 'My mailbox', 'No personal mailbox connected yet')}
          </Panel>

          {isCompanyAdmin && (
            <Panel title={`SHARED MAILBOXES · ONE PER FUNCTION · ${connected} OF ${funcs.length} CONNECTED`}>
              <div style={{ padding: '10px 16px 0', fontFamily: exo, fontSize: 13, color: C.sec }}>
                Everyone assigned to a function sees its shared inbox. ByKonsol AI agents only ever send from these
                shared mailboxes.
              </div>
              {byDept.map(({ d, fs }) => (
                <div key={d.id}>
                  <div
                    style={{
                      padding: '14px 16px 6px',
                      fontFamily: mono,
                      fontSize: 12,
                      color: C.faint,
                      letterSpacing: '0.03em',
                    }}
                  >
                    {d.name.toUpperCase()}
                    {d.is_active === false ? ' · SWITCHED OFF' : ''}
                  </div>
                  {fs.map(f =>
                    row(
                      'shared',
                      shared.find(m => m.function_id === f.id),
                      f.name,
                      'No mailbox connected',
                      f,
                    ),
                  )}
                </div>
              ))}
              {loose.length > 0 && (
                <div>
                  <div
                    style={{
                      padding: '14px 16px 6px',
                      fontFamily: mono,
                      fontSize: 12,
                      color: C.faint,
                      letterSpacing: '0.03em',
                    }}
                  >
                    NO DEPARTMENT
                  </div>
                  {loose.map(f =>
                    row(
                      'shared',
                      shared.find(m => m.function_id === f.id),
                      f.name,
                      'No mailbox connected',
                      f,
                    ),
                  )}
                </div>
              )}
              {!funcs.length && (
                <Empty>
                  NO FUNCTIONS YET ·{' '}
                  <a href="/organisation" style={{ color: C.blue, textDecoration: 'underline' }}>
                    ADD THEM IN ORGANISATION
                  </a>
                </Empty>
              )}
              <div style={{ padding: '10px 16px', fontFamily: exo, fontSize: 13, color: C.faint }}>
                Departments and functions are managed in{' '}
                <a href="/organisation" style={{ color: C.blue, textDecoration: 'underline' }}>
                  Organisation
                </a>
                .
              </div>
            </Panel>
          )}
        </div>
      )}
      {editing && (
        <ConnectDrawer
          googleReady={google.ready}
          microsoftReady={microsoft.ready}
          kind={editing.kind}
          func={editing.func}
          mailbox={editing.mailbox}
          defaultEmail={editing.kind === 'personal' ? myEmail : ''}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            flash('Mailbox connected. The first sync has started.')
            load()
          }}
        />
      )}
      {composing && (
        <Composer
          mailbox={composing}
          companyId={companyId}
          onClose={() => setComposing(null)}
          onSent={() => {
            setComposing(null)
            flash('Email sent')
          }}
        />
      )}
      {toast}
    </div>
  )
}
