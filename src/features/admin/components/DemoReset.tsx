'use client'
// RESET DEMO: visitors of TRY A DEMO edit the demo organizations; this puts back what they changed (core.demo_change).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Btn, C, errMsg, exo, useToast } from '@/shared/ui/kit'
import { demoReset, demoState } from '../data/admin'

type State = { changes: number; reset_at: string | null }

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
    flash('The demo is as it was before the visitors.')
    await load()
  }

  return (
    <div style={{ padding: '16px 20px' }}>
      {node}
      <p style={{ fontFamily: exo, fontSize: 13, color: C.sec, margin: '0 0 16px' }}>
        Visitors who come in with Try a demo can edit the demo organizations. RESET DEMO puts back everything they
        changed. Changes made by people who signed in with a password stay.
      </p>
      <NoAnswer why={why} again={load} />
      {state && (
        <>
          <Line name="Changes of visitors since the last reset">{state.changes}</Line>
          <Line name="Last reset">{state.reset_at ? new Date(state.reset_at).toLocaleString() : '—'}</Line>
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
