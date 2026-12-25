'use client'
import { Btn, C, Input, Select, exo, mono } from '@/shared/ui/kit'
import type { TableDesign } from '../../hooks/useTableDesign'
import {
  columnName,
  withColumn,
  withKey,
  withMoved,
  withNewColumn,
  withoutColumn,
  type DraftCol,
} from '../../lib/tableDesign'
import { TYPE_LABEL, miniBtn, type ColType, type Tbl } from '../masterTablesShared'

function ColumnRow({ c, m, tables }: { c: DraftCol; m: TableDesign; tables: Tbl[] }) {
  const { t, setT } = m
  const set = (change: Partial<DraftCol>) => setT(now => withColumn(now, c.id, change))
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '26px 1fr 96px 110px auto',
        gap: 6,
        alignItems: 'center',
        background: C.bg,
        border: `1px solid ${C.border}`,
        borderRadius: 6,
        padding: 6,
      }}
    >
      <label title="Key column" style={{ cursor: 'pointer', textAlign: 'center' }}>
        <input
          type="checkbox"
          checked={t.keys.includes(c.id)}
          disabled={!c.n}
          onChange={e => setT(now => withKey(now, c.id, e.target.checked))}
        />
      </label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <Input
          value={c.n}
          placeholder="COLUMN_NAME"
          onChange={e => set({ n: columnName(e.target.value) })}
          style={{ padding: '6px 8px', fontSize: 13 }}
        />
        {c.t === 'list' && (
          <Input
            value={c.choices}
            placeholder="Choices, comma separated"
            onChange={e => set({ choices: e.target.value })}
            style={{ padding: '6px 8px', fontSize: 13 }}
          />
        )}
      </div>
      <Select
        value={c.t}
        onChange={v => set({ t: v as ColType })}
        options={(Object.keys(TYPE_LABEL) as ColType[]).map(k => ({ value: k, label: TYPE_LABEL[k] }))}
        style={{ padding: '6px 8px', fontSize: 13 }}
      />
      <Select
        value={c.ref || ''}
        onChange={v => set({ ref: v || undefined })}
        placeholder="No link"
        options={tables.filter(x => x.code !== t.code).map(x => ({ value: x.code, label: `→ ${x.code}` }))}
        style={{ padding: '6px 8px', fontSize: 13 }}
      />
      <div style={{ display: 'flex', gap: 2 }}>
        <button
          type="button"
          title="Required"
          onClick={() => set({ req: !c.req })}
          style={{ ...miniBtn, color: c.req ? '#F97316' : C.faint }}
        >
          *
        </button>
        <button type="button" title="Move up" onClick={() => setT(now => withMoved(now, c.id, -1))} style={miniBtn}>
          ↑
        </button>
        <button type="button" title="Move down" onClick={() => setT(now => withMoved(now, c.id, 1))} style={miniBtn}>
          ↓
        </button>
        <button
          type="button"
          title="Remove column"
          onClick={() => setT(now => withoutColumn(now, c.id))}
          style={{ ...miniBtn, color: C.red }}
        >
          ×
        </button>
      </div>
    </div>
  )
}

/** The columns of the table: name, type, link to another table, required, order, and which ones make the key. */
export function ColumnsField({ m, tables }: { m: TableDesign; tables: Tbl[] }) {
  const { t } = m
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em' }}>
          COLUMNS · TICK 🔑 FOR THE KEY
        </span>
        <span style={{ marginInlineStart: 'auto' }}>
          <Btn small variant="ghost" onClick={() => m.setT(withNewColumn)}>
            + COLUMN
          </Btn>
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {t.cols.map(c => (
          <ColumnRow key={c.id} c={c} m={m} tables={tables} />
        ))}
      </div>
      {!m.isNew && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginTop: 8 }}>
          Renaming or removing a column does not change values already stored in rows; changing the key does not re-key
          existing rows.
        </div>
      )}
    </div>
  )
}
