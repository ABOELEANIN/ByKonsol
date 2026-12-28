'use client'

import { Empty, Panel, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { PAGE, useItemsList } from '../hooks/useItemsList'
import { EntryNote } from '@/shared/ui/EntryNote'
import { ItemDrawer } from './item/ItemDrawer'
import { ItemUpload } from './ItemUpload'
import { ItemsPager, ItemsTable } from './list/ItemsTable'
import { ItemsFilters, ItemsHeader } from './list/ItemsTop'
import { SOURCE_ONLY } from '../lib/itemForm'

// Items screen on the new data layer (schema item, through fn_items_page / fn_item_meta / fn_item_save).
// Every save is copied back to Master Data (mdx_rows ITM) by the database, so older screens keep working.

const NONE_MATCH = 'NO GOODS & SERVICES MATCH'
const NONE_YET = 'NO GOODS & SERVICES YET'

export default function ItemsClient({
  isPlatformAdmin,
  initialQ,
  initialCompany,
}: {
  isPlatformAdmin: boolean
  initialQ?: string
  initialCompany?: string
}) {
  const { flash, node: toast } = useToast()
  const m = useItemsList({ isPlatformAdmin, initialQ, initialCompany, flash })
  const { rows, loading, total, edit } = m

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <ItemsHeader m={m} />
      <EntryNote
        mode={m.ways.mode}
        manual="Goods & services are entered by hand only. Uploading is switched off in Settings."
        source={SOURCE_ONLY}
      />
      <Panel>
        <ItemsFilters m={m} />
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 290px)' }}>
          {m.why ? (
            <NoAnswer why={m.why} again={m.load} />
          ) : rows.length === 0 ? (
            <Empty>{loading ? 'LOADING…' : m.filtered ? NONE_MATCH : NONE_YET}</Empty>
          ) : (
            <ItemsTable rows={rows} cols={m.cols} allView={m.allView} onOpen={m.open} sorting={m.sorting} />
          )}
        </div>
        {total > PAGE && <ItemsPager m={m} />}
      </Panel>

      {m.uploading && m.meta && (
        <ItemUpload
          meta={m.meta}
          supabase={m.supabase}
          tenant={m.tenant}
          onClose={() => m.setUploading(false)}
          onDone={m.load}
        />
      )}
      {edit && (
        <ItemDrawer
          row={edit.row}
          meta={edit.meta}
          supabase={m.supabase}
          flash={flash}
          tenant={edit.row ? edit.row.tenant_id : m.tenant}
          onClose={m.close}
          onSaved={() => {
            m.close()
            m.load()
          }}
        />
      )}
    </div>
  )
}
