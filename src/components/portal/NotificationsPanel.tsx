'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Badge, C, Panel, exo, mono } from '@/components/ui/kit'

interface Note {
  id: string
  title: string
  message: string | null
  created_at: string
  shipment_id: string
  link_ss: string | null
  user_ids: string[]
}

/** Messages sent by workflows: approvals waiting for me, Notify boxes, emails delivered in-app. */
export default function NotificationsPanel() {
  const supabase = createClient()
  const [notes, setNotes] = useState<Note[]>([])
  const [me, setMe] = useState<string | null>(null)
  const [open, setOpen] = useState(true)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data: u } = await supabase.auth.getUser()
      const { data } = await supabase
        .from('workflow_notifications')
        .select('id,title,message,created_at,shipment_id,link_ss,user_ids')
        .gte('created_at', new Date(Date.now() - 14 * 86400000).toISOString())
        .order('created_at', { ascending: false })
        .limit(15)
      if (!alive) return
      setMe(u.user?.id || null)
      setNotes((data || []) as Note[])
    })()
    return () => {
      alive = false
    }
  }, [supabase])

  if (!notes.length) return null
  return (
    <Panel
      title={`NOTIFICATIONS · ${notes.length}`}
      style={{ marginBottom: 16 }}
      right={
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          style={{
            background: 'none',
            border: 'none',
            color: C.faint,
            cursor: 'pointer',
            fontFamily: mono,
            fontSize: 12,
          }}
        >
          {open ? 'HIDE' : 'SHOW'}
        </button>
      }
    >
      {open && (
        <div>
          {notes.map(n => {
            const approval = n.title.startsWith('Approval needed')
            const mine = !!me && n.user_ids?.includes(me)
            return (
              <div
                key={n.id}
                style={{
                  display: 'flex',
                  gap: 12,
                  alignItems: 'flex-start',
                  padding: '9px 16px',
                  borderBottom: `1px solid ${C.border}`,
                }}
              >
                <Badge color={approval ? '#EC4899' : C.green}>{approval ? 'APPROVAL' : 'NOTICE'}</Badge>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: exo, fontSize: 14, color: C.text }}>
                    {n.title}
                    {mine && approval ? <span style={{ color: '#EC4899' }}> · for you</span> : null}
                  </div>
                  {n.message && <div style={{ fontSize: 13, color: C.sec, marginTop: 2 }}>{n.message}</div>}
                </div>
                <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, whiteSpace: 'nowrap' }}>
                  {new Date(n.created_at).toLocaleString()}
                </span>
                <Link
                  href={n.link_ss ? `/portal/${n.link_ss}` : `/shipments/${n.shipment_id}`}
                  style={{
                    fontFamily: mono,
                    fontSize: 12,
                    color: C.blue,
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {n.link_ss ? 'OPEN →' : 'SHIPMENT →'}
                </Link>
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )
}
