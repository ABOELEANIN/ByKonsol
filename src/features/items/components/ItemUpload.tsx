'use client'
import type { Db } from '@/infra/supabase/types'
import type { Json } from '@/infra/supabase/database.types'
import { SheetUpload } from '@/shared/ui/SheetUpload'
import { itemsImport } from '../data/items'
import type { Meta } from '../lib/itemForm'
import { itemCols, itemRecords } from '../lib/itemSheet'

type Props = { meta: Meta; supabase: Db; tenant: string | null; onClose: () => void; onDone: () => void }
/** Goods and services from a filled form */
export function ItemUpload({ meta, supabase, tenant, onClose, onDone }: Props) {
  const cols = itemCols(meta)
  return (
    <SheetUpload
      title="Upload goods & services"
      kicker={(meta.organization_name || '').toUpperCase()}
      form="Goods & Services"
      cols={cols}
      records={rows => itemRecords(rows, cols)}
      send={rows => itemsImport(supabase, { p_tenant: tenant, p_items: rows as Json })}
      batch={100}
      note="A new code is added. A code that is there already is updated: an empty cell leaves what is there."
      onClose={onClose}
      onDone={onDone}
    />
  )
}
