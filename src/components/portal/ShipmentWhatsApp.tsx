'use client'
/** WhatsApp messages filed on a shipment (alerts, replies, photos, documents). Hidden when there are none. */
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { CollapseCard } from '@/components/ui/Collapse'
import { Badge, C, mono } from '@/components/ui/kit'

type Msg = {
  id: string
  direction: 'in' | 'out'
  body: string | null
  event: string | null
  created_at: string
  phone: string
  media_name: string | null
  media_path: string | null
  users: { full_name: string } | null
}

export default function ShipmentWhatsApp({ shipmentId }: { shipmentId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [msgs, setMsgs] = useState<Msg[]>([])
  useEffect(() => {
    supabase
      .from('wa_messages')
      .select('id, direction, body, event, created_at, phone, media_name, media_path, users(full_name)')
      .eq('shipment_id', shipmentId)
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data }) => setMsgs((data || []) as any))
  }, [supabase, shipmentId])
  if (msgs.length === 0) return null
  const open = async (p: string) => {
    const { data } = await supabase.storage.from('whatsapp-media').createSignedUrl(p, 300)
    if (data) window.open(data.signedUrl, '_blank', 'noopener')
  }
  return (
    <CollapseCard
      id="shipment-whatsapp"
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
          WHATSAPP · {msgs.length}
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
                  onClick={() => open(m.media_path!)}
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
              {m.users?.full_name || `+${m.phone}`} · {new Date(m.created_at).toLocaleString()}
            </div>
          </div>
        </div>
      ))}
    </CollapseCard>
  )
}
