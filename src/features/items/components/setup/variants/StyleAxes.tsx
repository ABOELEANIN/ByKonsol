'use client'
import { Badge, Btn, C, Input, Panel, Select, Td, Th, exo, mono } from '@/shared/ui/kit'
import { axisCode, withValue, type Axis } from '../../../lib/variants'
import { Check, fmt, lab, Search, Section, type Any, type P } from '../shared'
import type { StyleState } from './useStyle'

/** The search for a style, and what it is now */
export function StylePicker({ m, supabase, tenant }: { m: StyleState } & Pick<P, 'supabase' | 'tenant'>) {
  const { style, now } = m
  const d = now?.d
  const i = d?.item
  return (
    <Panel>
      <div style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={lab}>STYLE</span>
        <div style={{ width: 420 }}>
          <Search
            rpc="fn_itemx_item_search"
            supabase={supabase}
            tenant={tenant}
            value={style}
            onPick={h => m.setStyle(h.code)}
            placeholder="Search the style (parent goods)…"
            keyOf={h => h.code}
            render={h => (
              <>
                <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
                {h.is_template && <Badge color="#FB923C">STYLE</Badge>}
                {h.parent && <span style={lab}>VARIANT</span>}
              </>
            )}
          />
        </div>
        {d && i && (
          <>
            <span style={{ fontFamily: exo, color: C.text }}>{i.description}</span>
            <Badge color={i.status === 'DRAFT' ? '#94A3B8' : '#22C55E'}>{i.status}</Badge>
            {i.is_template ? <Badge color="#FB923C">STYLE</Badge> : <span style={lab}>NOT A STYLE YET</span>}
            <span style={lab}>
              VARIANTS <span style={{ color: C.text }}>{fmt(d.variants)}</span>
            </span>
          </>
        )}
      </div>
    </Panel>
  )
}

/** Goods that are not a style yet: a draft can become one */
export function MakeStyle({ m, w, i }: { m: StyleState; w: boolean; i: Any }) {
  const { busy } = m
  return (
    <Section title="MAKE THIS A STYLE">
      {i.parent_code ? (
        <div style={lab}>THIS IS A VARIANT OF {i.parent_code}</div>
      ) : i.status !== 'DRAFT' ? (
        <div style={lab}>ONLY A DRAFT CAN BECOME A STYLE · CREATE A NEW DRAFT FOR THE STYLE</div>
      ) : (
        w && (
          <Btn disabled={busy} onClick={m.makeStyle}>
            MAKE IT A STYLE
          </Btn>
        )
      )}
    </Section>
  )
}

function AxisRow({
  a,
  scales,
  w,
  set,
  onRemove,
}: {
  a: Axis
  scales: Any[]
  w: boolean
  set: (x: Partial<Axis>) => void
  onRemove: () => void
}) {
  const sc = scales.find(x => x.code === a.scale)
  return (
    <tr>
      <Td style={{ width: 160 }}>
        <Input
          value={a.axis}
          disabled={!w}
          placeholder="SIZE"
          onChange={e => set({ axis: axisCode(e.target.value) })}
        />
      </Td>
      <Td style={{ width: 220 }}>
        <Select
          value={a.scale}
          style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
          onChange={(v: string) => {
            const x = scales.find(z => z.code === v)
            set({ scale: v, values: [], axis: a.axis || (x ? x.kind : '') })
          }}
          options={[
            { value: '', label: '—' },
            ...scales.filter(x => x.active).map(x => ({ value: x.code, label: `${x.code} · ${x.name}` })),
          ]}
        />
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {((sc?.values || []) as Any[])
            .filter(v => v.active)
            .map(v => (
              <Check
                key={v.value_code}
                label={v.value_code}
                checked={a.values.includes(v.value_code)}
                disabled={!w}
                onChange={on => set({ values: withValue(a.values, v.value_code, on) })}
              />
            ))}
        </div>
      </Td>
      <Td>
        {w && (
          <Btn small variant="ghost" color="#FB7185" onClick={onRemove}>
            REMOVE
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** The axes of a style, such as colour and size, and the button that creates its variants */
export function StyleAxes({ m, w, scales }: { m: StyleState; w: boolean; scales: Any[] }) {
  const { style, axes, setAxes, busy } = m
  return (
    <Section
      title="SIZES & COLOURS OF THIS STYLE"
      sub="GOODS_SERVICES.VARIANT_AXIS"
      right={
        w && (
          <>
            <Btn small onClick={() => setAxes(a => [...a, { axis: '', scale: '', label: '', values: [] }])}>
              + ADD AXIS
            </Btn>
            <Btn small disabled={busy} onClick={m.save}>
              SAVE
            </Btn>
            <Btn small disabled={busy || axes.length === 0} onClick={m.createVariants}>
              CREATE ALL VARIANTS
            </Btn>
          </>
        )
      }
    >
      {axes.length === 0 ? (
        <div style={lab}>ADD AN AXIS SUCH AS COLOUR AND SIZE</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>AXIS</Th>
              <Th>LIST</Th>
              <Th>VALUES USED (NONE TICKED = ALL)</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {axes.map((a, k) => (
              <AxisRow
                key={k}
                {...{ a, scales, w }}
                set={x => setAxes(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))}
                onRemove={() => setAxes(xs => xs.filter((_, j) => j !== k))}
              />
            ))}
          </tbody>
        </table>
      )}
      <div style={{ ...lab, marginTop: 8 }}>
        {`CODES ARE STYLE-VALUE-VALUE, E.G. ${style}-RED-M · EXISTING VARIANTS ARE KEPT · NEW VARIANTS START AS DRAFT`}
      </div>
    </Section>
  )
}
