'use client'
import { useState } from 'react'
import { Btn, C, Empty, Input, exo, mono } from '@/shared/ui/kit'
import { Chevron } from '@/shared/ui/Collapse'
import type { MasterTablesM } from '../../hooks/useMasterTables'
import { gc, type Me, type Tbl } from '../masterTablesShared'
import { NoAnswer } from '@/shared/ui/NoAnswer'

const NEW_TABLE: Tbl = {
  id: '',
  code: '',
  title: '',
  grp: 'Custom',
  kind: 'Lookup',
  descr: '',
  cols: [
    { n: 'CODE', t: 'text', req: true },
    { n: 'NAME', t: 'text' },
  ],
  key_cols: ['CODE'],
  scope: 'portal',
  tenant_id: null,
  position: 999,
  source: 'custom',
  access: { lm: 'R', int: 'R', ext: 'R' },
}

const groupOf = (t: Tbl) => (t.scope === 'company' ? 'Organization · ' : '') + t.grp

function GroupOfTables({ name, tables: items, m }: { name: string; tables: Tbl[]; m: MasterTablesM }) {
  const [closed, setClosed] = useState(true)
  const color = gc(items[0]?.grp || 'Custom')
  const selId = m.sel?.id
  return (
    <div>
      <div
        role="presentation"
        onClick={() => setClosed(!closed)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '8px 12px 4px',
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        <Chevron collapsed={closed} color={color} size={9} onClick={() => setClosed(!closed)} />
        <span style={{ fontFamily: mono, fontSize: 11, color, letterSpacing: '0.03em' }}>{name.toUpperCase()}</span>
        <span style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginInlineStart: 'auto' }}>
          {items.length}
        </span>
      </div>
      {!closed &&
        items.map(t => {
          const on = t.id === selId
          return (
            <button
              key={t.id}
              onClick={() => m.choose(t.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                textAlign: 'start',
                paddingBlock: '6px',
                paddingInline: '28px 12px',
                border: 'none',
                borderInlineStart: `2px solid ${on ? color : 'transparent'}`,
                background: on ? `${color}14` : 'transparent',
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  fontFamily: mono,
                  fontSize: 12,
                  color: on ? color : C.sec,
                  width: 34,
                  flexShrink: 0,
                }}
              >
                {t.code}
              </span>
              <span
                style={{
                  fontFamily: exo,
                  fontSize: 13,
                  color: on ? C.text : C.sec,
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {t.title}
              </span>
              <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                {m.counts ? (m.counts[t.id] || 0).toLocaleString() : '…'}
              </span>
            </button>
          )
        })}
    </div>
  )
}

/** The lists on the left, by group, with a search. */
export function TableList({ m, me }: { m: MasterTablesM; me: Me }) {
  const { tables } = m
  const [listQ, setListQ] = useState('')
  const visible = tables.filter(
    t => !listQ || (t.code + ' ' + t.title + ' ' + t.grp).toLowerCase().includes(listQ.toLowerCase()),
  )
  const groups = Array.from(new Set(visible.map(groupOf)))
  return (
    <aside
      style={{
        width: 270,
        flexShrink: 0,
        borderInlineEnd: `1px solid ${C.border}`,
        background: C.surface,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      <div
        style={{
          padding: 12,
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <Input value={listQ} onChange={e => setListQ(e.target.value)} placeholder={`Search ${tables.length} tables…`} />
        {me.isSuperAdmin && !m.only && (
          <div style={{ display: 'flex', gap: 6 }}>
            <Btn small onClick={() => m.design.open(NEW_TABLE)}>
              + NEW TABLE
            </Btn>
            <Btn small variant="ghost" color="#A855F7" onClick={() => m.setImportOpen(true)}>
              ⇪ IMPORT EXCEL
            </Btn>
          </div>
        )}
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
        <NoAnswer why={m.failed} again={m.loadTables} />
        {tables.length === 0 && m.asked && !m.failed && (
          <Empty>NO TABLES YET{me.isSuperAdmin ? ' — IMPORT THE MASTER DATA EXCEL OR CREATE ONE' : ''}</Empty>
        )}
        {groups.map(g => (
          <GroupOfTables key={g} name={g} tables={visible.filter(t => groupOf(t) === g)} m={m} />
        ))}
      </div>
    </aside>
  )
}
