'use client'
// PO/SO entry mode per company (18 Dec 2026): MANUAL / SOURCE / BOTH.
// v2 (18 Dec): two on/off switches per order type; at least one stays on.
// Set by the company's Logistics Manager on the Settings page; the Orders screens follow it.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { getEntryMode } from '@/shared/data/entryMode'
import { unread } from '@/shared/lib/answers'
import type { EntryMode } from '@/shared/lib/entryMode'
import { EntryIntro, EntryWays } from '@/shared/ui/EntryWays'
import { Btn, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { saveEntryMode } from '../data/entryMode'

const WORDS = {
  manual: 'Users can add and edit orders by hand.',
  source: 'Users can upload orders from files (order form, Excel, CSV, PDF read by AI).',
  last: 'At least one way of entering orders must stay on',
}

/** Settings page section. Only the organization's Logistics Manager sees it, and the Portal Super Admin for the `company` they picked. */
export default function OrderEntrySettings({ company }: { company?: string }) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [po, setPo] = useState<EntryMode>('BOTH')
  const [so, setSo] = useState<EntryMode>('BOTH')
  const [saved, setSaved] = useState<{ po: EntryMode; so: EntryMode } | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const answer = await getEntryMode(supabase, company ?? null)
    setWhy(unread(answer))
    const data = answer.data
    if (!data) return
    setPo(data.po_mode)
    setSo(data.so_mode)
    setSaved({ po: data.po_mode, so: data.so_mode })
    setCanEdit(!!data.can_edit)
  }, [company, supabase])
  useEffect(() => {
    void load()
  }, [load])
  if (why && !saved) return <NoAnswer why={why} again={() => void load()} />
  if (!canEdit || !saved) return null
  async function save() {
    setBusy(true)
    const { data, error } = await saveEntryMode(supabase, { p_po: po, p_so: so, p_company: company })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    setSaved({ po: data.po_mode, so: data.so_mode })
    flash('Order entry settings saved')
  }
  const dirty = po !== saved.po || so !== saved.so
  return (
    <SettingsCard id="order-entry" icon="order-entry-settings" title="ORDER ENTRY SETTINGS">
      <EntryIntro>
        How purchase orders and sales orders are entered in this organization. Applies to every user of the
        organization.
      </EntryIntro>
      <EntryWays words={WORDS} title="PURCHASE ORDERS" val={po} set={setPo} flash={flash} />
      <EntryWays words={WORDS} title="SALES ORDERS" val={so} set={setSo} flash={flash} />
      <div style={{ padding: '12px 20px', display: 'flex', justifyContent: 'flex-end' }}>
        <Btn disabled={busy || !dirty} onClick={save}>
          {busy ? 'SAVING…' : 'SAVE'}
        </Btn>
      </div>
      {node}
    </SettingsCard>
  )
}
