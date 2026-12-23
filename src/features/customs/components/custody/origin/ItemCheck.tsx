'use client'
import type { useOrigin } from '../../../hooks/useOrigin'
import type { CustodyM } from '../../../hooks/useCustody'
import { Btn, Field, Input, Select } from '@/shared/ui/kit'
import { nameOf } from '../../../lib/custody'
import { Search } from '../Search'
import { note } from '../custody-tables'
import { ItemResult } from './ItemResult'

/** PER GOODS/SERVICE: a what-if before the export. */
export function ItemCheck({ m, o }: { m: CustodyM; o: ReturnType<typeof useOrigin> }) {
  const { supabase } = m
  const { busy, agreements } = o
  const { form: ic, change, res: ires, check: checkItem } = o.item
  return (
    <div>
      {note(
        'What-if before you export: the goods are broken down through their recipe (with losses), each input is taken from the import declarations (ICD) you hold now, nearest deadline first unless you hand-pick, and every agreement is checked. Nothing is saved and no ICD is deducted.',
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
        <Field label="EXPORTED GOODS" required>
          <Search
            rpc="fn_bom_item_search"
            supabase={supabase}
            value={ic.item_code}
            placeholder="Code or name"
            keyOf={h => h.item_code}
            render={h => `${h.item_code} · ${nameOf(h)}${h.has_recipe ? '' : ' · NO RECIPE'}`}
            onPick={h => change({ item_code: h.item_code })}
            onType={() => change({ item_code: '' })}
          />
        </Field>
        <Field label="QUANTITY" required>
          <Input value={ic.qty} onChange={e => change({ qty: e.target.value })} />
        </Field>
        <Field label="AGREEMENT">
          <Select
            value={ic.scheme_code}
            onChange={(v: string) => change({ scheme_code: v })}
            options={[{ value: '', label: 'ALL AGREEMENTS' }, ...agreements]}
          />
        </Field>
        <Field label="EX-WORKS VALUE">
          <Input
            value={ic.ex_works}
            placeholder="Total, in organization currency"
            onChange={e => change({ ex_works: e.target.value })}
          />
        </Field>
        <Field label="EXPORT DATE">
          <Input type="date" value={ic.as_of} onChange={e => change({ as_of: e.target.value })} />
        </Field>
        <div style={{ gridColumn: 'span 2' }}>
          <Field label="HAND-PICKED ICDS">
            <Input
              value={ic.pick}
              placeholder="ITEM=ICD/1, ICD/2; ITEM2=ICD/3"
              onChange={e => change({ pick: e.target.value })}
            />
          </Field>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <Btn disabled={busy} onClick={checkItem}>
            {busy ? 'WORKING…' : 'CHECK'}
          </Btn>
        </div>
      </div>
      {ires && <ItemResult key={ires.item_code} res={ires} />}
    </div>
  )
}
