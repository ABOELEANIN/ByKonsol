'use client'
/** WhatsApp and WeCom messages filed on a shipment (alerts, replies, photos, documents), a card for each. Hidden when there are none. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { momentText } from '@/shared/lib/when'
import { listWhatsApp, whatsAppMediaUrl } from '../data/messages'
import { CollapseCard } from '@/shared/ui/Collapse'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Badge, C, mono, useToast } from '@/shared/ui/kit'
import { rowsOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { Sign } from '@/shared/ui/Sign'

type Channel = 'whatsapp' | 'wecom'
const CARDS: { channel: Channel; title: string }[] = [
  { channel: 'whatsapp', title: 'WHATSAPP' },
  { channel: 'wecom', title: 'WECOM' },
]

type Msg = {
  id: string
  channel: Channel
  direction: 'in' | 'out'
  body: string | null
  event: string | null
  created_at: string
  phone: string | null
  media_name: string | null
  media_path: string | null
  users: { full_name: string } | null
  wecom_contacts: { nickname: string | null; display_name: string | null } | null
}

const personOf = (m: Msg) =>
  m.users?.full_name ||
  m.wecom_contacts?.display_name ||
  m.wecom_contacts?.nickname ||
  (m.phone ? `+${m.phone}` : 'WeChat')

export default function ShipmentWhatsApp({ shipmentId }: { shipmentId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(async () => {
    const newest = latest()
    const answer = await listWhatsApp(supabase, shipmentId)
    if (!newest()) return
    setWhy(unread(answer))
    setMsgs(rowsOf<Msg>(answer.data))
  }, [supabase, shipmentId, latest])
  useEffect(() => {
    load()
  }, [load])
  const open = async (p: string) => {
    const answer = await whatsAppMediaUrl(supabase, p)
    if (answer.data) window.open(answer.data.signedUrl, '_blank', 'noopener')
    else flash(unread(answer), false)
  }
  return (
    <>
      {node}
      <NoAnswer why={why} again={load} />
      {CARDS.map(c => (
        <MessageCard key={c.channel} {...c} msgs={msgs.filter(m => m.channel === c.channel)} onFile={open} />
      ))}
    </>
  )
}

function MessageCard({
  channel,
  title,
  msgs,
  onFile,
}: {
  channel: Channel
  title: string
  msgs: Msg[]
  onFile: (path: string) => void
}) {
  if (msgs.length === 0) return null
  return (
    <CollapseCard
      id={`shipment-${channel}`}
      style={{ padding: '16px 20px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 10 }}
      header={
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
          }}
        >
          {title} · {msgs.length}
        </div>
      }
    >
      {msgs.map(m => (
        <div
          key={m.id}
          style={{
            display: 'flex',
            gap: 10,
            padding: '6px 0',
            borderTop: `1px solid ${C.border}`,
            alignItems: 'flex-start',
          }}
        >
          <Badge color={m.direction === 'in' ? C.green : C.blue}>{m.direction === 'in' ? '← IN' : 'OUT →'}</Badge>
          {m.event === 'help' && <Badge color={C.red}>NEEDS HELP</Badge>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: C.sec, whiteSpace: 'pre-wrap' }}>
              {m.body}
              {m.media_path && (
                <button
                  type="button"
                  onClick={() => onFile(m.media_path!)}
                  style={{
                    marginInlineStart: 6,
                    background: 'none',
                    border: 'none',
                    color: C.blue,
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  <Sign name="attachment" /> {m.media_name}
                </button>
              )}
            </div>
            <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginTop: 2 }}>
              {personOf(m)} · {momentText(m.created_at)}
            </div>
          </div>
        </div>
      ))}
    </CollapseCard>
  )
}
