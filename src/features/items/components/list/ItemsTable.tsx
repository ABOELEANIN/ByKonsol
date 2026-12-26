'use client'
import { itemDisplayName } from '@/shared/lib/itemName'
import { Badge, Btn, C, Td, Th, exo, mono } from '@/shared/ui/kit'
import { PAGE, type ItemsList } from '../../hooks/useItemsList'
import { fmtAttr, s, type ItemRow, type Meta } from '../../lib/itemForm'
import { lab } from '../itemStyles'
import { pressRow } from '@/shared/ui/press'

const STATUS_COLOR: Record<string, string> = {
  DRAFT: '#94A3B8',
  PENDING_APPROVAL: '#FBBF24',
  ACTIVE: '#22C55E',
  PHASE_OUT: '#F97316',
  OBSOLETE: '#FB7185',
}

export function ItemsTable({
  rows,
  cols,
  allView,
  onOpen,
}: {
  rows: ItemRow[]
  cols: Meta['columns']
  allView: boolean
  onOpen: (r: ItemRow) => void
}) {
  return (
    <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
      <thead style={{ position: 'sticky', top: 0, background: C.surface, zIndex: 1 }}>
        <tr>
          {allView && <Th>ORGANIZATION</Th>}
          <Th>CODE</Th>
          <Th>DESCRIPTION</Th>
          <Th>TYPE</Th>
          <Th>UNIT</Th>
          <Th>HS CODE</Th>
          <Th>NET KG</Th>
          <Th>BARCODE</Th>
          {cols.map(c => (
            <Th key={c.key}>
              <span style={{ color: '#4754E8' }} title={`${c.key} · your organization's column`}>
                {c.label.toUpperCase()}
              </span>
            </Th>
          ))}
          <Th>STATUS</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr
            key={r.organization_uid + '/' + r.item_code}
            {...pressRow(() => onOpen(r))}
            style={{ cursor: 'pointer' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(18,154,241,0.05)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            {allView && <Td style={{ whiteSpace: 'nowrap' }}>{r.organization_name}</Td>}
            <Td style={{ fontFamily: mono, color: C.text, whiteSpace: 'nowrap' }}>{r.item_code}</Td>
            <Td
              dir="auto"
              style={{
                fontFamily: exo,
                color: C.sec,
                maxWidth: 380,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {itemDisplayName(r)}
            </Td>
            <Td style={{ whiteSpace: 'nowrap' }}>{r.type_name || r.type_code}</Td>
            <Td style={{ fontFamily: mono }}>{r.base_uom}</Td>
            <Td style={{ fontFamily: mono, whiteSpace: 'nowrap' }}>
              <span title={s(r.hs_desc)}>{s(r.hs_code)}</span>
            </Td>
            <Td style={{ fontFamily: mono, textAlign: 'end' }}>{s(r.net_weight_kg)}</Td>
            <Td style={{ fontFamily: mono }}>{s(r.barcode)}</Td>
            {cols.map(c => (
              <Td
                key={c.key}
                dir="auto"
                style={{
                  whiteSpace: 'nowrap',
                  maxWidth: 240,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {fmtAttr(r.attrs?.[c.key])}
              </Td>
            ))}
            <Td>
              <Badge color={STATUS_COLOR[r.status] || C.muted}>{s(r.status).replace('_', ' ')}</Badge>
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Which rows are shown, and the pages before and after */
export function ItemsPager({ m }: { m: ItemsList }) {
  const { offset, total, setOffset } = m
  return (
    <div
      style={{
        padding: '10px 16px',
        borderTop: `1px solid ${C.border}`,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        justifyContent: 'flex-end',
      }}
    >
      <span style={lab}>
        {offset + 1}–{Math.min(offset + PAGE, total)} OF {total.toLocaleString()}
      </span>
      <Btn small variant="ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
        ← PREV
      </Btn>
      <Btn small variant="ghost" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
        NEXT →
      </Btn>
    </div>
  )
}
