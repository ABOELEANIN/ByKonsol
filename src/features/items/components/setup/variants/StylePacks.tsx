'use client'
import Link from '@/shared/lib/nav'
import { Btn, C, Td, Th, exo, mono } from '@/shared/ui/kit'
import { shortCode } from '../../../lib/variants'
import { asRow, fmt, lab, Section, type Any } from '../shared'
import { pressRow } from '@/shared/ui/press'

export function VariantLinks({ variants }: { variants: Any[] }) {
  return (
    <Section title="VARIANTS" sub={`${variants.length}`}>
      {variants.length === 0 ? (
        <div style={lab}>NONE YET</div>
      ) : (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {variants.map(v => (
            <Link
              key={v.code}
              href={`/admin/goods&services/setup?item=${encodeURIComponent(v.code)}`}
              style={{
                fontFamily: mono,
                fontSize: 11,
                padding: '3px 7px',
                borderRadius: 4,
                border: `1px solid ${C.border}`,
                color: C.text,
                textDecoration: 'none',
              }}
            >
              {v.code} <span style={{ color: C.faint }}>{v.status}</span>
            </Link>
          ))}
        </div>
      )}
    </Section>
  )
}

/** Packs with a fixed mix of sizes */
export function StylePacks({
  packs,
  style,
  w,
  canAdd,
  onEdit,
}: {
  packs: Any[]
  style: string
  w: boolean
  canAdd: boolean
  onEdit: (x: Any) => void
}) {
  return (
    <Section
      title="SIZE RATIO PACKS (PREPACKS)"
      sub="GOODS_SERVICES.SIZE_PACK · E.G. S1 M2 L2 XL1 IN ONE CARTON"
      right={
        w &&
        canAdd && (
          <Btn small onClick={() => onEdit(asRow({ parent: style, lines: [] }))}>
            + NEW PACK
          </Btn>
        )
      }
    >
      {packs.length === 0 ? (
        <div style={lab}>NO PACKS</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>PACK</Th>
              <Th>NAME</Th>
              <Th>MIX</Th>
              <Th>UNITS</Th>
              <Th>PACK GOODS</Th>
            </tr>
          </thead>
          <tbody>
            {packs.map(x => (
              <tr
                key={x.code}
                {...pressRow(w && (() => onEdit({ ...x, parent: style })))}
                style={{ cursor: w ? 'pointer' : 'default' }}
              >
                <Td style={{ fontFamily: mono, color: C.text }}>{x.code}</Td>
                <Td style={{ fontFamily: exo }}>{x.name}</Td>
                <Td style={{ fontFamily: mono, fontSize: 11 }}>
                  {((x.lines || []) as Any[]).map(l => `${shortCode(l.code, style)}×${l.qty}`).join('  ')}
                </Td>
                <Td style={{ fontFamily: mono }}>{fmt(x.units)}</Td>
                <Td style={{ fontFamily: mono }}>{x.pack_item || '—'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}
