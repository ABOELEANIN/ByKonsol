'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/infra/supabase/client'
import { recentNotifications } from '../data/reads'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { Badge, C, Panel, exo, mono } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'

interface Note {
  id: string
  title: string
  message: string | null
  created_at: string
  shipment_id: string | null
  link_ss: string | null
  user_ids: string[]
}

/** To the step or the shipment of a message; a message about the organization itself has no link. */
function NoteLink({ note: { link_ss, shipment_id } }: { note: Note }) {
  if (!link_ss && !shipment_id) return null
  return (
    <Link
      href={link_ss ? `/portal/${link_ss}` : `/shipments/${shipment_id}`}
      style={{ fontFamily: mono, fontSize: 12, color: C.blue, textDecoration: 'none', whiteSpace: 'nowrap' }}
    >
      {link_ss ? 'OPEN →' : 'SHIPMENT →'}
    </Link>
  )
}

/** Messages sent by workflows: approvals waiting for me, Notify boxes, emails delivered in-app. */
export default function NotificationsPanel() {
  const [supabase] = useState(createClient)
  const [notes, setNotes] = useState<Note[]>([])
  const [me, setMe] = useState<string | null>(null)
  const [open, setOpen] = useState(true)
  const [why, setWhy] = useState('')
  const ask = useLatest()

  const load = useCallback(async () => {
    const latest = ask()
    const [{ data: u }, answer] = await Promise.all([supabase.auth.getUser(), recentNotifications(supabase)])
    if (!latest()) return
    setWhy(unread(answer)) // an approval that waits for this person must not be missed
    if (answer.error) return
    setMe(u.user?.id || null)
    setNotes((answer.data || []) as Note[])
  }, [ask, supabase])
  useEffect(() => {
    load()
  }, [load])

  if (why) return <NoAnswer why={why} again={load} />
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
                <NoteLink note={n} />
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )
}
