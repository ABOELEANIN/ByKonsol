'use client'
// Group EXCHANGE RATE ENTRY SETTINGS of the card ENTRY SETTINGS (docs/adr/0128): turns the daily update of the currency rates on or off. Only portal admins get an answer.
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg, Switch, useToast } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { momentText } from '@/shared/lib/when'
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
      <SettingsCard id="exchange-rates" icon="exchange-rate-settings" title="EXCHANGE RATE ENTRY SETTINGS" inside>
        <NoAnswer why={why} again={load} />
      </SettingsCard>
    ) : null // no portal admin: there is no such group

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
    <SettingsCard id="exchange-rates" icon="exchange-rate-settings" title="EXCHANGE RATE ENTRY SETTINGS" inside>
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
      <Fact label="LAST UPDATE">{s.last_ok_at ? momentText(s.last_ok_at) : '—'}</Fact>
      {!!s.kept?.length && <Fact label="NOT CHANGED, PLEASE CHECK">{s.kept.join(', ')}</Fact>}
      {s.error && <Fact label="LAST PROBLEM">{s.error}</Fact>}
      {node}
    </SettingsCard>
  )
}
