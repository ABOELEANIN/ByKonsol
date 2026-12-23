'use client'

import type { Db } from '@/infra/supabase/types'
import { errorText } from '@/shared/lib/format'
import { useState, useEffect } from 'react'
import { mdxAccessDefaults, mdxImport } from '../data/masterData'
import { Drawer, Btn, C, exo, Field, Select, mono, Badge } from '@/shared/ui/kit'
import { loadXLSX, isCompanyAccess, gc } from './masterTablesShared'
import type { Cell, Col, Access } from './masterTablesShared'

// ─── Import from the MyLogistics Master Data Excel (or any workbook) ────────
export interface Plan {
  code: string
  title: string
  grp: string
  kind: string
  key: string[]
  cols: Col[]
  rows: Cell[][]
  header: string[]
  pick: boolean
  position: number
  perCo: boolean
}

export function ImportDrawer({
  supabase,
  flash,
  companies,
  onClose,
  onDone,
}: {
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  companies: { id: string; name: string }[]
  onClose: () => void
  onDone: () => void
}) {
  const [plans, setPlans] = useState<Plan[]>([])
  const [owner, setOwner] = useState('')
  const [matrix, setMatrix] = useState<Record<string, Access>>({})
  useEffect(() => {
    mdxAccessDefaults(supabase).then(({ data }) =>
      setMatrix(
        Object.fromEntries(
          ((data || []) as unknown as ({ code: string } & Access)[]).map(m => [
            m.code,
            { lm: m.lm, int: m.int, ext: m.ext },
          ]),
        ),
      ),
    )
  }, [supabase])
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState('')
  const [fileName, setFileName] = useState('')

  async function readFile(f: File) {
    setProg('Reading the workbook…')
    setFileName(f.name)
    try {
      const XLSX = await loadXLSX()
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' })
      // IDX sheet (MyLogistics export): CODE, TABLE, GROUP, TYPE, KEY, RECORDS …
      const meta: Record<string, { title: string; grp: string; kind: string; key: string[]; pos: number }> = {}
      if (wb.Sheets.IDX) {
        const aoa: Cell[][] = XLSX.utils.sheet_to_json(wb.Sheets.IDX, { header: 1, defval: '' })
        const h = aoa.findIndex(r => String(r[0]).trim() === 'CODE')
        aoa.slice(h + 1).forEach((r, i) => {
          const code = String(r[0] || '').trim()
          if (!code) return
          meta[code] = {
            title: String(r[1] || code),
            grp: String(r[2] || 'Custom'),
            kind: String(r[3] || 'Lookup'),
            key: String(r[4] || '')
              .split('+')
              .map(s => s.trim())
              .filter(Boolean),
            pos: i,
          }
        })
      }
      const codes = wb.SheetNames.filter((n: string) => n !== 'IDX' && n !== 'REL' && /^[A-Z0-9_]{2,12}$/.test(n))
      const out: Plan[] = []
      for (const code of codes) {
        const aoa: Cell[][] = XLSX.utils.sheet_to_json(wb.Sheets[code], { header: 1, defval: '', raw: true })
        if (!aoa.length) continue
        const header = aoa[0].map(x => String(x).trim()).filter(Boolean)
        if (!header.length) continue
        const rows = aoa.slice(1).filter(r => r.some(v => v !== '' && v !== null))
        const m = meta[code] || { title: code, grp: 'Custom', kind: 'Lookup', key: [header[0]], pos: 900 + out.length }
        const cols: Col[] = header.map((n: string, ci: number) => {
          const vals = rows.map(r => r[ci]).filter(v => v !== '' && v !== null && v !== undefined)
          const num = vals.length > 0 && vals.every(v => typeof v === 'number')
          const yn = vals.length > 0 && vals.every(v => v === 'Y' || v === 'N')
          const pref = n.endsWith('_CODE') ? n.slice(0, -5) : ''
          const ref = pref && pref !== code && (meta[pref] || codes.includes(pref)) ? pref : undefined
          return { n, t: num ? 'number' : yn ? 'yesno' : 'text', ...(ref ? { ref } : {}) } as Col
        })
        const key = m.key.length && m.key.every(k => header.includes(k)) ? m.key : [header[0]]
        out.push({
          code,
          title: m.title,
          grp: m.grp,
          kind: m.kind,
          key,
          cols,
          rows,
          header,
          pick: m.kind !== 'Transaction',
          position: m.pos,
          perCo: false,
        })
      }
      setPlans(out.sort((a, b) => a.position - b.position))
      setProg(out.length ? '' : 'No table sheets found in this workbook.')
    } catch (e) {
      setProg(errorText(e) || 'Could not read the file')
    }
  }

  const perCo = (p: Plan) => !!matrix[p.code] && isCompanyAccess(matrix[p.code])
  async function run() {
    const todo = plans.filter(p => p.pick)
    if (!todo.length) return
    if (todo.some(perCo) && !owner) return flash('Choose the organization that owns the per-organization tables', false)
    setBusy(true)
    let done = 0,
      tablesDone = 0
    const totalRows = todo.reduce((s, p) => s + p.rows.length, 0)
    try {
      for (const p of todo) {
        const def = {
          code: p.code,
          title: p.title,
          grp: p.grp,
          kind: p.kind,
          cols: p.cols,
          key_cols: p.key,
          position: p.position,
          source: 'mdm',
        }
        const recs = p.rows
          .map(r => {
            const d: Record<string, Cell> = {}
            p.header.forEach((h, i) => {
              const v = r[i]
              if (v !== '' && v !== null && v !== undefined) d[h] = v
            })
            return { k: p.key.map(k => String(d[k] ?? '').trim()).join('|'), d }
          })
          .filter(x => x.k.replace(/\|/g, ''))
        const p_tenant = perCo(p) ? owner : null
        if (!recs.length) {
          const { error } = await mdxImport(supabase, { p_def: def, p_rows: [], p_tenant })
          if (error) throw error
        }
        for (let i = 0; i < recs.length; i += 500) {
          const { error } = await mdxImport(supabase, { p_def: def, p_rows: recs.slice(i, i + 500), p_tenant })
          if (error) throw new Error(`${p.code}: ${error.message}`)
          done += Math.min(500, recs.length - i)
          setProg(
            `Importing ${p.code} (${tablesDone + 1} of ${todo.length}) · ${done.toLocaleString()} of ${totalRows.toLocaleString()} rows…`,
          )
        }
        tablesDone++
      }
      setProg(`Done: ${tablesDone} tables, ${done.toLocaleString()} rows imported.`)
      flash(`Imported ${tablesDone} tables`)
      onDone()
    } catch (e) {
      setProg(errorText(e) || 'Import failed')
      flash(errorText(e) || 'Import failed', false)
    }
    setBusy(false)
  }

  const picked = plans.filter(p => p.pick)
  return (
    <Drawer
      open
      onClose={() => !busy && onClose()}
      width={620}
      kicker="PORTAL SUPER ADMIN"
      title="Import master data"
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CLOSE
          </Btn>
          <Btn onClick={run} disabled={busy || !picked.length}>
            {busy ? 'IMPORTING…' : `IMPORT ${picked.length} TABLE${picked.length === 1 ? '' : 'S'}`}
          </Btn>
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
        Choose the workbook from <b>MyLogistics Master Data → Export Excel</b> (or any workbook with one sheet per
        table, first row = column names). Access follows Section 6: reference tables go into the shared Portal library;
        tables marked <b>PER ORGANIZATION</b> (external organizations, goods &amp; services, locations, budget, orders…)
        are loaded as the chosen organization&apos;s own rows. Rows with the same key are updated; nothing is deleted.
      </div>
      <Field label="ORGANIZATION THAT OWNS THE PER-ORGANIZATION TABLES">
        <Select
          value={owner}
          onChange={setOwner}
          placeholder="Choose an organization…"
          options={companies.map(c => ({ value: c.id, label: c.name }))}
        />
      </Field>
      <input
        type="file"
        accept=".xlsx,.xls,.xlsm,.csv"
        disabled={busy}
        onChange={e => e.target.files?.[0] && readFile(e.target.files[0])}
        style={{ fontFamily: exo, fontSize: 13, color: C.sec }}
      />
      {fileName && <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{fileName}</div>}
      {prog && <div style={{ fontFamily: mono, fontSize: 12, color: '#38BDF8', letterSpacing: '0.01em' }}>{prog}</div>}
      {plans.length > 0 && (
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
          <div style={{ display: 'flex', gap: 8, padding: 8, borderBottom: `1px solid ${C.border}`, background: C.bg }}>
            <Btn small variant="ghost" onClick={() => setPlans(plans.map(p => ({ ...p, pick: true })))}>
              ALL
            </Btn>
            <Btn
              small
              variant="ghost"
              onClick={() => setPlans(plans.map(p => ({ ...p, pick: p.kind !== 'Transaction' })))}
            >
              MASTER DATA ONLY
            </Btn>
            <Btn small variant="ghost" onClick={() => setPlans(plans.map(p => ({ ...p, pick: false })))}>
              NONE
            </Btn>
          </div>
          <div style={{ maxHeight: 420, overflowY: 'auto' }}>
            {plans.map((p, i) => (
              <label
                key={p.code}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 10px',
                  borderBottom: `1px solid ${C.border}`,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={p.pick}
                  disabled={busy}
                  onChange={e => setPlans(plans.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)))}
                />
                <span style={{ fontFamily: mono, fontSize: 12, color: gc(p.grp), width: 36 }}>{p.code}</span>
                <span style={{ fontFamily: exo, fontSize: 13, color: C.text, flex: 1 }}>{p.title}</span>
                {perCo(p) && <Badge color="#22C55E">PER ORGANIZATION</Badge>}
                <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                  {p.grp.toUpperCase()} · {p.kind.toUpperCase()}
                </span>
                <span style={{ fontFamily: mono, fontSize: 12, color: C.sec, width: 64, textAlign: 'right' }}>
                  {p.rows.length.toLocaleString()}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </Drawer>
  )
}
