'use client'
// MY ACCOUNT SETTINGS on ALL SETTINGS (docs/adr/0130): who is signed in, and the nested cards this person wants to see. The ticks belong to the
// person and not to the organization: they hide or show a card and change nothing that is set in it.
import { Fragment, useState, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { SettingsCard, SettingsGroups } from '@/shared/ui/SettingsCard'
import { errMsg, Switch, useToast } from '@/shared/ui/kit'
import { saveHiddenCards } from '../data/account'

/** A nested card. `id` is its address on the page (`/settings?open=<id>`). */
type Part = { id: string; name: string; note?: string; card: ReactNode }

const pop = "'Poppins',sans-serif"
type Props = { user: string; hidden: string[]; parts: Part[]; children: ReactNode }
export function MyAccount({ user, hidden: saved, parts, children }: Props) {
  const { flash, node } = useToast()
  const [hidden, setHidden] = useState(saved)
  const [busy, setBusy] = useState(false)
  async function flip(id: string) {
    const next = hidden.includes(id) ? hidden.filter(x => x !== id) : [...hidden, id]
    setBusy(true)
    const { error } = await saveHiddenCards(createClient(), user, next)
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setHidden(next)
    flash('Saved')
  }
  return (
    <SettingsCard id="account" icon="my-profile" title="MY ACCOUNT SETTINGS" holds={parts.map(p => p.id)}>
      {children}
      <div style={{ padding: '14px 20px 6px', borderTop: '1px solid var(--byk-border)' }}>
        <div style={{ fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)', marginBottom: 12 }}>
          Choose which cards you see below. This is only for you, and hiding a card changes none of its settings.
        </div>
        {parts.map(p => (
          <div key={p.id} style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
            <Switch on={!hidden.includes(p.id)} onClick={() => void flip(p.id)} label={p.name} disabled={busy} />
            <span style={{ fontFamily: pop, fontSize: 13, color: 'var(--byk-text)' }}>{p.name}</span>
            {p.note && <span style={{ fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' }}>{p.note}</span>}
          </div>
        ))}
      </div>
      <SettingsGroups>
        {parts.map(p => !hidden.includes(p.id) && <Fragment key={p.id}>{p.card}</Fragment>)}
      </SettingsGroups>
      {node}
    </SettingsCard>
  )
}
