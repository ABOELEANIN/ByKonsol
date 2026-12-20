'use client'
/**
 * WhatsApp: link a person's WhatsApp to their portal login (one ByKonsol number for all companies),
 * choose which alerts arrive there, and see the WhatsApp messages of the company.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import {
  Badge,
  Btn,
  C,
  Empty,
  Field,
  Input,
  PageHeader,
  Panel,
  Td,
  Th,
  errMsg,
  exo,
  mono,
  useToast,
} from '@/components/ui/kit'

type Status = { ready: boolean; number: string | null; setup?: Record<string, boolean>; webhook?: string }
type Mine = { phone: string; verified_at: string; alerts: Record<string, boolean> } | null
type Msg = {
  id: string
  direction: 'in' | 'out'
  kind: string
  body: string | null
  status: string
  event: string | null
  created_at: string
  phone: string
  media_name: string | null
  media_path: string | null
  shipment_id: string | null
  user_id: string | null
  shipments: { reference: string | null } | null
  users: { full_name: string } | null
}

const ALERTS: { key: string; label: string; hint: string }[] = [
  {
    key: 'step_ready',
    label: 'A step is ready for my department or function',
    hint: 'With DONE and NEED HELP buttons',
  },
  {
    key: 'workflow_notice',
    label: 'Workflow notices',
    hint: 'Messages sent by a process to my department, function or me',
  },
  {
    key: 'milestone',
    label: 'Milestones on shared shipments',
    hint: 'Logistics Managers and External Admins of the companies involved',
  },
]
const EVENT_LABEL: Record<string, string> = {
  step_ready: 'STEP READY',
  workflow_notice: 'NOTICE',
  milestone: 'MILESTONE',
  link: 'LINKED',
  step_done: 'STEP DONE',
  help: 'NEEDS HELP',
  message: 'MESSAGE',
  unknown: 'NOT LINKED',
}
const STATUS_COLOR: Record<string, string> = {
  sent: C.blue,
  delivered: C.green,
  read: C.green,
  received: C.green,
  failed: C.red,
  queued: C.amber,
  sending: C.amber,
  waiting_setup: C.muted,
}
const fmtPhone = (p: string) => `+${p}`
const meta: React.CSSProperties = { fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }

export default function WhatsAppClient({
  myId,
  isPlatformAdmin,
  isManager,
}: {
  myId: string
  isPlatformAdmin: boolean
  isManager: boolean
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [status, setStatus] = useState<Status | null>(null)
  const [mine, setMine] = useState<Mine>(null)
  const [phone, setPhone] = useState('')
  const [pending, setPending] = useState<{ code: string; phone: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [q, setQ] = useState('')

  const loadMine = useCallback(async () => {
    const { data } = await supabase
      .from('user_whatsapp')
      .select('phone, verified_at, alerts')
      .eq('user_id', myId)
      .maybeSingle()
    setMine((data as any) || null)
    return data
  }, [supabase, myId])
  const loadMsgs = useCallback(async () => {
    const { data } = await supabase
      .from('wa_messages')
      .select(
        'id, direction, kind, body, status, event, created_at, phone, media_name, media_path, shipment_id, user_id, shipments(reference), users(full_name)',
      )
      .order('created_at', { ascending: false })
      .limit(300)
    setMsgs((data || []) as any)
  }, [supabase])

  useEffect(() => {
    fetch('/api/whatsapp/status')
      .then(r => r.json())
      .then(setStatus)
      .catch(() => setStatus({ ready: false, number: null }))
    loadMine()
    loadMsgs()
  }, [loadMine, loadMsgs])

  // While a code is waiting, check every 3 seconds whether WhatsApp confirmed it
  useEffect(() => {
    if (!pending) return
    const t = setInterval(async () => {
      const d: any = await loadMine()
      if (d?.phone === pending.phone) {
        setPending(null)
        flash('WhatsApp linked')
        loadMsgs()
      }
    }, 3000)
    return () => clearInterval(t)
  }, [pending, loadMine, loadMsgs, flash])

  const start = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_wa_link_start', { p_phone: phone })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setPending({ code: (data as any).code, phone: (data as any).phone })
  }
  const unlink = async () => {
    if (!window.confirm('Unlink this WhatsApp? Alerts stop until it is linked again.')) return
    const { error } = await supabase.rpc('fn_wa_unlink')
    if (error) flash(errMsg(error), false)
    else {
      setMine(null)
      flash('WhatsApp unlinked')
    }
  }
  const setAlert = async (key: string, on: boolean) => {
    if (!mine) return
    const next = { ...mine.alerts, [key]: on }
    setMine({ ...mine, alerts: next })
    const { error } = await supabase.rpc('fn_wa_set_alerts', { p_alerts: next })
    if (error) {
      flash(errMsg(error), false)
      loadMine()
    }
  }
  const openFile = async (path: string) => {
    const { data, error } = await supabase.storage.from('whatsapp-media').createSignedUrl(path, 300)
    if (error || !data) flash('This file cannot be opened', false)
    else window.open(data.signedUrl, '_blank', 'noopener')
  }

  const waLink =
    pending && status?.number ? `https://wa.me/${status.number}?text=${encodeURIComponent(`LINK ${pending.code}`)}` : ''
  const shown = msgs.filter(
    m =>
      !q ||
      [m.body, m.shipments?.reference, m.users?.full_name, m.phone, m.media_name]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
  )

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {node}
      <PageHeader
        title="WhatsApp"
        sub="Link your WhatsApp to get alerts, mark steps done and send photos or documents to a shipment from your phone."
      />

      {status && !status.ready && (
        <Panel style={{ marginBottom: 14 }}>
          <div style={{ padding: '12px 16px', fontFamily: exo, fontSize: 14, color: C.amber, lineHeight: 1.6 }}>
            WhatsApp is not switched on for the portal yet. Linking opens once the Portal Super Admin connects the
            ByKonsol WhatsApp number.
          </div>
        </Panel>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
          gap: 14,
          alignItems: 'start',
        }}
      >
        <Panel title="MY WHATSAPP">
          <div style={{ padding: '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {mine ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <Badge color={C.green}>✓ LINKED</Badge>
                  <span style={{ fontFamily: mono, fontSize: 15, color: C.text }}>{fmtPhone(mine.phone)}</span>
                  <span style={meta}>SINCE {new Date(mine.verified_at).toLocaleDateString()}</span>
                  <span style={{ flex: 1 }} />
                  <Btn small variant="ghost" color={C.red} onClick={unlink}>
                    UNLINK
                  </Btn>
                </div>
                <div style={meta}>SEND ME ON WHATSAPP</div>
                {ALERTS.map(a => (
                  <label key={a.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={mine.alerts?.[a.key] !== false}
                      onChange={e => setAlert(a.key, e.target.checked)}
                      style={{ marginTop: 3 }}
                    />
                    <span>
                      <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{a.label}</span>
                      <br />
                      <span style={{ fontSize: 12, color: C.muted }}>{a.hint}</span>
                    </span>
                  </label>
                ))}
                {status?.number && (
                  <div style={{ fontSize: 13, color: C.muted }}>
                    Messages come from ByKonsol on {fmtPhone(status.number)}. Save it in your contacts.
                  </div>
                )}
              </>
            ) : pending ? (
              <>
                <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.6 }}>
                  Open WhatsApp on the phone with <b>{fmtPhone(pending.phone)}</b> and send this message to ByKonsol. It
                  is already typed in for you:
                </div>
                <div style={{ fontFamily: mono, fontSize: 22, color: C.text, letterSpacing: '0.08em' }}>
                  LINK {pending.code}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  {waLink && (
                    <a href={waLink} target="_blank" rel="noopener noreferrer">
                      <Btn color={C.green}>OPEN WHATSAPP</Btn>
                    </a>
                  )}
                  <Btn variant="ghost" color={C.muted} onClick={() => setPending(null)}>
                    CANCEL
                  </Btn>
                  <span style={meta}>WAITING FOR YOUR MESSAGE… THE CODE WORKS FOR 15 MINUTES</span>
                </div>
                {status?.number && (
                  <div style={{ fontSize: 13, color: C.muted }}>
                    On a computer? Send it to {fmtPhone(status.number)} from your phone.
                  </div>
                )}
              </>
            ) : (
              <>
                <Field label="MOBILE NUMBER ON WHATSAPP">
                  <Input
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+20 100 123 4567"
                    inputMode="tel"
                    onKeyDown={e => {
                      if (e.key === 'Enter' && status?.ready) start()
                    }}
                  />
                </Field>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Btn
                    color={C.green}
                    disabled={busy || !status?.ready || phone.replace(/\D/g, '').length < 8}
                    onClick={start}
                  >
                    LINK WHATSAPP
                  </Btn>
                  <span style={{ fontSize: 12, color: C.muted }}>Include the country code.</span>
                </div>
              </>
            )}
          </div>
        </Panel>

        <Panel title="HOW IT WORKS">
          <div style={{ padding: '12px 16px 16px', fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.7 }}>
            <div>
              <b>Alerts</b> show the company and shipment, e.g. "Example Trading · FIN-0231".
            </div>
            <div>
              <b>DONE</b> marks the step done, with the same rules as in the portal. <b>NEED HELP</b> flags it on the
              shipment.
            </div>
            <div>
              <b>Reply to an alert</b> with a photo, PDF or text and it is filed on that shipment.
            </div>
            <div>
              <b>New message?</b> Include the shipment reference (e.g. FIN-0231) and it is filed there.
            </div>
            <div>
              Only you and your company's managers see your messages; messages filed on a shipment are visible to your
              company on that shipment.
            </div>
          </div>
        </Panel>
      </div>

      {isPlatformAdmin && status?.setup && (
        <div style={{ marginTop: 14 }}>
          <Panel title="BYKONSOL NUMBER · SETUP">
            <div style={{ padding: '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
                Vercel environment variables (values are never shown here):
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {Object.entries(status.setup).map(([k, ok]) => (
                  <Badge key={k} color={ok ? C.green : C.red}>
                    {ok ? '✓' : '✗'} {k}
                  </Badge>
                ))}
              </div>
              <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
                Webhook URL for Meta: <span style={{ fontFamily: mono, color: C.text }}>{status.webhook}</span> ·
                subscribe to <b>messages</b>.
              </div>
              <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
                Message templates to submit in WhatsApp Manager (category Utility, language English):
                <span style={{ fontFamily: mono, color: C.text }}> byk_step_ready</span> (4 variables, quick replies
                Done / Need help),
                <span style={{ fontFamily: mono, color: C.text }}> byk_notice</span> (3 variables),
                <span style={{ fontFamily: mono, color: C.text }}> byk_milestone</span> (3 variables).
              </div>
            </div>
          </Panel>
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <Panel
          title={`${isPlatformAdmin ? 'ALL ' : isManager ? "MY COMPANY'S " : 'MY '}WHATSAPP MESSAGES · ${msgs.length}`}
          right={
            <Input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search…"
              style={{ width: 220, padding: '5px 8px', fontSize: 13 }}
            />
          }
        >
          {shown.length === 0 ? (
            <Empty>NO WHATSAPP MESSAGES YET</Empty>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>WHEN</Th>
                  <Th>WAY</Th>
                  <Th>PERSON</Th>
                  <Th>SHIPMENT</Th>
                  <Th>MESSAGE</Th>
                  <Th>STATUS</Th>
                </tr>
              </thead>
              <tbody>
                {shown.map(m => (
                  <tr key={m.id}>
                    <Td style={{ whiteSpace: 'nowrap', fontFamily: mono, fontSize: 12 }}>
                      {new Date(m.created_at).toLocaleString()}
                    </Td>
                    <Td>
                      <Badge color={m.direction === 'in' ? C.green : C.blue}>
                        {m.direction === 'in' ? '← IN' : 'OUT →'}
                      </Badge>
                    </Td>
                    <Td>{m.users?.full_name || fmtPhone(m.phone)}</Td>
                    <Td>
                      {m.shipment_id ? (
                        <Link href={`/shipments/${m.shipment_id}`} style={{ color: C.blue }}>
                          {m.shipments?.reference || 'open'}
                        </Link>
                      ) : (
                        <span style={{ color: C.faint }}>—</span>
                      )}
                    </Td>
                    <Td style={{ maxWidth: 520 }}>
                      {m.event && EVENT_LABEL[m.event] && (
                        <span style={{ ...meta, marginRight: 6 }}>{EVENT_LABEL[m.event]}</span>
                      )}
                      <span style={{ whiteSpace: 'pre-wrap' }}>{m.body}</span>
                      {m.media_path && (
                        <button
                          type="button"
                          onClick={() => openFile(m.media_path!)}
                          style={{
                            marginLeft: 6,
                            background: 'none',
                            border: 'none',
                            color: C.blue,
                            cursor: 'pointer',
                            fontSize: 13,
                          }}
                        >
                          📎 {m.media_name}
                        </button>
                      )}
                    </Td>
                    <Td>
                      <Badge color={STATUS_COLOR[m.status] || C.muted}>
                        {m.status.replace('_', ' ').toUpperCase()}
                      </Badge>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </div>
  )
}
