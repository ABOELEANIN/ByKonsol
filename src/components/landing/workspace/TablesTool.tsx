import { useState } from 'react'
import { csvBlob } from '@/shared/lib/csv'
import { changedAt, FIELD_TYPES, tableCsv, taken, type FieldType, type Table } from './model'
import { Heading, Line, Pick, SmallForm } from './parts'
import type { WorkspaceModel } from './useWorkspace'

function saveCsv(t: Table) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(csvBlob(tableCsv(t)))
  link.download = 'MyLogistics-table.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function Sheet({ t, change }: { t: Table; change: (next: Partial<Table>) => void }) {
  const type = (r: number, c: number, value: string) =>
    change({ rows: t.rows.map((row, i) => (i === r ? row.map((v, j) => (j === c ? value : v)) : row)) })
  return (
    <div className="sheet" role="region" aria-label="Current table" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {t.cols.map(c => (
              <th scope="col" key={c.name}>
                {c.name}
              </th>
            ))}
            <th scope="col">Row</th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((row, r) => (
            <tr key={r}>
              {row.map((v, c) => (
                <td key={c}>
                  <input
                    aria-label={`${t.cols[c].name} · ${r + 1}`}
                    type={t.cols[c].type}
                    step="any"
                    value={v}
                    onChange={e => type(r, c, e.target.value)}
                  />
                </td>
              ))}
              <td>
                <button type="button" onClick={() => change({ rows: t.rows.filter((_, i) => i !== r) })}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The visitor's own registers, with typed columns */
export function TablesTool({ m }: { m: WorkspaceModel }) {
  const { tables, changeTables, say } = m
  const [active, setActive] = useState(0)
  const t = tables[active]
  const change = (next: Partial<Table>) => changeTables(changedAt(tables, active, next))
  const addColumn = (name: string, type: FieldType) => {
    const known = t.cols.map(c => c.name)
    const problem = !name ? 'Enter a name to continue.' : taken(known, name) ? 'Choose a unique column name.' : ''
    if (problem) say(problem)
    else change({ cols: [...t.cols, { name, type }], rows: t.rows.map(r => [...r, '']) })
    return !problem
  }
  const addTable = (name: string, first: string) => {
    const known = tables.map(x => x.name)
    const problem =
      !name || !first ? 'Enter a name to continue.' : taken(known, name) ? 'Choose a unique table name.' : ''
    if (problem) say(problem)
    else {
      changeTables([...tables, { name, cols: [{ name: first, type: 'text' }], rows: [['']] }])
      setActive(tables.length)
    }
    return !problem
  }
  return (
    <>
      <Heading
        title="Custom tables"
        text="Create a register, add typed columns and edit cells directly. Scroll across to see more columns."
      />
      <div className="row">
        <label>
          Current table
          <select value={active} onChange={e => setActive(Number(e.target.value))}>
            {tables.map((x, i) => (
              <option key={x.name} value={i}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Sheet t={t} change={change} />
      <div className="row">
        <button type="button" onClick={() => change({ rows: [...t.rows, t.cols.map(() => '')] })}>
          + Add row
        </button>
        <button type="button" onClick={() => saveCsv(t)}>
          Export CSV
        </button>
      </div>
      <SmallForm save="Add column" onSave={typed => addColumn(typed('name'), typed('type') as FieldType)}>
        <Line label="Column name" name="name" />
        <Pick label="Field type" name="type" options={FIELD_TYPES} />
      </SmallForm>
      <SmallForm save="Create table" onSave={typed => addTable(typed('name'), typed('first'))}>
        <Line label="New table name" name="name" />
        <Line label="First column" name="first" defaultValue="Reference" />
      </SmallForm>
    </>
  )
}
