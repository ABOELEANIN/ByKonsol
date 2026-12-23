'use client'

import { Empty, useToast } from '@/shared/ui/kit'
import { useMasterTables } from '../hooks/useMasterTables'
import { ImportDrawer } from './ImportDrawer'
import ListFooter from './ListFooter'
import { PAGE, PLATFORM, type Me } from './masterTablesShared'
import { RowDrawer } from './RowDrawer'
import { TableDesigner } from './TableDesigner'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { RowsTable } from './tables/RowsTable'
import { TableHead } from './tables/TableHead'
import { TableList } from './tables/TableList'

type Props = {
  me: Me
  /** show just these Master Data table codes, in this order */
  only?: string[]
  /** table code and row search to open with */
  initial?: string
  initialQ?: string
}

export default function MasterTables({ me, ...first }: Props) {
  const { flash, node: toast } = useToast()
  const m = useMasterTables({ me, flash, ...first })
  const { sel, rows, form, design, supabase, tables, companies } = m
  return (
    <div className="byk-split" style={{ flex: 1, display: 'flex', minHeight: 0 }}>
      {toast}
      <TableList m={m} me={me} />
      <section style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {!sel ? (
          <Empty>SELECT A TABLE</Empty>
        ) : (
          <>
            <TableHead m={m} sel={sel} me={me} />
            <div style={{ flex: 1, overflow: 'auto' }}>
              <NoAnswer why={m.rowsFailed} again={m.loadRows} />
              {rows.length > 0 ? (
                <RowsTable m={m} sel={sel} rows={rows} />
              ) : (
                !m.rowsFailed && <Empty>{m.loading ? 'LOADING…' : m.q ? 'NO ROWS MATCH' : 'NO ROWS YET'}</Empty>
              )}
            </div>
            <ListFooter code={sel.code} offset={m.offset} total={m.total} page={PAGE} setOffset={m.setOffset} />
          </>
        )}
      </section>

      {sel && form.row && (
        <RowDrawer
          t={sel}
          tables={tables}
          supabase={supabase}
          editRow={form.row}
          setEditRow={v => (v ? form.change(() => v) : form.close())}
          canWrite={m.canWrite}
          companies={companies}
          showCompany={m.perOrganization && !form.row.row}
          assignable={sel.access && Object.values(sel.access).includes('A') && m.canWrite}
          myTenant={me.tenant_id}
          isAdmin={me.isPlatformAdmin}
          busy={m.busy}
          onSave={m.saveRow}
          onDelete={m.deleteRow}
        />
      )}
      {design.row && (
        <TableDesigner
          initial={design.row}
          tables={tables}
          companies={companies}
          supabase={supabase}
          flash={flash}
          onClose={design.close}
          onSaved={m.designed}
        />
      )}
      {m.importOpen && (
        <ImportDrawer
          supabase={supabase}
          flash={flash}
          companies={companies.filter(c => c.id !== PLATFORM)}
          onClose={() => m.setImportOpen(false)}
          onDone={m.changed}
        />
      )}
    </div>
  )
}
