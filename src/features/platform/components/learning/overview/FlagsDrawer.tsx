'use client'
import Link from '@/shared/lib/nav'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Drawer, Empty, errMsg, exo, mono } from '@/shared/ui/kit'
import { learnLegalFlags, learnLegalReview } from '../../../data/platform'
import type { LegalUpdate } from '../../../lib/aiManager'

/** The shipments that a legal update touches, to be reviewed one by one */
export function FlagsDrawer({ u, onClose }: { u: LegalUpdate; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [rows, setRows] = useState<
    { shipment_id: string; reference: string; company: string; status: string }[] | null
  >(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await learnLegalFlags(supabase, { p_update: u.id })
    if (error) return setErr(errMsg(error))
    setErr('')
    setRows(data || [])
  }, [supabase, u.id])
  useEffect(() => {
    load()
  }, [load])
  const mark = async (s: string, reviewed: boolean) => {
    const { error } = await learnLegalReview(supabase, { p_update: u.id, p_shipment: s, p_reviewed: reviewed })
    if (error) setErr(errMsg(error))
    else load()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="FLAGGED SHIPMENTS"
      title={u.title}
      width={560}
      footer={
        <Btn variant="ghost" onClick={onClose}>
          CLOSE
        </Btn>
      }
    >
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
      {!rows ? (
        !err && <Empty>LOADING…</Empty>
      ) : rows.length === 0 ? (
        <Empty>NONE</Empty>
      ) : (
        rows.map(r => (
          <div
            key={r.shipment_id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              borderBottom: `1px solid ${C.border}`,
              padding: '8px 0',
            }}
          >
            <div style={{ flex: 1 }}>
              <Link href={`/shipments/${r.shipment_id}`} style={{ fontFamily: exo, fontSize: 14, color: C.blue }}>
                {r.reference}
              </Link>
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{r.company}</div>
            </div>
            {r.status === 'open' ? (
              <Btn small onClick={() => mark(r.shipment_id, true)}>
                MARK REVIEWED
              </Btn>
            ) : (
              <Btn small variant="ghost" onClick={() => mark(r.shipment_id, false)}>
                REOPEN
              </Btn>
            )}
          </div>
        ))
      )}
    </Drawer>
  )
}
