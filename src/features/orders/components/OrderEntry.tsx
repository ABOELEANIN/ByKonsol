'use client'
// How sales orders and purchase orders come into an organization (18 Dec 2026): by hand, read from a source, or both. Two groups of the card ENTRY SETTINGS
// (docs/adr/0128); at least one way stays on for each. The Orders screens follow it.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { getEntryMode } from '@/shared/data/entryMode'
import { unread } from '@/shared/lib/answers'
import type { EntryMode } from '@/shared/lib/entryMode'
import { EntryIntro, EntryWays } from '@/shared/ui/EntryWays'
import { Btn, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import type { SignName } from '@/shared/ui/Sign'
import { saveEntryMode } from '../data/entryMode'

const WORDS = {
  manual: 'Users can add and edit orders by hand.',
  source: 'Users can upload orders from files (order form, Excel, CSV, PDF read by AI).',
  last: 'At least one way of entering orders must stay on',
}
type Kind = 'so' | 'po'
const GROUPS: { kind: Kind; id: string; icon: SignName; title: string; what: string; intro: string }[] = [
  {
    ...{ kind: 'so', id: 'sales-order-entry', icon: 'sales-orders', title: 'SALES ORDER ENTRY SETTINGS' },
    ...{ what: 'SALES ORDERS', intro: 'How sales orders are entered in this organization.' },
  },
  {
    ...{ kind: 'po', id: 'purchase-order-entry', icon: 'purchase-orders', title: 'PURCHASE ORDER ENTRY SETTINGS' },
    ...{ what: 'PURCHASE ORDERS', intro: 'How purchase orders are entered in this organization.' },
  },
]
type Modes = Record<Kind, EntryMode>

/** Only the organization's Logistics Manager sees them, and the Portal Super Admin for the `company` they picked. */
export default function OrderEntrySettings({ company }: { company?: string }) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [now, setNow] = useState<Modes>({ po: 'BOTH', so: 'BOTH' })
  const [saved, setSaved] = useState<Modes | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const answer = await getEntryMode(supabase, company ?? null)
    setWhy(unread(answer))
    if (!answer.data) return
    const modes = { po: answer.data.po_mode, so: answer.data.so_mode }
    setNow(modes)
    setSaved(modes)
    setCanEdit(!!answer.data.can_edit)
  }, [company, supabase])
  useEffect(() => {
    void load()
  }, [load])
  if (why && !saved) return <NoAnswer why={why} again={() => void load()} />
  if (!canEdit || !saved) return null
  /** Both are kept in one row: the other kind of order goes along as it was saved, not as it is being changed */
  async function save(kind: Kind, before: Modes) {
    const next = { ...before, [kind]: now[kind] }
    setBusy(true)
    const { data, error } = await saveEntryMode(supabase, { p_po: next.po, p_so: next.so, p_company: company })
    setBusy(false)
    if (error) return flash(error.message, false)
    setSaved({ po: data.po_mode, so: data.so_mode })
    flash('Order entry settings saved')
  }
  return (
    <>
      {GROUPS.map(({ kind, id, icon, title, what, intro }) => (
        <SettingsCard key={id} id={id} icon={icon} title={title} inside>
          <EntryIntro>
            <span>{intro}</span> <span>Applies to every user of the organization.</span>
          </EntryIntro>
          <EntryWays
            {...{ words: WORDS, title: what, val: now[kind], flash }}
            set={m => setNow({ ...now, [kind]: m })}
          />
          <div style={{ padding: '12px 20px', display: 'flex', justifyContent: 'flex-end' }}>
            <Btn disabled={busy || now[kind] === saved[kind]} onClick={() => void save(kind, saved)}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </div>
        </SettingsCard>
      ))}
      {node}
    </>
  )
}
