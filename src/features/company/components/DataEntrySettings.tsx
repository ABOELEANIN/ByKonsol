'use client'
// How goods & services, bills of material, external organizations and locations & sites come into an organization, one group
// each in the card ENTRY SETTINGS (docs/adr/0128): by hand, read from a source (a filled form), or both. The database keeps to it (public.fn_data_entry_check).
import Link from '@/shared/lib/nav'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { getEntryMode, saveDataEntry } from '@/shared/data/entryMode'
import { unread } from '@/shared/lib/answers'
import { modeIn, type DataKind, type EntryMode } from '@/shared/lib/entryMode'
import { EntryIntro, EntryWays } from '@/shared/ui/EntryWays'
import { Btn, C, mono, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import type { SignName } from '@/shared/ui/Sign'

type Card = {
  id: string
  icon: SignName
  title: string
  intro: string
  what: string
  words: { manual: string; source: string; last: string }
  links: { href: string; text: string }[]
}
const last = 'At least one way must stay on'
const CARDS: Record<DataKind, Card> = {
  ITM: {
    ...{ id: 'goods-entry', icon: 'item-entry-settings', title: 'GOODS & SERVICES ENTRY SETTINGS' },
    ...{ what: 'GOODS & SERVICES', intro: 'How goods & services are entered in this organization.' },
    words: {
      manual: 'Users can add and edit goods & services by hand.',
      source: 'Users can upload goods & services from a filled form (Excel or CSV).',
      last,
    },
    links: [
      { href: '/admin/goods&services', text: 'GOODS & SERVICES →' },
      { href: '/admin/goods&services/setup', text: 'GOODS & SERVICES SETUP, PRICES & STOCK →' },
    ],
  },
  BOM: {
    ...{ id: 'bom-entry', icon: 'bom-entry-settings', title: 'BILL OF MATERIAL ENTRY SETTINGS' },
    ...{ what: 'BILLS OF MATERIAL', intro: 'How bills of material are entered in this organization.' },
    words: {
      manual: 'Users can add and edit bills of material by hand.',
      source: 'Users can upload bills of material from a filled form (Excel or CSV).',
      last,
    },
    links: [{ href: '/admin/goods&services/recipes', text: 'BILL OF MATERIAL & GOODS/SERVICE TYPES →' }],
  },
  EXT: {
    ...{ id: 'external-organization-entry', icon: 'external-organization-entry-settings' },
    title: 'EXTERNAL ORGANIZATION ENTRY SETTINGS',
    ...{ what: 'EXTERNAL ORGANIZATIONS', intro: 'How external organizations are entered in this organization.' },
    words: {
      manual: 'Users can add and edit external organizations by hand.',
      source: 'Users can upload external organizations from a filled form (Excel or CSV).',
      last,
    },
    links: [{ href: '/external-organizations', text: 'EXTERNAL ORGANIZATIONS →' }],
  },
  LOC: {
    ...{ id: 'location-entry', icon: 'location-entry-settings', title: 'LOCATIONS & SITES ENTRY SETTINGS' },
    ...{ what: 'LOCATIONS & SITES', intro: 'How locations & sites are entered in this organization.' },
    words: {
      manual: 'Users can add and edit locations & sites by hand.',
      source: 'Users can upload locations & sites from a filled form (Excel or CSV).',
      last,
    },
    links: [{ href: '/admin/locations', text: 'LOCATIONS & SITES →' }],
  },
}

/** Only the organization's Logistics Manager sees it, and the Portal Super Admin for the `company` they picked. */
export default function DataEntrySettings({ kind, company }: { kind: DataKind; company?: string }) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [mode, setMode] = useState<EntryMode>('BOTH')
  const [saved, setSaved] = useState<EntryMode | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const card = CARDS[kind]

  const load = useCallback(async () => {
    const answer = await getEntryMode(supabase, company ?? null)
    setWhy(unread(answer))
    if (!answer.data) return
    setMode(modeIn(answer.data, kind))
    setSaved(modeIn(answer.data, kind))
    setCanEdit(!!answer.data.can_edit)
  }, [company, kind, supabase])
  useEffect(() => {
    void load()
  }, [load])

  if (why && !saved) return <NoAnswer why={why} again={() => void load()} />
  if (!canEdit || !saved) return null
  async function save() {
    setBusy(true)
    const { data, error } = await saveDataEntry(supabase, { p_kind: kind, p_mode: mode, p_company: company })
    setBusy(false)
    if (error) return flash(error.message, false)
    setSaved(modeIn(data, kind))
    flash('Entry settings saved')
  }
  return (
    <SettingsCard id={card.id} icon={card.icon} title={card.title} inside>
      <EntryIntro>
        <span>{card.intro}</span> <span>Applies to every user of the organization.</span>
      </EntryIntro>
      <EntryWays title={card.what} val={mode} set={setMode} flash={flash} words={card.words} />
      <div style={{ padding: '12px 20px', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        {card.links.map(l => (
          <Link key={l.href} href={l.href} style={{ fontFamily: mono, fontSize: 12, color: C.sec }}>
            {l.text}
          </Link>
        ))}
        <span style={{ marginInlineStart: 'auto' }}>
          <Btn disabled={busy || mode === saved} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </span>
      </div>
      {node}
    </SettingsCard>
  )
}
