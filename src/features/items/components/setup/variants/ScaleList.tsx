'use client'
import { Badge, Btn, C, Empty, Td, Th, exo, mono } from '@/shared/ui/kit'
import { asRow, Section, type Any } from '../shared'
import { pressRow } from '@/shared/ui/press'

function ValueTag({ v }: { v: Any }) {
  return (
    <span
      style={{
        fontFamily: mono,
        fontSize: 11,
        padding: '2px 6px',
        borderRadius: 4,
        border: `1px solid ${C.border}`,
        display: 'inline-flex',
        gap: 4,
        alignItems: 'center',
      }}
    >
      {v.color_hex && (
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: 2,
            background: v.color_hex,
            display: 'inline-block',
          }}
        />
      )}
      {v.value_code}
    </span>
  )
}

/** The lists of sizes and colours that every style can use */
export function ScaleList({ scales, w, onEdit }: { scales: Any[]; w: boolean; onEdit: (x: Any) => void }) {
  return (
    <Section
      title="SIZE RUNS & COLOUR LISTS"
      sub="GOODS_SERVICES.VARIANT_SCALE · DEFINE ONCE, USE ON EVERY STYLE"
      right={w && <Btn onClick={() => onEdit(asRow({ kind: 'SIZE', values: [] }))}>+ NEW LIST</Btn>}
    >
      {scales.length === 0 ? (
        <Empty>NO LISTS YET · E.G. SIZES XS–XXL, COLOURS</Empty>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>CODE</Th>
              <Th>KIND</Th>
              <Th>NAME</Th>
              <Th>VALUES</Th>
            </tr>
          </thead>
          <tbody>
            {scales.map(x => (
              <tr key={x.code} {...pressRow(() => onEdit(x))} style={{ cursor: 'pointer' }}>
                <Td style={{ fontFamily: mono, color: C.text }}>{x.code}</Td>
                <Td>
                  <Badge color={x.kind === 'COLOUR' ? '#F472B6' : '#129AF1'}>{x.kind}</Badge>
                </Td>
                <Td style={{ fontFamily: exo }}>{x.name}</Td>
                <Td>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {((x.values || []) as Any[])
                      .filter(v => v.active)
                      .map(v => (
                        <ValueTag key={v.value_code} v={v} />
                      ))}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}
