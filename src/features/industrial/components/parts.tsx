import { useMemo, type ComponentProps, type ReactNode } from 'react'
import { GoodsSearch, nameOf } from '@/features/customs/goods'
import { createClient } from '@/infra/supabase/client'
import { C, Field, Input, Select, Td } from '@/shared/ui/kit'
import { grid, num, RecordWindow, Value } from '@/shared/ui/register'
import type { Home } from '../hooks/useIca'
import { qty, type Opt } from '../lib/ica'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="INDUSTRIAL CONTROL AUTHORITY" {...p} />
)
/** Goods or services of the organization, found by code or name */
export function PickGoods({ value, set }: { value: string; set: (code: string) => void }) {
  const db = useMemo(() => createClient(), [])
  return (
    <GoodsSearch
      rpc="fn_bom_item_search"
      supabase={db}
      value={value}
      placeholder="Code or name"
      keyOf={h => h.item_code}
      render={h => `${h.item_code} · ${nameOf(h)}`}
      onPick={h => set(h.item_code)}
      onType={() => set('')}
    />
  )
}
type Box = { label: string; value: string; set: (value: string) => void; required?: boolean; max?: number }
export const TextField = ({ label, value, set, required, max = 200, hint }: Box & { hint?: string }) => (
  <Field label={label} required={required}>
    <Input value={value} maxLength={max} placeholder={hint} onChange={e => set(e.target.value)} />
  </Field>
)
export const NumberField = ({ label, value, set, required }: Box) => (
  <Field label={label} required={required}>
    <Input type="number" min={0} step="any" value={value} onChange={e => set(e.target.value)} />
  </Field>
)
export const DayField = ({ label, value, set, required }: Box) => (
  <Field label={label} required={required}>
    <Input type="date" value={value} onChange={e => set(e.target.value)} />
  </Field>
)
export const ChoiceField = ({
  label,
  value,
  set,
  required,
  options,
  none,
}: Box & { options: Opt[]; none?: string }) => (
  <Field label={label} required={required}>
    <Select value={value} onChange={set} options={options} placeholder={none} />
  </Field>
)
export const siteOptions = (sites: Home['sites']): Opt[] =>
  sites.map(s => ({ value: s.code, label: s.name ? `${s.code} · ${s.name}` : s.code }))

export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section style={{ marginTop: 18 }}>
    <h3 style={{ color: C.text, fontSize: 13, margin: '0 0 8px' }}>{title}</h3>
    {children}
  </section>
)
export const Num = ({ n, bad = false }: { n: number | null; bad?: boolean }) => (
  <Td style={{ ...num, color: bad ? C.red : undefined }}>
    <Value>{qty(n)}</Value>
  </Td>
)
/** A code with a line below it */
export const Named = ({ code, below }: { code: string; below?: string | null }) => (
  <Td style={{ color: C.text }}>
    <Value>{code}</Value>
    {below && (
      <div style={{ color: C.faint, fontSize: 12 }}>
        <Value>{below}</Value>
      </div>
    )}
  </Td>
)
type Days = { from: string; setFrom: (d: string) => void; to: string; setTo: (d: string) => void }
export const PeriodFields = ({ p, children }: { p: Days; children?: ReactNode }) => (
  <div style={{ ...grid, padding: '12px 16px' }}>
    <DayField label="FROM" value={p.from} set={p.setFrom} />
    <DayField label="TO" value={p.to} set={p.setTo} />
    {children}
  </div>
)
