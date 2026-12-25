'use client'

import { Empty, useToast } from '@/shared/ui/kit'
import { useMasterTables, type MasterTablesM } from '../hooks/useMasterTables'
import { ImportDrawer } from './ImportDrawer'
import ListFooter from './ListFooter'
import { PAGE, PLATFORM, type Me, type Tbl } from './masterTablesShared'
import { RowDrawer } from './RowDrawer'
import { TableDesigner } from './TableDesigner'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { LocationUpload } from './tables/LocationUpload'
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

function Rows({ m, sel }: { m: MasterTablesM; sel: Tbl }) {
  const none = m.q ? 'NO ROWS MATCH' : 'NO ROWS YET'
  return (
    <>
      <NoAnswer why={m.rowsFailed} again={m.loadRows} />
      {m.rows.length > 0 ? (
        <RowsTable m={m} sel={sel} rows={m.rows} />
      ) : (
        !m.rowsFailed && <Empty>{m.loading ? 'LOADING…' : none}</Empty>
      )}
    </>
  )
}

export default function MasterTables({ me, ...first }: Props) {
  const { flash, node: toast } = useToast()
  const m = useMasterTables({ me, flash, ...first })
  const { sel, form, design, supabase, tables, companies } = m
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
              <Rows m={m} sel={sel} />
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
          assignable={m.canWrite && Object.values(sel.access || {}).includes('A')}
          myTenant={me.tenant_id}
          isAdmin={me.isPlatformAdmin}
          busy={m.busy}
          onSave={m.saveRow}
          onDelete={m.deleteRow}
        />
      )}
      <LocationUpload m={m} />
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
