'use client'
import { Btn, C, Input, exo, mono } from '@/shared/ui/kit'
import type { DirectorDeskState } from '../../hooks/useDirectorDesk'
import { LISTS, type ListTab } from '../../lib/directorLists'
import { NewOrder, NewShared } from '../DirectorForms'
import { GOLD, card, lab, td, th, type Co } from '../directorShared'

type Part = { m: DirectorDeskState; tab: ListTab; cos: Co[] }
function ListTable({ m, tab, cos }: Part) {
  const { columns, key, page } = LISTS[tab]
  const name = new Map(cos.map(c => [c.id, c.name]))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={th}>ORGANIZATION</th>
          {columns.map(c => (
            <th key={c.head} style={th}>
              {c.head}
            </th>
          ))}
          <th style={th}></th>
        </tr>
      </thead>
      <tbody>
        {m.list.rows.map((r, i) => (
          <tr key={key(r, i)}>
            <td style={{ ...td, color: GOLD, whiteSpace: 'nowrap' }}>{name.get(r.tenant_id) || ''}</td>
            {columns.map(c => (
              <td key={c.head} style={c.code ? { ...td, fontFamily: mono } : td}>
                {c.show(r)}
              </td>
            ))}
            <td style={td}>
              <Btn small variant="ghost" color={GOLD} disabled={m.busy} onClick={() => m.actAs(r.tenant_id, page(r))}>
                WORK ON IT
              </Btn>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The form for a new record of the open list */
function Adding({ m, tab, cos }: Part) {
  if (tab === 'SHIPMENTS') return null
  if (tab === 'PURCHASE ORDERS' || tab === 'SALES ORDERS')
    return (
      <NewOrder cos={cos} start={m.co} sales={tab === 'SALES ORDERS'} busy={m.busy} go={(id, to) => m.actAs(id, to)} />
    )
  return <NewShared kind={tab} cos={cos} start={m.co} onDone={() => m.list.load()} />
}
function countOf({ busy, list: { total } }: DirectorDeskState) {
  if (busy) return 'LOADING…'
  return total === null ? '' : `${total.toLocaleString()} ROWS`
}

/** One list over the organizations: search, a new record, and the rows. */
export function DeskList({ m, tab, cos }: Part) {
  const { rows, total } = m.list
  return (
    <div style={card}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 280 }}>
          <Input value={m.q} placeholder="Search" onChange={e => m.setQ(e.target.value)} />
        </div>
        <span style={{ ...lab }}>{countOf(m)}</span>
        {total !== null && total > rows.length && (
          <span
            style={{ fontFamily: exo, fontSize: 12, color: C.faint }}
          >{`Showing the first ${rows.length}. Search to narrow the list.`}</span>
        )}
        {tab !== 'SHIPMENTS' && (
          <div style={{ marginInlineStart: 'auto' }}>
            <Btn small color={GOLD} disabled={m.busy} onClick={() => m.setAdding(a => !a)}>
              {m.adding ? 'CLOSE' : '+ NEW'}
            </Btn>
          </div>
        )}
      </div>
      {m.adding && <Adding m={m} tab={tab} cos={cos} />}
      <div style={{ overflowX: 'auto' }}>
        <ListTable m={m} tab={tab} cos={cos} />
        {!m.busy && !m.list.failed && rows.length === 0 && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: 12 }}>Nothing found.</div>
        )}
      </div>
    </div>
  )
}
