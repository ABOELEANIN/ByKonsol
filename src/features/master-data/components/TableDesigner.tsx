'use client'

import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { insertMasterList, updateMasterList, deleteMasterList } from '../data/tables'
import { errMsg, Drawer, Btn, C, Field, Input, Select, exo, mono } from '@/shared/ui/kit'
import { isCompanyAccess, LV_COLOR, ROLE_COLS, LEVELS, PLATFORM, TYPE_LABEL, miniBtn } from './masterTablesShared'
import type { Tbl, Col, Level, ColType } from './masterTablesShared'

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
  const [t, setT] = useState<Tbl>(initial)
  const isNew = !initial.id
  const up = (p: Partial<Tbl>) => setT({ ...t, ...p })
  const setCol = (i: number, p: Partial<Col>) => up({ cols: t.cols.map((c, j) => (j === i ? { ...c, ...p } : c)) })
  const move = (i: number, d: number) => {
    const c = [...t.cols]
    const j = i + d
    if (j < 0 || j >= c.length) return
    ;[c[i], c[j]] = [c[j], c[i]]
    up({ cols: c })
  }
  const groupsList = Array.from(new Set(['Custom', ...tables.map(x => x.grp)]))

  async function save() {
    const code = t.code.trim().toUpperCase()
    if (!/^[A-Z0-9_]{2,12}$/.test(code)) return flash('Code: 2–12 capital letters, digits or _', false)
    if (!t.title.trim()) return flash('Title is required', false)
    const cols = t.cols.map(c => ({ ...c, n: c.n.trim().toUpperCase().replace(/\s+/g, '_') })).filter(c => c.n)
    if (!cols.length) return flash('Add at least one column', false)
    if (new Set(cols.map(c => c.n)).size !== cols.length) return flash('Column names must be unique', false)
    const key_cols = t.key_cols.filter(k => cols.some(c => c.n === k))
    if (!key_cols.length) return flash('Tick at least one key column', false)
    const rec = {
      code,
      title: t.title.trim(),
      grp: t.grp.trim() || 'Custom',
      kind: t.kind,
      descr: t.descr?.trim() || null,
      cols: cols.map(c => ({
        n: c.n,
        t: c.t,
        ...(c.ref ? { ref: c.ref } : {}),
        ...(c.t === 'list' && c.list?.length ? { list: c.list } : {}),
        ...(c.req ? { req: true } : {}),
      })),
      key_cols,
      access: t.access || { lm: 'R', int: 'R', ext: 'R' },
      tenant_id: isCompanyAccess(t.access) ? t.tenant_id || null : null,
      position: t.position,
      updated_at: new Date().toISOString(),
    }
    const res = isNew
      ? await insertMasterList(supabase, { ...rec, source: 'custom' })
          .select('id')
          .single()
      : await updateMasterList(supabase, t.id, rec).select('id').single()
    if (res.error) return flash(errMsg(res.error), false)
    flash(isNew ? `Table ${code} created` : `Table ${code} saved`)
    onSaved(res.data.id)
  }
  async function remove() {
    if (!window.confirm(`Delete table ${t.code} and ALL its rows? This cannot be undone.`)) return
    const { error } = await deleteMasterList(supabase, t.id)
    if (error) return flash(errMsg(error), false)
    flash(`Table ${t.code} deleted`)
    onSaved(null)
  }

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
            <Btn variant="ghost" color={C.red} onClick={remove}>
              DELETE TABLE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn onClick={save}>{isNew ? 'CREATE TABLE' : 'SAVE TABLE'}</Btn>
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

      <Field label="ACCESS · SECTION 6 OWNERSHIP MATRIX">
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 200px',
              gap: 8,
              alignItems: 'center',
              padding: '8px 12px',
              background: C.bg,
              borderBottom: `1px solid ${C.border}`,
            }}
          >
            <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>Super Admin · Portal Admin</span>
            <span style={{ fontFamily: mono, fontSize: 12, color: LV_COLOR.F }}>FULL (always)</span>
          </div>
          {ROLE_COLS.map(r => (
            <div
              key={r.k}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 200px',
                gap: 8,
                alignItems: 'center',
                padding: '6px 12px',
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              <span style={{ fontFamily: exo, fontSize: 13, color: C.text }}>{r.label}</span>
              <Select
                value={t.access?.[r.k] || 'R'}
                onChange={v => up({ access: { ...(t.access || { lm: 'R', int: 'R', ext: 'R' }), [r.k]: v as Level } })}
                options={LEVELS.map(l => ({ value: l.v, label: l.label }))}
                style={{ padding: '6px 8px', fontSize: 13, color: LV_COLOR[t.access?.[r.k] || 'R'] }}
              />
            </div>
          ))}
          <div style={{ padding: '8px 12px', fontFamily: exo, fontSize: 13, color: C.sec, background: C.bg }}>
            {isCompanyAccess(t.access)
              ? 'Per organization: each organization keeps its own rows (Own organization, Read own and Assigned work on those rows).'
              : 'Portal reference: one shared list for every organization; only portal admins edit it.'}
          </div>
        </div>
      </Field>
      {isCompanyAccess(t.access) && (
        <Field label="ORGANIZATION">
          <Select
            value={t.tenant_id || ''}
            onChange={v => up({ tenant_id: v || null })}
            placeholder="Every organization (each keeps its own rows)"
            options={companies.filter(c => c.id !== PLATFORM).map(c => ({ value: c.id, label: c.name }))}
          />
        </Field>
      )}

      <div>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em' }}>
            COLUMNS · TICK 🔑 FOR THE KEY
          </span>
          <span style={{ marginLeft: 'auto' }}>
            <Btn small variant="ghost" onClick={() => up({ cols: [...t.cols, { n: '', t: 'text' }] })}>
              + COLUMN
            </Btn>
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {t.cols.map((c, i) => (
            <div
              key={i}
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
                  checked={t.key_cols.includes(c.n)}
                  disabled={!c.n}
                  onChange={e =>
                    up({ key_cols: e.target.checked ? [...t.key_cols, c.n] : t.key_cols.filter(k => k !== c.n) })
                  }
                />
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <Input
                  value={c.n}
                  placeholder="COLUMN_NAME"
                  onChange={e => {
                    const n = e.target.value.toUpperCase().replace(/\s+/g, '_')
                    up({
                      cols: t.cols.map((x, j) => (j === i ? { ...x, n } : x)),
                      key_cols: t.key_cols.map(k => (k === c.n ? n : k)),
                    })
                  }}
                  style={{ padding: '6px 8px', fontSize: 13 }}
                />
                {c.t === 'list' && (
                  <Input
                    value={(c.list || []).join(', ')}
                    placeholder="Choices, comma separated"
                    onChange={e =>
                      setCol(i, {
                        list: e.target.value
                          .split(',')
                          .map(s => s.trim())
                          .filter(Boolean),
                      })
                    }
                    style={{ padding: '6px 8px', fontSize: 13 }}
                  />
                )}
              </div>
              <Select
                value={c.t}
                onChange={v => setCol(i, { t: v as ColType })}
                options={(Object.keys(TYPE_LABEL) as ColType[]).map(k => ({ value: k, label: TYPE_LABEL[k] }))}
                style={{ padding: '6px 8px', fontSize: 13 }}
              />
              <Select
                value={c.ref || ''}
                onChange={v => setCol(i, { ref: v || undefined })}
                placeholder="No link"
                options={tables.filter(x => x.code !== t.code).map(x => ({ value: x.code, label: `→ ${x.code}` }))}
                style={{ padding: '6px 8px', fontSize: 13 }}
              />
              <div style={{ display: 'flex', gap: 2 }}>
                <button
                  type="button"
                  title="Required"
                  onClick={() => setCol(i, { req: !c.req })}
                  style={{ ...miniBtn, color: c.req ? '#F97316' : C.faint }}
                >
                  *
                </button>
                <button type="button" title="Move up" onClick={() => move(i, -1)} style={miniBtn}>
                  ↑
                </button>
                <button type="button" title="Move down" onClick={() => move(i, 1)} style={miniBtn}>
                  ↓
                </button>
                <button
                  type="button"
                  title="Remove column"
                  onClick={() =>
                    up({ cols: t.cols.filter((_, j) => j !== i), key_cols: t.key_cols.filter(k => k !== c.n) })
                  }
                  style={{ ...miniBtn, color: C.red }}
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
        {!isNew && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginTop: 8 }}>
            Renaming or removing a column does not change values already stored in rows; changing the key does not
            re-key existing rows.
          </div>
        )}
      </div>
    </Drawer>
  )
}
