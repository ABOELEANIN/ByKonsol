'use client'
// The demo organizations go back to their starting point every 48 hours (core.fn_demo_reset_job); RESET DEMO does it now.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Btn, C, errMsg, exo, useToast } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'
import { demoReset, demoState } from '../data/admin'

type State = { changes: number; reset_at: string | null; next_at: string }

const Line = ({ name, children }: { name: string; children: ReactNode }) => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-between',
      gap: 16,
      padding: '12px 0',
      borderTop: `1px solid ${C.border}`,
      fontFamily: exo,
      fontSize: 14,
      color: C.text,
    }}
  >
    <span style={{ color: C.sec }}>{name}</span>
    <b>{children}</b>
  </div>
)

export default function DemoReset() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [state, setState] = useState<State | null>(null)
  const [why, setWhy] = useState('')
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const answer = await demoState(supabase)
    setWhy(unread(answer))
    if (answer.data) setState(answer.data as State)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function reset() {
    setBusy(true)
    const { error } = await demoReset(supabase)
    setBusy(false)
    setAsked(false)
    if (error) return flash(errMsg(error), false)
    flash('The demo is back at its starting point.')
    await load()
  }

  return (
    <div style={{ padding: '16px 20px' }}>
      {node}
      <p style={{ fontFamily: exo, fontSize: 13, color: C.sec, margin: '0 0 16px' }}>
        Whatever people change in the demo organizations goes back to the starting point every 48 hours. What they made
        since the last reset is removed. RESET DEMO does it now.
      </p>
      <NoAnswer why={why} again={load} />
      {state && (
        <>
          <Line name="Changes since the last reset">{state.changes}</Line>
          <Line name="Last reset">{state.reset_at ? momentText(state.reset_at) : '—'}</Line>
          <Line name="Next automatic reset">{momentText(state.next_at)}</Line>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', paddingTop: 12 }}>
            {asked && (
              <Btn small variant="ghost" color={C.muted} disabled={busy} onClick={() => setAsked(false)}>
                CANCEL
              </Btn>
            )}
            <Btn small color={C.amber} disabled={busy || !state.changes} onClick={asked ? reset : () => setAsked(true)}>
              {busy ? 'RESETTING THE DEMO…' : asked ? 'YES, RESET THE DEMO' : 'RESET DEMO'}
            </Btn>
          </div>
        </>
      )}
    </div>
  )
}
