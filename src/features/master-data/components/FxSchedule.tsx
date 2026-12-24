'use client'
// Settings card EXCHANGE RATES: turns the daily update of the currency rates on or off. Only portal admins get an answer.
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg, Switch, useToast } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { fxSchedule, fxScheduleSet } from '../data/fxSchedule'

type Schedule = {
  enabled: boolean
  last_ok_at: string | null
  rate_date: string | null
  kept: string[] | null
  error: string | null
}

const pop = "'Poppins',sans-serif"
const line = '1px solid var(--byk-border)'
const card: CSSProperties = {
  marginBottom: 24,
  background: 'var(--byk-surface)',
  border: line,
  borderRadius: 10,
  overflow: 'hidden',
}
const header: CSSProperties = {
  padding: '12px 20px',
  background: 'var(--byk-bg)',
  borderBottom: line,
  fontFamily: pop,
  fontWeight: 700,
  fontSize: 13,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
}
const small: CSSProperties = { fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' }

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '12px 20px', borderTop: line }}>
      <span style={{ ...small, color: 'var(--byk-sub)', letterSpacing: '0.03em' }}>{label}</span>
      <span style={{ fontFamily: pop, fontSize: 13, color: 'var(--byk-text)' }}>{children}</span>
    </div>
  )
}

export default function FxSchedule() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [s, setS] = useState<Schedule | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const answer = await fxSchedule(supabase)
    setWhy(unread(answer))
    setS(answer.data as Schedule | null)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!s)
    return why ? (
      <div style={card}>
        <div style={header}>EXCHANGE RATES</div>
        <NoAnswer why={why} again={load} />
      </div>
    ) : null // no portal admin: there is no such card

  async function flip(on: boolean) {
    setBusy(true)
    const { data, error } = await fxScheduleSet(supabase, on)
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setS(data as Schedule)
    flash(on ? 'Daily exchange rate update is on' : 'Daily exchange rate update is off')
  }

  return (
    <div style={{ display: 'contents' }}>
      <div style={card}>
        <div style={header}>EXCHANGE RATES</div>
        <div style={{ ...small, padding: '12px 20px', borderBottom: line }}>
          Currency rates to EGP in Master Data, the same for every organization. Source: a free public daily rate.
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 20px' }}>
          <Switch on={s.enabled} onClick={() => flip(!s.enabled)} label="DAILY UPDATE" disabled={busy} />
          <span>
            <span style={{ fontFamily: pop, fontSize: 13, color: 'var(--byk-text)' }}>DAILY UPDATE</span>
            <span style={{ ...small, display: 'block' }}>
              Every day at 04:30 UTC. When it is off, rates change only by hand in Master Data.
            </span>
          </span>
        </div>
        <Fact label="DATE OF THE RATES">{s.rate_date || '—'}</Fact>
        <Fact label="LAST UPDATE">{s.last_ok_at ? new Date(s.last_ok_at).toLocaleString() : '—'}</Fact>
        {!!s.kept?.length && <Fact label="NOT CHANGED, PLEASE CHECK">{s.kept.join(', ')}</Fact>}
        {s.error && <Fact label="LAST PROBLEM">{s.error}</Fact>}
        {node}
      </div>
    </div>
  )
}
