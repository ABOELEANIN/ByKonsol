'use client'

import type { Db } from '@/infra/supabase/types'
import { errorText } from '@/shared/lib/format'
import { useCallback, useEffect, useState } from 'react'
import { mdxAccessDefaults, mdxImport } from '../data/masterData'
import { Drawer, Btn, C, exo, Field, Select, mono, Badge } from '@/shared/ui/kit'
import { rowsOf } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { loadXLSX, isCompanyAccess, gc } from './masterTablesShared'
import type { Access } from './masterTablesShared'
import { plansOf, type Plan } from '../lib/workbookPlan'

// ─── Import from the MyLogistics Master Data Excel (or any workbook) ────────
const defOf = (p: Plan) => ({
  code: p.code,
  title: p.title,
  grp: p.grp,
  kind: p.kind,
  cols: p.cols,
  key_cols: p.key,
  position: p.position,
  source: 'mdm',
})

/** Which tables belong to one organization */
function useAccessRules(supabase: Db) {
  // null until it is known which tables belong to one organization: before that nothing may be imported
  const [matrix, setMatrix] = useState<Record<string, Access> | null>(null)
  const [failed, setFailed] = useState('')
  const readAccess = useCallback(
    () =>
      mdxAccessDefaults(supabase).then(({ data, error }) => {
        setFailed(error ? errorText(error) : '')
        if (error) return
        const known = rowsOf<{ code: string } & Access>(data)
        setMatrix(Object.fromEntries(known.map(m => [m.code, { lm: m.lm, int: m.int, ext: m.ext }])))
      }),
    [supabase],
  )
  useEffect(() => {
    readAccess()
  }, [readAccess])
  return { matrix, failed, readAccess }
}

type PlanListProps = {
  plans: Plan[]
  setPlans: (next: Plan[]) => void
  busy: boolean
  perCo: (p: Plan) => boolean
}
/** The tables of the workbook, to choose which ones go in */
function PlanList({ plans, setPlans, busy, perCo }: PlanListProps) {
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ display: 'flex', gap: 8, padding: 8, borderBottom: `1px solid ${C.border}`, background: C.bg }}>
        <Btn small variant="ghost" onClick={() => setPlans(plans.map(p => ({ ...p, pick: true })))}>
          ALL
        </Btn>
        <Btn small variant="ghost" onClick={() => setPlans(plans.map(p => ({ ...p, pick: p.kind !== 'Transaction' })))}>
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
  )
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
  const { matrix, failed, readAccess } = useAccessRules(supabase)
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState('')
  const [fileName, setFileName] = useState('')

  async function readFile(f: File) {
    setBusy(true)
    setPlans([]) // nothing of the file before may be imported under the name of this one
    setProg('Reading the workbook…')
    setFileName(f.name)
    try {
      const XLSX = await loadXLSX()
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' })
      const cells = (name: string) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true })
      const found = plansOf(Object.fromEntries(wb.SheetNames.map(name => [name, cells(name)])))
      setPlans(found)
      setProg(found.length ? '' : 'No table sheets found in this workbook.')
    } catch (e) {
      setProg(errorText(e) || 'Could not read the file')
    }
    setBusy(false)
  }

  const perCo = (p: Plan) => !!matrix?.[p.code] && isCompanyAccess(matrix[p.code])
  /** One table, 500 rows at a time; `took` hears how many rows went in */
  async function importTable(p: Plan, took: (rows: number) => void) {
    const p_def = defOf(p)
    const p_tenant = perCo(p) ? owner : null
    // a list without rows is made too
    for (let i = 0; i < Math.max(1, p.rows.length); i += 500) {
      const { error } = await mdxImport(supabase, { p_def, p_rows: p.rows.slice(i, i + 500), p_tenant })
      if (error) throw new Error(`${p.code}: ${error.message}`)
      took(Math.min(500, p.rows.length - i))
    }
  }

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
        await importTable(p, rows => {
          done += rows
          setProg(
            `Importing ${p.code} (${tablesDone + 1} of ${todo.length}) · ${done.toLocaleString()} of ${totalRows.toLocaleString()} rows…`,
          )
        })
        tablesDone++
      }
      setProg(`Done: ${tablesDone} tables, ${done.toLocaleString()} rows imported.`)
      flash(`Imported ${tablesDone} tables`)
      onDone()
    } catch (e) {
      const why = errorText(e) || 'Import failed'
      setProg(why)
      flash(why, false)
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
          <Btn onClick={run} disabled={busy || !matrix || !picked.length}>
            {busy && plans.length ? 'IMPORTING…' : `IMPORT ${picked.length} TABLE${picked.length === 1 ? '' : 'S'}`}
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
      <NoAnswer why={failed} again={readAccess} />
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
        aria-label="Choose file"
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = '' // the same file can be chosen again after it was corrected
          if (file) readFile(file)
        }}
        style={{ fontFamily: exo, fontSize: 13, color: C.sec }}
      />
      {fileName && <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{fileName}</div>}
      {prog && <div style={{ fontFamily: mono, fontSize: 12, color: '#38BDF8', letterSpacing: '0.01em' }}>{prog}</div>}
      {plans.length > 0 && <PlanList {...{ plans, setPlans, busy, perCo }} />}
    </Drawer>
  )
}
