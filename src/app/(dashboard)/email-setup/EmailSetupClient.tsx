'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Composer, { type ComposeMailbox } from '@/components/email/Composer'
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
  useToast,
} from '@/components/ui/kit'

type Kind = 'shared' | 'personal'
type Mailbox = {
  id: string
  function_id?: string
  email_address: string
  display_name: string | null
  provider: string
  imap_host: string | null
  imap_port: number | null
  imap_use_ssl: boolean | null
  smtp_host: string | null
  smtp_port: number | null
  smtp_use_ssl: boolean | null
  username: string | null
  sync_status: 'pending' | 'ok' | 'error'
  sync_error: string | null
  last_synced_at: string | null
  is_active: boolean
}
type Dept = { id: string; name: string; display_order: number; is_active?: boolean | null }
type Func = {
  id: string
  name: string
  module_code: string | null
  department_id: string | null
  display_order: number
  is_active: boolean | null
}

type Preset = {
  key: string
  label: string
  imap: [string, number, boolean]
  smtp: [string, number, boolean]
  note?: string
}
const PRESETS: Preset[] = [
  {
    key: 'custom',
    label: 'Company email (custom domain / cPanel / Plesk)',
    imap: ['', 993, true],
    smtp: ['', 465, true],
    note: 'Ask your IT or hosting provider for the IMAP and SMTP server names. They are often mail.yourdomain.com.',
  },
  {
    key: 'gmail',
    label: 'Gmail or Google Workspace (app password)',
    imap: ['imap.gmail.com', 993, true],
    smtp: ['smtp.gmail.com', 465, true],
    note: 'Turn on 2-Step Verification in your Google account, then create an app password at myaccount.google.com/apppasswords and paste it below. Your normal Gmail password will not work.',
  },
  {
    key: 'outlook',
    label: 'Outlook / Microsoft 365 (app password)',
    imap: ['outlook.office365.com', 993, true],
    smtp: ['smtp.office365.com', 587, false],
    note: 'Your Microsoft 365 admin must allow IMAP and SMTP sign-in for this mailbox. Use an app password if the account has multi-factor sign-in.',
  },
  { key: 'zoho', label: 'Zoho Mail', imap: ['imap.zoho.com', 993, true], smtp: ['smtp.zoho.com', 465, true] },
]

const ago = (t: string | null) => {
  if (!t) return 'never'
  const s = Math.round((Date.now() - new Date(t).getTime()) / 1000)
  return s < 60
    ? 'just now'
    : s < 3600
      ? `${Math.floor(s / 60)} min ago`
      : s < 86400
        ? `${Math.floor(s / 3600)} h ago`
        : new Date(t).toLocaleString()
}

function StatusChip({ m }: { m?: Mailbox | null }) {
  if (!m || !m.is_active) return <Badge color={C.faint}>NOT CONNECTED</Badge>
  if (m.sync_status === 'error') return <Badge color={C.red}>SYNC ERROR</Badge>
  if (m.sync_status === 'pending') return <Badge color={C.amber}>FIRST SYNC PENDING</Badge>
  return <Badge color={C.green}>CONNECTED</Badge>
}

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
      supabase.rpc('fn_google_oauth_status'),
      supabase.rpc('fn_microsoft_oauth_status'),
      supabase.rpc('is_platform_admin'),
    ])
    setGoogle({ ready: !!(g as any)?.ready, client_id: (g as any)?.client_id || null })
    setMicrosoft({ ready: !!(ms as any)?.ready, client_id: (ms as any)?.client_id || null })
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

  const cols =
    'id,email_address,display_name,provider,imap_host,imap_port,imap_use_ssl,smtp_host,smtp_port,smtp_use_ssl,username,sync_status,sync_error,last_synced_at,is_active'
  const load = useCallback(async () => {
    const p = await supabase.from('user_mailboxes').select(cols).maybeSingle()
    setPersonal((p.data as any) || null)
    if (isCompanyAdmin) {
      const [m, d, f] = await Promise.all([
        supabase
          .from('company_mailboxes')
          .select(cols + ',function_id')
          .eq('company_id', companyId),
        supabase
          .from('departments')
          .select('id,name,display_order,is_active')
          .eq('company_id', companyId)
          .order('display_order')
          .order('name'),
        supabase
          .from('functions')
          .select('id,name,module_code,department_id,display_order,is_active')
          .eq('company_id', companyId)
          .order('display_order')
          .order('name'),
      ])
      setShared((m.data as any) || [])
      setDepts((d.data as any) || [])
      setFuncs((f.data as any) || [])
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
    const { error } = await supabase.rpc('fn_email_sync_now', { p_kind: kind, p_mailbox: id })
    if (error) flash(errMsg(error), false)
    else {
      flash('Sync started. New mail appears within a minute.')
      setTimeout(load, 15000)
    }
  }
  const disconnect = async (kind: Kind, id: string) => {
    setConfirmOff(null)
    const { error } = await supabase.rpc('fn_email_disconnect', { p_kind: kind, p_mailbox: id })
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
              This inbox is private — only you can see it. Not even your company admin can open it.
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
                  <a href="/organisation" style={{ color: C.blue }}>
                    ADD THEM IN ORGANISATION
                  </a>
                </Empty>
              )}
              <div style={{ padding: '10px 16px', fontFamily: exo, fontSize: 13, color: C.faint }}>
                Departments and functions are managed in{' '}
                <a href="/organisation" style={{ color: C.blue }}>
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

/** Portal Super Admin only: the Google Cloud / Microsoft Entra app that powers one-click sign-in for every company. */
function OAuthSetup({
  provider,
  status,
  onSaved,
  onError,
}: {
  provider: 'google' | 'microsoft'
  status: { ready: boolean; client_id: string | null }
  onSaved: () => void
  onError: (m: string) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [open, setOpen] = useState(false)
  const [id, setId] = useState(status.client_id || '')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    setId(status.client_id || '')
  }, [status.client_id])
  const g = provider === 'google'
  const redirect = typeof window === 'undefined' ? '' : `${window.location.origin}/api/email/oauth/${provider}/callback`
  const save = async () => {
    setBusy(true)
    const { error } = await supabase.rpc(g ? 'fn_set_google_oauth' : 'fn_set_microsoft_oauth', {
      p_client_id: id.trim(),
      p_client_secret: secret.trim() || null,
    })
    setBusy(false)
    if (error) onError(errMsg(error))
    else {
      setSecret('')
      setOpen(false)
      onSaved()
    }
  }
  const a = (href: string, t: string) => (
    <a href={href} target="_blank" rel="noreferrer" style={{ color: C.blue }}>
      {t}
    </a>
  )
  const steps = g
    ? [
        <>
          Open {a('https://console.cloud.google.com/apis/credentials/consent', 'Google Cloud → OAuth consent screen')}{' '}
          (create a project if asked). Choose <b>External</b>, app name <b translate="no">ByKonsol</b>, your support
          email, then save.
        </>,
        <>
          Under <b>Data access / Scopes</b>, add <code>https://mail.google.com/</code>. Under <b>Audience</b>, add the
          Gmail addresses that will connect as test users (or publish the app).
        </>,
        <>
          Open {a('https://console.cloud.google.com/apis/library/gmail.googleapis.com', 'Gmail API')} and press{' '}
          <b>Enable</b>.
        </>,
        <>
          Open {a('https://console.cloud.google.com/apis/credentials', 'Credentials')} →{' '}
          <b>Create credentials → OAuth client ID</b> → type <b>Web application</b>. Under{' '}
          <b>Authorised redirect URIs</b> add the address below, then create.
        </>,
        <>
          Copy the <b>Client ID</b> and <b>Client secret</b> into the fields below and save.
        </>,
      ]
    : [
        <>
          Open{' '}
          {a(
            'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
            'Microsoft Entra → App registrations',
          )}{' '}
          (or Azure portal → App registrations) → <b>New registration</b>. Name <b translate="no">ByKonsol</b>.
        </>,
        <>
          Supported account types: <b>Accounts in any organizational directory and personal Microsoft accounts</b>.
          Redirect URI: platform <b>Web</b>, paste the address below. Register.
        </>,
        <>
          <b>API permissions → Add a permission → Microsoft Graph → Delegated</b>: tick{' '}
          <code>IMAP.AccessAsUser.All</code>, <code>SMTP.Send</code>, <code>offline_access</code>, <code>openid</code>,{' '}
          <code>email</code>, <code>profile</code>. Add, then <b>Grant admin consent</b> if you manage the Microsoft 365
          company.
        </>,
        <>
          <b>Certificates &amp; secrets → New client secret</b> (24 months). Copy its <b>Value</b> straight away;
          Microsoft shows it once.
        </>,
        <>
          From <b>Overview</b>, copy the <b>Application (client) ID</b>. Paste both below and save.
        </>,
        <>
          For Microsoft 365 mailboxes, sending also needs <b>Authenticated SMTP</b> switched on per mailbox in the{' '}
          {a('https://admin.microsoft.com/#/users', 'Microsoft 365 admin centre')} (Users → the user → Mail → Manage
          email apps).
        </>,
      ]
  return (
    <Panel title={`${g ? 'GOOGLE' : 'MICROSOFT'} SIGN-IN · PORTAL SUPER ADMIN · ${status.ready ? 'ON' : 'NOT SET UP'}`}>
      <div
        style={{
          padding: '10px 16px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          fontFamily: exo,
          fontSize: 13,
          color: C.sec,
        }}
      >
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span style={{ flex: 1 }}>
            {status.ready
              ? `Users can connect ${g ? 'Gmail and Google Workspace' : 'Outlook.com and Microsoft 365'} mailboxes with one click, no app password needed.`
              : `Set this up once so users can connect ${g ? 'Gmail' : 'Outlook and Microsoft 365'} with one click instead of an app password.`}
          </span>
          <Btn small variant="ghost" onClick={() => setOpen(!open)}>
            {open ? 'HIDE' : status.ready ? 'CHANGE' : 'SET UP'}
          </Btn>
        </div>
        {open && (
          <>
            <ol
              style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, lineHeight: 1.5 }}
            >
              {steps.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ol>
            <Field label={`REDIRECT URI TO PASTE IN ${g ? 'GOOGLE' : 'MICROSOFT'}`}>
              <div style={{ display: 'flex', gap: 6 }}>
                <Input value={redirect} readOnly onFocus={e => e.target.select()} />
                <Btn
                  small
                  variant="ghost"
                  onClick={() => {
                    navigator.clipboard?.writeText(redirect)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                  }}
                >
                  {copied ? 'COPIED' : 'COPY'}
                </Btn>
              </div>
            </Field>
            <Field label={g ? 'CLIENT ID' : 'APPLICATION (CLIENT) ID'} required>
              <Input
                value={id}
                onChange={e => setId(e.target.value)}
                placeholder={g ? '1234-abc.apps.googleusercontent.com' : '1234abcd-12ab-34cd-56ef-1234567890ab'}
              />
            </Field>
            <Field
              label={
                status.ready
                  ? 'CLIENT SECRET (LEAVE EMPTY TO KEEP THE SAVED ONE)'
                  : g
                    ? 'CLIENT SECRET'
                    : 'CLIENT SECRET VALUE'
              }
              required={!status.ready}
            >
              <Input
                type="password"
                autoComplete="new-password"
                value={secret}
                onChange={e => setSecret(e.target.value)}
              />
            </Field>
            <div style={{ display: 'flex', gap: 6 }}>
              <Btn small onClick={save} disabled={busy || !id.trim() || (!status.ready && !secret.trim())}>
                {busy ? 'SAVING…' : 'SAVE'}
              </Btn>
            </div>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
              THE SECRET IS STORED ENCRYPTED AND NEVER SHOWN AGAIN.
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}

function ConnectDrawer({
  kind,
  func,
  mailbox,
  defaultEmail,
  googleReady,
  microsoftReady,
  onClose,
  onSaved,
}: {
  kind: Kind
  func?: Func
  mailbox?: Mailbox | null
  defaultEmail: string
  googleReady: boolean
  microsoftReady: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const reconnect = !!mailbox?.is_active
  const guess = (email: string) =>
    /@gmail\.com$/i.test(email) ? 'gmail' : /@(outlook|hotmail|live)\./i.test(email) ? 'outlook' : 'custom'
  const [email, setEmail] = useState(mailbox?.email_address || defaultEmail)
  const [provider, setProvider] = useState<'imap' | 'gmail-oauth' | 'outlook-oauth'>(
    googleReady && (mailbox ? mailbox.provider === 'gmail' : /@gmail\.com$/i.test(defaultEmail))
      ? 'gmail-oauth'
      : microsoftReady &&
          (mailbox ? mailbox.provider === 'outlook' : /@(outlook|hotmail|live|msn)\./i.test(defaultEmail))
        ? 'outlook-oauth'
        : 'imap',
  )
  const goGoogle = () => {
    window.location.href = `/api/email/oauth/google/start?kind=${kind}${func ? `&function=${func.id}` : ''}`
  }
  const goMicrosoft = () => {
    window.location.href = `/api/email/oauth/microsoft/start?kind=${kind}${func ? `&function=${func.id}` : ''}${email.includes('@') ? `&hint=${encodeURIComponent(email.trim())}` : ''}`
  }
  const [preset, setPreset] = useState(mailbox ? 'custom' : guess(defaultEmail))
  const [f, setF] = useState({
    imap_host: mailbox?.imap_host || '',
    imap_port: String(mailbox?.imap_port || 993),
    imap_ssl: mailbox?.imap_use_ssl ?? true,
    smtp_host: mailbox?.smtp_host || '',
    smtp_port: String(mailbox?.smtp_port || 465),
    smtp_ssl: mailbox?.smtp_use_ssl ?? true,
    username: mailbox?.username || '',
    password: '',
    display_name: mailbox?.display_name || '',
  })
  const [test, setTest] = useState<{ ok: boolean; imap: any; smtp: any } | null>(null)
  const [busy, setBusy] = useState<'' | 'test' | 'save'>('')
  const [err, setErr] = useState('')

  const applyPreset = (key: string, mail = email) => {
    setPreset(key)
    const p = PRESETS.find(x => x.key === key)!
    const domain = mail.split('@')[1] || ''
    setF(v => ({
      ...v,
      imap_host: p.imap[0] || (domain ? `mail.${domain}` : v.imap_host),
      imap_port: String(p.imap[1]),
      imap_ssl: p.imap[2],
      smtp_host: p.smtp[0] || (domain ? `mail.${domain}` : v.smtp_host),
      smtp_port: String(p.smtp[1]),
      smtp_ssl: p.smtp[2],
    }))
    setTest(null)
  }
  useEffect(() => {
    if (!mailbox) applyPreset(guess(defaultEmail), defaultEmail)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof f, v: any) => {
    setF(x => ({ ...x, [k]: v }))
    setTest(null)
  }
  const note = PRESETS.find(p => p.key === preset)?.note

  const body = () => ({
    email: email.trim(),
    username: (f.username || email).trim(),
    password: f.password,
    imap_host: f.imap_host.trim(),
    imap_port: Number(f.imap_port),
    imap_ssl: f.imap_ssl,
    smtp_host: f.smtp_host.trim(),
    smtp_port: Number(f.smtp_port),
    smtp_ssl: f.smtp_ssl,
  })

  const runTest = async () => {
    setErr('')
    setBusy('test')
    try {
      const r = await fetch('/api/email/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body()),
      })
      const j = await r.json()
      if (!r.ok && j.error) setErr(j.error)
      else setTest(j)
    } catch (e) {
      setErr(errMsg(e))
    }
    setBusy('')
  }
  const save = async () => {
    setErr('')
    setBusy('save')
    const b = body()
    const { data, error } = await supabase.rpc('fn_email_save_imap', {
      p_kind: kind,
      p_function: func?.id || null,
      p_email: b.email,
      p_imap_host: b.imap_host,
      p_imap_port: b.imap_port,
      p_imap_ssl: b.imap_ssl,
      p_smtp_host: b.smtp_host,
      p_smtp_port: b.smtp_port,
      p_smtp_ssl: b.smtp_ssl,
      p_username: b.username,
      p_password: f.password || null,
      p_display_name: f.display_name || null,
    })
    if (error) {
      setErr(errMsg(error))
      setBusy('')
      return
    }
    await supabase.rpc('fn_email_sync_now', { p_kind: kind, p_mailbox: data })
    setBusy('')
    onSaved()
  }

  const canTest = email.includes('@') && f.imap_host && f.smtp_host && f.password
  const canSave =
    provider === 'imap' && email.includes('@') && f.imap_host && f.smtp_host && (f.password ? test?.ok : reconnect)
  const res = (label: string, r: any) =>
    r && (
      <div style={{ fontFamily: exo, fontSize: 13, color: r.ok ? C.green : C.red }}>
        {r.ok ? `✓ ${label} works` : `✗ ${r.error}`}
      </div>
    )

  return (
    <Drawer
      open
      onClose={onClose}
      kicker={kind === 'personal' ? 'MY EMAIL · PRIVATE' : `SHARED MAILBOX · ${func?.name?.toUpperCase()}`}
      title={reconnect ? 'Reconnect mailbox' : 'Connect a mailbox'}
      width={520}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            CANCEL
          </Btn>
          {provider === 'imap' && (
            <Btn variant="ghost" onClick={runTest} disabled={!canTest || !!busy}>
              {busy === 'test' ? 'TESTING…' : 'TEST CONNECTION'}
            </Btn>
          )}
          {provider === 'imap' && (
            <Btn onClick={save} disabled={!canSave || !!busy}>
              {busy === 'save' ? 'SAVING…' : 'SAVE & START SYNC'}
            </Btn>
          )}
          {provider === 'gmail-oauth' && (
            <Btn onClick={goGoogle} disabled={!googleReady}>
              CONTINUE TO GOOGLE
            </Btn>
          )}
          {provider === 'outlook-oauth' && (
            <Btn onClick={goMicrosoft} disabled={!microsoftReady}>
              CONTINUE TO MICROSOFT
            </Btn>
          )}
        </>
      }
    >
      {kind === 'personal' && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>This inbox is private — only you can see it.</div>
      )}
      <Field label="EMAIL ADDRESS" required>
        <Input
          value={email}
          onChange={e => {
            setEmail(e.target.value)
            setTest(null)
          }}
          onBlur={() => !mailbox && applyPreset(guess(email))}
          placeholder={kind === 'shared' ? 'fou@yourcompany.com' : 'you@yourcompany.com'}
        />
      </Field>
      <Field label="HOW TO CONNECT">
        <Select
          value={provider}
          onChange={v => setProvider(v as any)}
          options={[
            { value: 'imap', label: 'IMAP / SMTP (works with any provider)' },
            {
              value: 'gmail-oauth',
              label: googleReady
                ? 'Sign in with Google (Gmail and Google Workspace)'
                : 'Sign in with Google — not set up yet',
            },
            {
              value: 'outlook-oauth',
              label: microsoftReady
                ? 'Sign in with Microsoft (Outlook.com and Microsoft 365)'
                : 'Sign in with Microsoft — not set up yet',
            },
          ]}
        />
      </Field>
      {provider === 'gmail-oauth' ? (
        googleReady ? (
          <div
            style={{
              fontFamily: exo,
              fontSize: 13,
              color: C.sec,
              lineHeight: 1.55,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div>
              Press <b>Continue to Google</b>, choose the{' '}
              {kind === 'shared'
                ? `Gmail account for ${func?.name || 'this function'}`
                : 'Gmail account you want in ByKonsol'}
              , and allow access. No password is stored; you can remove access any time in your Google account.
            </div>
            <div>
              Google asks to let ByKonsol <b>read, compose, send and delete</b> email. That is the only permission Gmail
              offers for reading mail and keeping folders in step; ByKonsol does not delete your mail.
            </div>
            {mailbox?.is_active && mailbox.email_address && (
              <div>
                Connected now: <b>{mailbox.email_address}</b>. Signing in with a different Google account replaces it.
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
            The Portal Super Admin needs to switch on Google sign-in at the top of Email Setup. Until then, use IMAP /
            SMTP with an app password.
          </div>
        )
      ) : provider === 'outlook-oauth' ? (
        microsoftReady ? (
          <div
            style={{
              fontFamily: exo,
              fontSize: 13,
              color: C.sec,
              lineHeight: 1.55,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div>
              Press <b>Continue to Microsoft</b>, sign in with the{' '}
              {kind === 'shared'
                ? `mailbox for ${func?.name || 'this function'}`
                : 'Outlook or Microsoft 365 account you want in ByKonsol'}
              , and accept. No password is stored; access can be removed any time from the Microsoft account.
            </div>
            <div>
              For a company (Microsoft 365) mailbox: if Microsoft says an admin must approve, your IT admin approves
              ByKonsol once. Sending also needs <b>Authenticated SMTP</b> switched on for the mailbox; ByKonsol tells
              you plainly if it is off.
            </div>
            {mailbox?.is_active && mailbox.email_address && (
              <div>
                Connected now: <b>{mailbox.email_address}</b>. Signing in with a different account replaces it.
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
            The Portal Super Admin needs to switch on Microsoft sign-in at the top of Email Setup. Until then, use IMAP
            / SMTP with an app password.
          </div>
        )
      ) : (
        <>
          <Field label="PROVIDER">
            <Select
              value={preset}
              onChange={v => applyPreset(v)}
              options={PRESETS.map(p => ({ value: p.key, label: p.label }))}
            />
          </Field>
          {note && (
            <div
              style={{
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
                background: C.bg,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: '8px 12px',
              }}
            >
              {note}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 80px', gap: 10, alignItems: 'end' }}>
            <Field label="INCOMING SERVER (IMAP)" required>
              <Input
                value={f.imap_host}
                onChange={e => set('imap_host', e.target.value)}
                placeholder="mail.yourcompany.com"
              />
            </Field>
            <Field label="PORT">
              <Input value={f.imap_port} onChange={e => set('imap_port', e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label="SSL">
              <Select
                value={f.imap_ssl ? 'on' : 'off'}
                onChange={v => set('imap_ssl', v === 'on')}
                options={[
                  { value: 'on', label: 'On' },
                  { value: 'off', label: 'Off' },
                ]}
              />
            </Field>
            <Field label="OUTGOING SERVER (SMTP)" required>
              <Input
                value={f.smtp_host}
                onChange={e => set('smtp_host', e.target.value)}
                placeholder="mail.yourcompany.com"
              />
            </Field>
            <Field label="PORT">
              <Input value={f.smtp_port} onChange={e => set('smtp_port', e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label="SSL">
              <Select
                value={f.smtp_ssl ? 'on' : 'off'}
                onChange={v => set('smtp_ssl', v === 'on')}
                options={[
                  { value: 'on', label: 'On' },
                  { value: 'off', label: 'Off (STARTTLS)' },
                ]}
              />
            </Field>
          </div>
          <Field label="USERNAME (USUALLY THE EMAIL ADDRESS)">
            <Input
              value={f.username}
              onChange={e => set('username', e.target.value)}
              placeholder={email || 'same as email'}
            />
          </Field>
          <Field
            label={reconnect ? 'PASSWORD (LEAVE EMPTY TO KEEP THE SAVED ONE)' : 'PASSWORD OR APP PASSWORD'}
            required={!reconnect}
          >
            <Input
              type="password"
              autoComplete="new-password"
              value={f.password}
              onChange={e => set('password', e.target.value)}
            />
          </Field>
          <Field label="SENDER NAME (OPTIONAL)">
            <Input
              value={f.display_name}
              onChange={e => set('display_name', e.target.value)}
              placeholder={kind === 'shared' ? `${func?.name || ''} team` : 'Your name'}
            />
          </Field>
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
            THE PASSWORD IS STORED ENCRYPTED AND IS NEVER SHOWN AGAIN. TEST THE CONNECTION BEFORE SAVING.
          </div>
          {test && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {res('Reading mail (IMAP)', test.imap)}
              {res('Sending mail (SMTP)', test.smtp)}
            </div>
          )}
        </>
      )}
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </Drawer>
  )
}
