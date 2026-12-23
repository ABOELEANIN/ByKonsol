'use client'

import type { Db } from '@/infra/supabase/types'
import { Btn, C, Drawer, Field, Input, Select } from '@/shared/ui/kit'
import { useTableDesign } from '../hooks/useTableDesign'
import { AccessFields } from './designer/AccessFields'
import { ColumnsField } from './designer/ColumnsField'
import type { Tbl } from './masterTablesShared'

// ─── Table designer (Portal Super Admin) ────────────────────────────────────
export function TableDesigner({
  initial,
  tables,
  companies,
  supabase,
  flash,
  onClose,
  onSaved,
}: {
  initial: Tbl
  tables: Tbl[]
  companies: { id: string; name: string }[]
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: (id: string | null) => void
}) {
  const m = useTableDesign({ initial, supabase, flash, onSaved })
  const { t, up, isNew } = m
  const groupsList = Array.from(new Set(['Custom', ...tables.map(x => x.grp)]))

  return (
    <Drawer
      open
      onClose={onClose}
      width={640}
      kicker={isNew ? 'PORTAL SUPER ADMIN' : `${initial.code} · TABLE DESIGN`}
      title={isNew ? 'New table' : t.title}
      footer={
        <>
          {!isNew && (
            <Btn variant="ghost" color={C.red} onClick={m.remove} disabled={m.busy}>
              DELETE TABLE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn onClick={m.save} disabled={m.busy}>
            {isNew ? 'CREATE TABLE' : 'SAVE TABLE'}
          </Btn>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 12 }}>
        <Field label="CODE" required>
          <Input
            value={t.code}
            disabled={!isNew}
            onChange={e => up({ code: e.target.value.toUpperCase() })}
            placeholder="e.g. VSL"
          />
        </Field>
        <Field label="TITLE" required>
          <Input value={t.title} onChange={e => up({ title: e.target.value })} placeholder="e.g. VESSELS" />
        </Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="GROUP">
          <Input value={t.grp} list="grp-list" onChange={e => up({ grp: e.target.value })} />
          <datalist id="grp-list">
            {groupsList.map(g => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </Field>
        <Field label="TYPE">
          <Select
            value={t.kind}
            onChange={v => up({ kind: v })}
            options={['Lookup', 'Master', 'Bridge', 'Transaction'].map(x => ({ value: x, label: x }))}
          />
        </Field>
      </div>
      <Field label="DESCRIPTION">
        <Input value={t.descr || ''} onChange={e => up({ descr: e.target.value })} />
      </Field>

      <AccessFields m={m} companies={companies} />
      <ColumnsField m={m} tables={tables} />
    </Drawer>
  )
}
