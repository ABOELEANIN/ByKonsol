'use client'
import { useRef, useState } from 'react'
import { PrintButton } from '@/features/documents/print'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Btn, useToast } from '@/shared/ui/kit'
import { Hint, nowrap, num, Value, Word } from '@/shared/ui/register'
import { papersFor, type Cell, type Paper, type Papers, type PaperTab, type Table } from '../../lib/papers'
import { font } from './look'

const line = '1px solid var(--byk-border)'
const cell = { padding: '5px 8px', borderBottom: line, textAlign: 'start', verticalAlign: 'top' } as const
const NUMBERS = new Set(['QUANTITY', 'UNIT PRICE', 'VALUE', 'CUSTOMS VALUE', 'NET KG', 'GROSS KG', 'AMOUNT'])
const look = (head: string) => (NUMBERS.has(head) ? { ...cell, ...num } : cell)

const Shown = ({ c }: { c: Cell }) => (typeof c === 'string' ? <Value>{c}</Value> : <Word>{c.word}</Word>)

function Row({ heads, cells, strong }: { heads: string[]; cells: Cell[]; strong?: boolean }) {
  return (
    <tr style={{ fontWeight: strong ? 700 : 400 }}>
      {cells.map((c, i) => (
        <td key={heads[i]} style={look(heads[i])}>
          <Shown c={c} />
        </td>
      ))}
    </tr>
  )
}

function Goods({ t }: { t: Table }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
      <thead>
        <tr>
          {t.heads.map(h => (
            <th key={h} style={look(h)}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {t.rows.map((r, i) => (
          <Row key={i} heads={t.heads} cells={r} />
        ))}
        {t.total && <Row heads={t.heads} cells={t.total} strong />}
      </tbody>
    </table>
  )
}

function Facts({ facts }: { facts: Paper['facts'] }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <tbody>
        {facts.map(([label, value]) => (
          <tr key={label}>
            <th style={{ ...cell, ...nowrap, width: 190, color: 'var(--byk-dim)', fontWeight: 400 }}>{label}</th>
            <td style={cell}>
              <Shown c={value} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

type Flash = ReturnType<typeof useToast>['flash']
function OnePaper({ paper, organization, flash }: { paper: Paper; organization: string; flash: Flash }) {
  const area = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const { title, docType, no, facts, tables, copy, wide } = paper
  return (
    <div style={{ borderBottom: line, padding: '10px 0' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200, fontSize: 14 }}>
          <Word>{title}</Word> <Value>{`· ${no}`}</Value>
        </div>
        <Btn small variant="ghost" onClick={() => setOpen(!open)}>
          {open ? 'HIDE' : 'SHOW'}
        </Btn>
        <PrintButton {...{ area, title, docType, organization, flash }} orient={wide ? 'landscape' : 'portrait'} />
      </div>
      <div hidden={!open} style={{ marginTop: 10, overflowX: 'auto' }}>
        <div ref={area} style={{ fontSize: 13 }}>
          <Facts facts={facts} />
          {tables.map(t => (
            <Goods key={t.heads.join()} t={t} />
          ))}
          {copy && <Hint>Copy for your files. Only the original of the one who issues this paper counts.</Hint>}
        </div>
      </div>
    </div>
  )
}

/** Invoice, packing list, transport document, certificates and declarations of a shipment: to look at, and to print on the paper of the organization. */
export default function PapersCard({ papers, tab = 'DOCUMENTS' }: { papers: Papers | null; tab?: PaperTab }) {
  const { flash, node } = useToast()
  if (!papers) return null
  const { title, list } = papersFor(papers, tab)
  return (
    <CollapseCard
      id={`shipment-papers-${tab}`}
      style={{ padding: '20px 24px', marginBottom: 20, fontFamily: font, color: 'var(--byk-text)' }}
      headerStyle={{ marginBottom: 14 }}
      header={
        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: '0.03em' }}>
          <Word>{title}</Word> <Value>{`· ${list.length}`}</Value>
        </div>
      }
    >
      {list.length === 0 && <Hint>No such paper is linked to this shipment yet.</Hint>}
      {list.map(p => (
        <OnePaper key={p.key} paper={p} organization={papers.organization_id} flash={flash} />
      ))}
      {node}
    </CollapseCard>
  )
}
