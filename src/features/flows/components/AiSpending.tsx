'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { whyNot } from '@/shared/lib/answers'
import { Btn, C, Field, Input, mono } from '@/shared/ui/kit'
import { aiLimitSet, aiSpending } from '../data/flow'

type Spending = { spent: number; limit: number; own: boolean; can_set: boolean }

/** What the AI cost an organization this month and its limit (public.fn_ai_spending); a portal admin changes the limit. */
export function AiSpending({
  organization,
  flash,
}: {
  organization: string
  flash: (m: string, ok?: boolean) => void
}) {
  const supabase = createClient()
  const [now, setNow] = useState<Spending | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data } = await aiSpending(supabase, { p_tenant: organization })
    setNow(data)
    setTyped(data ? String(data.limit) : '')
  }, [organization, supabase])
  useEffect(() => {
    load()
  }, [load])

  async function save(usd: number | null) {
    setBusy(true)
    const refused = whyNot(await aiLimitSet(supabase, { p_tenant: organization, p_usd: usd }))
    setBusy(false)
    if (refused) return flash(refused, false)
    flash('Saved')
    load()
  }
  if (!now) return null
  const part = now.limit > 0 ? now.spent / now.limit : 1
  const color = part >= 1 ? C.red : part >= 0.8 ? C.amber : C.green
  const amount = Number(typed)
  const wrong = !typed.trim() || !(amount >= 0)

  return (
    <Field label="AI COST THIS MONTH (USD)">
      <div style={{ display: 'grid', gap: 8 }}>
        <div translate="no" style={{ fontFamily: mono, fontSize: 15, color }}>
          {`$${now.spent.toFixed(2)} / $${now.limit.toFixed(2)}`}
        </div>
        <div style={{ height: 6, borderRadius: 3, background: C.border }}>
          <div style={{ width: `${Math.min(100, part * 100)}%`, height: 6, borderRadius: 3, background: color }} />
        </div>
        <div style={{ fontSize: 13, color: C.faint }}>
          At 80% the logistics managers get a message. At 100% the AI stops until next month.
        </div>
        {now.can_set && (
          <div style={{ display: 'flex', gap: 8 }}>
            <Input
              type="number"
              min={0}
              value={typed}
              onChange={e => setTyped(e.target.value)}
              aria-label="Monthly limit (USD)"
            />
            <Btn small disabled={busy || wrong || amount === now.limit} onClick={() => save(amount)}>
              SAVE
            </Btn>
            {now.own && (
              <Btn small variant="ghost" color={C.muted} disabled={busy} onClick={() => save(null)}>
                USE THE GENERAL LIMIT
              </Btn>
            )}
          </div>
        )}
      </div>
    </Field>
  )
}
