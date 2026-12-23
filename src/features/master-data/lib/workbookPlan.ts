// Which tables an Excel workbook of Master Data holds, and their rows as they are sent to public.mdx_import.
import type { Cell, Col } from '../components/masterTablesShared'

export interface Plan {
  code: string
  title: string
  grp: string
  kind: string
  key: string[]
  cols: Col[]
  rows: { k: string; d: Record<string, Cell> }[]
  pick: boolean
  position: number
}
interface About {
  title: string
  grp: string
  kind: string
  key: string[]
  position: number
}

const empty = (v: Cell | undefined) => v === '' || v === null || v === undefined
const text = (v: Cell | undefined) => (empty(v) ? '' : String(v).trim())

/** The sheet IDX of an export of MyLogistics tells about the others: CODE, TABLE, GROUP, TYPE, KEY … */
function aboutTables(index: Cell[][]): Map<string, About> {
  const head = index.findIndex(r => text(r[0]) === 'CODE')
  const about = new Map<string, About>()
  index.slice(head + 1).forEach((r, position) => {
    const code = text(r[0])
    if (!code) return
    const key = text(r[4])
      .split('+')
      .map(s => s.trim())
      .filter(Boolean)
    about.set(code, {
      title: text(r[1]) || code,
      grp: text(r[2]) || 'Custom',
      kind: text(r[3]) || 'Lookup',
      key,
      position,
    })
  })
  return about
}

function typeOf(values: Cell[]): Col['t'] {
  if (values.length && values.every(v => typeof v === 'number')) return 'number'
  return values.length && values.every(v => v === 'Y' || v === 'N') ? 'yesno' : 'text'
}

/** The tables of a workbook, from its sheets as rows of cells. A column without a name is left out, the ones after it stay in place. */
export function plansOf(sheets: Record<string, Cell[][]>): Plan[] {
  const about = aboutTables(sheets.IDX ?? [])
  const codes = Object.keys(sheets).filter(n => n !== 'IDX' && n !== 'REL' && /^[A-Z0-9_]{2,12}$/.test(n))
  const plans: Plan[] = []
  for (const code of codes) {
    const [top = [], ...body] = sheets[code]
    const columns = top.map((name, at) => ({ name: text(name), at })).filter(c => c.name)
    if (!columns.length) continue
    const lines = body.filter(r => r.some(v => !empty(v)))
    const names = columns.map(c => c.name)
    const cols = columns.map(({ name, at }): Col => {
      const other = name.endsWith('_CODE') ? name.slice(0, -5) : ''
      const linked = other && other !== code && (about.has(other) || codes.includes(other))
      return {
        n: name,
        t: typeOf(lines.map(r => r[at]).filter(v => !empty(v))),
        ...(linked ? { ref: other } : {}),
      }
    })
    const { key: asked, ...known } = about.get(code) ?? {
      ...{ title: code, grp: 'Custom', kind: 'Lookup', key: [], position: 900 + plans.length },
    }
    const key = asked.length && asked.every(k => names.includes(k)) ? asked : [names[0]]
    const rows = lines
      .map(r => {
        const d = Object.fromEntries(columns.filter(c => !empty(r[c.at])).map(c => [c.name, r[c.at]]))
        return { k: key.map(k => text(d[k])).join('|'), d }
      })
      .filter(r => r.k.replace(/\|/g, ''))
    plans.push({ code, ...known, key, cols, rows, pick: known.kind !== 'Transaction' })
  }
  return plans.sort((a, b) => a.position - b.position)
}
