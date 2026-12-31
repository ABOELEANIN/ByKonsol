import { useMemo } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Search } from './custody/Search'

type Props = { value: string; placeholder?: string; pick: (uid: string, name: string) => void }
/** Chooses an external organization by its name. Text that is not one of the list counts as nothing chosen. */
export function PartySearch({ value, placeholder, pick }: Props) {
  const db = useMemo(() => createClient(), [])
  return (
    <Search
      rpc="fn_cmp_partner_search"
      supabase={db}
      value={value}
      placeholder={placeholder}
      keyOf={h => h.name}
      render={h => `${h.name} · ${h.country_code || ''}`}
      onPick={h => pick(h.partner_uid ?? '', h.name)}
      onType={() => pick('', '')}
    />
  )
}
