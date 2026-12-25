// How the numbers of the page came out, line by line, for VIEW CALCULATION.
import { qty } from '@/features/industrial/parts'
import type { Content, LineYear, NeedLine } from './ida'

export function needSteps(l: NeedLine) {
  const parts = l.parts.map(p => ({
    what: p.product,
    how: p.figures,
    result: `${qty(p.qty)} ${l.uom}`,
  }))
  if (l.gross === null) return parts
  const local = l.local_counted ? '0' : qty(l.local_qty)
  return [
    ...parts,
    {
      what: 'Has to be bought',
      how: `${qty(l.gross)} + ${qty(l.closing)} − ${qty(l.opening)} − ${qty(l.incoming)}`,
      result: `${qty(l.net_procurement)} ${l.uom}`,
    },
    {
      what: 'Has to be imported',
      how: `${qty(l.net_procurement)} − ${local}`,
      result: `${qty(l.net_import)} ${l.uom}`,
    },
  ]
}
export const freeSteps = (l: NeedLine) => [
  {
    what: 'Still free',
    how: `${qty(l.qty)} − ${qty(l.used)} − ${qty(l.reserved)}`,
    result: `${qty(l.free)} ${l.uom}`,
  },
]
export function contentSteps(c: Content) {
  const how = {
    COMPONENTS: `${qty(c.above)} ÷ ${qty(c.below)} × 100`,
    VALUE_LESS_FOREIGN: `(${qty(c.product_value)} − ${qty((c.product_value ?? 0) - c.above)}) ÷ ${qty(c.below)} × 100`,
    VALUE_ADDED: `${qty(c.above)} ÷ ${qty(c.below)} × 100`,
  }[c.method]
  return [{ what: 'Percentage', how: how ?? '', result: `${qty(c.pct)} %` }]
}
/** The whole line is 100 %; each product takes its share */
export const lineSteps = (l: LineYear, all: LineYear[]) => {
  const same = all.filter(x => x.line_id === l.line_id)
  const full = (x: LineYear) => x.practical ?? x.designed ?? x.installed
  return [
    ...same.map(x => ({
      what: x.product_no,
      how: `${qty(x.planned ?? 0)} ÷ ${qty(full(x))} × 100`,
      result: `${qty(((x.planned ?? 0) * 100) / (full(x) || 1))} %`,
    })),
    { what: 'Line in use', how: same.map(x => x.product_no).join(' + '), result: `${qty(l.used_pct)} %` },
    {
      what: 'Still free',
      how: `${qty(full(l))} × (100 − ${qty(l.used_pct)}) %`,
      result: `${qty(l.available)} ${l.uom}`,
    },
  ]
}
