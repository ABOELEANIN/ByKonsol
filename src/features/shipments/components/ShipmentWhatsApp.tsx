'use client'
/** WhatsApp and WeCom messages filed on a shipment (alerts, replies, photos, documents), a card for each. Hidden when there are none. */
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { listWhatsApp, whatsAppMediaUrl } from '../data/messages'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Badge, C, mono } from '@/shared/ui/kit'
import { rowsOf } from '@/shared/lib/answers'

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
  const [msgs, setMsgs] = useState<Msg[]>([])
  useEffect(() => {
    listWhatsApp(supabase, shipmentId).then(({ data }) => setMsgs(rowsOf<Msg>(data)))
  }, [supabase, shipmentId])
  const open = async (p: string) => {
    const { data } = await whatsAppMediaUrl(supabase, p)
    if (data) window.open(data.signedUrl, '_blank', 'noopener')
  }
  return CARDS.map(c => (
    <MessageCard key={c.channel} {...c} msgs={msgs.filter(m => m.channel === c.channel)} onFile={open} />
  ))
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
            </div>
            <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginTop: 2 }}>
              {personOf(m)} · {new Date(m.created_at).toLocaleString()}
            </div>
          </div>
        </div>
      ))}
    </CollapseCard>
  )
}
