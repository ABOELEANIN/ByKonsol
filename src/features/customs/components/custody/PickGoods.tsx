import { useMemo } from 'react'
import { createClient } from '@/infra/supabase/client'
import { nameOf } from '../../lib/custody'
import { Search as GoodsSearch } from './Search'

/** Goods or services of the organization, found by code or name */
export function PickGoods({ value, set }: { value: string; set: (code: string) => void }) {
  const db = useMemo(() => createClient(), [])
  return (
    <GoodsSearch
      rpc="fn_bom_item_search"
      supabase={db}
      value={value}
      placeholder="Code or name"
      keyOf={h => h.item_code}
      render={h => `${h.item_code} · ${nameOf(h)}`}
      onPick={h => set(h.item_code)}
      onType={() => set('')}
    />
  )
}
