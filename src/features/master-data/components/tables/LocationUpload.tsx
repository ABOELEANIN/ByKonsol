'use client'
import { useState } from 'react'
import type { Json } from '@/infra/supabase/database.types'
import { Field, Select } from '@/shared/ui/kit'
import { SheetUpload } from '@/shared/ui/SheetUpload'
import { locationsImport } from '../../data/masterData'
import type { MasterTablesM } from '../../hooks/useMasterTables'
import { locationCols, locationRecords } from '../../lib/locationSheet'
import type { Tbl } from '../masterTablesShared'

function Upload({ m, sel }: { m: MasterTablesM; sel: Tbl }) {
  const [tenant, setTenant] = useState(m.writeTenant)
  const cols = locationCols(sel.cols)
  return (
    <SheetUpload
      title="Upload locations & sites"
      kicker={tenant ? m.companyName(tenant).toUpperCase() : ''}
      form="Locations & Sites"
      cols={cols}
      records={rows => locationRecords(rows, cols)}
      send={rows => locationsImport(m.supabase, { p_tenant: tenant, p_rows: rows as Json })}
      batch={100}
      note="A new code is added. A code that is there already is updated: an empty cell leaves what is there."
      wait={tenant ? '' : 'Choose the organization first.'}
      options={
        m.perOrganization && (
          <Field label="ORGANIZATION" required>
            <Select
              value={tenant}
              onChange={setTenant}
              placeholder="—"
              options={m.companies.map(c => ({ value: c.id, label: c.name }))}
            />
          </Field>
        )
      }
      onClose={() => m.setUploading(false)}
      onDone={m.changed}
    />
  )
}

/** Locations and sites from a filled form, when it is asked for. An admin chooses whose they are. */
export const LocationUpload = ({ m }: { m: MasterTablesM }) => m.sel && m.uploading && <Upload m={m} sel={m.sel} />
