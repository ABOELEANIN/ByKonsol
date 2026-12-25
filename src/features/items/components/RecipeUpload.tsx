'use client'
import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import type { Json } from '@/infra/supabase/database.types'
import { C, exo } from '@/shared/ui/kit'
import { SheetUpload } from '@/shared/ui/SheetUpload'
import { recipesImport } from '../data/items'
import { recipeCols, recipeRecords } from '../lib/recipeSheet'
import type { Meta } from './recipesShared'

type Props = { meta: Meta; supabase: Db; tenant: string | null; onClose: () => void; onDone: () => void }
/** Bills of material from a filled form: as drafts, or approved at once */
export function RecipeUpload({ meta, supabase, tenant, onClose, onDone }: Props) {
  const [approve, setApprove] = useState(false)
  return (
    <SheetUpload
      title="Upload bills of material"
      kicker={(meta.organization_name || '').toUpperCase()}
      form="Bills of Material"
      cols={recipeCols(meta.loss_classes)}
      records={recipeRecords}
      send={rows => recipesImport(supabase, { p_tenant: tenant, p_recipes: rows as Json, p_approve: approve })}
      batch={20}
      note="One row for each component. A bill of material that is approved already is never changed: the file makes its next version."
      options={
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: exo, fontSize: 13, color: C.sec }}>
          <input type="checkbox" checked={approve} onChange={e => setApprove(e.target.checked)} />
          Approve them at once (otherwise they are saved as drafts)
        </label>
      }
      onClose={onClose}
      onDone={onDone}
    />
  )
}
