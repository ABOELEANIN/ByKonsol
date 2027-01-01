import { useMemo } from 'react'
import { GoodsSearch, nameOf } from '@/features/customs/goods'
import { createClient } from '@/infra/supabase/client'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Zones } from '../hooks/useZones'
import { licenceForm, licenceState, STATES, WHY, ZONE_KINDS, type LicenceForm, type Unlicensed } from '../lib/licences'
import { labelIn, qty, ZONES, type Home } from '../lib/zones'
import { FormWindow } from './parts'

const COLOR: Record<string, string> = { HOLDS: C.green, ENDS: C.amber, OVER: C.red, LATER: C.faint }

function ToCheck({ list }: { list: Unlicensed[] }) {
  if (!list.length) return null
  return (
    <Card title="GOODS IN A ZONE WITHOUT A LICENCE">
      <Table heads={['ZONE', 'GOODS AND LOT', 'LEFT', 'TO CHECK']}>
        {list.map(u => (
          <tr key={`${u.regime}|${u.item_code}|${u.lot_no}`}>
            <Td>
              <Word>{labelIn(ZONES, u.regime)}</Word>
            </Td>
            <Td style={{ color: C.text }}>
              <Value>{u.item_code}</Value>
              <div style={{ color: C.faint, fontSize: 12 }}>
                <Value>{u.lot_no}</Value>
              </div>
            </Td>
            <Td style={num}>
              <Value>{qty(u.balance)}</Value>
            </Td>
            <Td>
              <Badge color={C.amber}>{labelIn(WHY, u.why)}</Badge>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

/** What the organization may do in a zone, for which goods, under which customs office, and until when */
export function Licences({ m, home }: { m: Zones; home: Home }) {
  return (
    <>
      <ToCheck list={home.unlicensed} />
      <Card
        title="LICENCES"
        right={
          <Btn small onClick={() => m.licence.open(licenceForm())}>
            + NEW LICENCE
          </Btn>
        }
      >
        {home.licences.length === 0 ? (
          <Empty>No licences yet.</Empty>
        ) : (
          <Table
            list="zone-licences"
            heads={['LICENCE', 'ZONE', 'APPROVED ACTIVITY', 'GOODS', 'CUSTOMS OFFICE', 'VALID', '']}
          >
            {home.licences.map(l => {
              const state = licenceState(l, todayIso())
              return (
                <tr key={l.id}>
                  <Td style={{ color: C.text }}>
                    <Value>{l.licence_no}</Value>
                    <div style={{ color: C.faint, fontSize: 12 }}>
                      <Value>{l.document_ref || ''}</Value>
                    </div>
                  </Td>
                  <Td>
                    <Value>{l.zone_name}</Value>
                    <div style={{ color: C.faint, fontSize: 12 }}>
                      <Word>{labelIn(ZONES, l.regime)}</Word>
                      {l.zone_kind && (
                        <>
                          {' · '}
                          <Word>{labelIn(ZONE_KINDS, l.zone_kind)}</Word>
                        </>
                      )}
                    </div>
                  </Td>
                  <Td>
                    <Value>{l.activity}</Value>
                  </Td>
                  <Td>{l.goods.length ? <Value>{l.goods.join(', ')}</Value> : <Word>Not named</Word>}</Td>
                  <Td>
                    <Value>{l.customs_office || '—'}</Value>
                  </Td>
                  <Td style={nowrap}>
                    <Value>
                      {l.valid_from} – {l.valid_to || '…'}
                    </Value>
                    <div>
                      <Badge color={COLOR[state]}>{labelIn(STATES, state)}</Badge>
                    </div>
                  </Td>
                  <Td>
                    <Btn small variant="ghost" onClick={() => m.licence.open(licenceForm(l))}>
                      EDIT
                    </Btn>
                  </Td>
                </tr>
              )
            })}
          </Table>
        )}
      </Card>
    </>
  )
}

function Goods({ f, set }: { f: LicenceForm; set: (part: Partial<LicenceForm>) => void }) {
  const db = useMemo(() => createClient(), [])
  return (
    <>
      <Field label="ADD GOODS">
        <GoodsSearch
          key={f.goods.length}
          rpc="fn_bom_item_search"
          supabase={db}
          value=""
          placeholder="Code or name"
          keyOf={h => h.item_code}
          render={h => `${h.item_code} · ${nameOf(h)}`}
          onPick={h => set({ goods: [...new Set([...f.goods, h.item_code])] })}
        />
      </Field>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
        {f.goods.map(code => (
          <Btn key={code} small variant="ghost" onClick={() => set({ goods: f.goods.filter(x => x !== code) })}>
            <Value>{code} ×</Value>
          </Btn>
        ))}
      </div>
      <Hint>Without goods here, the licence counts for all goods.</Hint>
    </>
  )
}

export function LicenceWindow({ m }: { m: Zones }) {
  const { row: f, change, close } = m.licence
  if (!f) return null
  const set = (part: Partial<LicenceForm>) => change(x => ({ ...x, ...part }))
  const box = (key: Exclude<keyof LicenceForm, 'goods'>, max: number) => (
    <Input value={f[key]} maxLength={max} onChange={e => set({ [key]: e.target.value })} />
  )
  const day = (key: 'valid_from' | 'valid_to') => (
    <Input type="date" value={f[key]} onChange={e => set({ [key]: e.target.value })} />
  )
  return (
    <FormWindow title={f.id ? 'EDIT LICENCE' : 'NEW LICENCE'} busy={m.busy} close={close} save={() => m.saveLicence(f)}>
      <div style={grid}>
        <Field label="LICENCE NUMBER" required>
          {box('licence_no', 100)}
        </Field>
        <Field label="ZONE">
          <Select value={f.regime} onChange={regime => set({ regime })} options={ZONES} />
        </Field>
        <Field label="NAME OF THE ZONE" required>
          {box('zone_name', 200)}
        </Field>
        <Field label="KIND OF ZONE">
          <Select
            value={f.zone_kind}
            onChange={zone_kind => set({ zone_kind })}
            options={ZONE_KINDS}
            placeholder="Not given"
          />
        </Field>
        <Field label="APPROVED ACTIVITY" required>
          {box('activity', 1000)}
        </Field>
        <Field label="CUSTOMS OFFICE">{box('customs_office', 200)}</Field>
        <Field label="VALID FROM" required>
          {day('valid_from')}
        </Field>
        <Field label="VALID TO">{day('valid_to')}</Field>
        <Field label="DOCUMENT">{box('document_ref', 200)}</Field>
        <Field label="NOTE">{box('note', 2000)}</Field>
      </div>
      <Goods f={f} set={set} />
    </FormWindow>
  )
}
