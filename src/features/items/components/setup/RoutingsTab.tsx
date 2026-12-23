// Item setup: ROUTINGS tab (item.routing).
import { RecordButtons, useSaving } from './record'
import { shownText } from '@/infra/i18n/shown'
import { itemxRoutingRemove, itemxRoutingSave } from '../../data/items'
import { useState } from 'react'
import { Btn, C, Drawer, Empty, Field, Input, Td, Th, exo, mono } from '@/shared/ui/kit'
import { type Any, asRow, s, lab, fmt, codeOf, grid, Section, Check, type P } from './shared'
import type { Db } from '@/infra/supabase/types'
import { pressRow } from '@/shared/ui/press'

// ================================================================ ROUTINGS
export function RoutingsTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const [edit, setEdit] = useState<Any | null>(null)
  const w = !!meta.can_write
  const rts = (meta.routings || []) as Any[]
  return (
    <>
      <Section
        title="ROUTINGS"
        sub="PRODUCTION STEPS, TIMES AND COSTS · LINKED FROM GOODS_SERVICES.GOODS_SERVICES_MANUFACTURE"
        right={w && <Btn onClick={() => setEdit(asRow({ steps: [] }))}>+ NEW ROUTING</Btn>}
      >
        {rts.length === 0 ? (
          <Empty>NO ROUTINGS YET</Empty>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>CODE</Th>
                <Th>NAME</Th>
                <Th>STEPS</Th>
                <Th>RUN MINUTES PER UNIT</Th>
                <Th>ACTIVE</Th>
              </tr>
            </thead>
            <tbody>
              {rts.map(r => (
                <tr key={r.code} {...pressRow(() => setEdit(r))} style={{ cursor: 'pointer' }}>
                  <Td style={{ fontFamily: mono, color: C.text }}>{r.code}</Td>
                  <Td style={{ fontFamily: exo }}>{r.name}</Td>
                  <Td style={{ fontFamily: mono }}>{(r.steps || []).length}</Td>
                  <Td style={{ fontFamily: mono }}>
                    {fmt(((r.steps || []) as Any[]).reduce((a, x) => a + Number(x.run_minutes || 0), 0))}
                  </Td>
                  <Td style={{ fontFamily: mono }}>{r.active ? 'Yes' : 'No'}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      {edit && (
        <RoutingDrawer
          row={edit}
          meta={meta}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            reloadMeta()
          }}
        />
      )}
    </>
  )
}

function RoutingDrawer({
  row,
  meta,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  meta: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    name: shownText(s(row.name), s(row.name_ar)),
    name_ar: s(row.name_ar),
    active: row.active !== false,
  } as Any)
  const [steps, setSteps] = useState<Any[]>(
    ((row.steps || []) as Any[]).map(x => asRow(Object.fromEntries(Object.entries(x).map(([k, v]) => [k, s(v)])))),
  )
  const { busy, run } = useSaving(flash)
  const w = !!meta.can_write
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  const save = () =>
    run(
      itemxRoutingSave(supabase, {
        p_tenant: tenant,
        p_r: { ...f, steps },
        p_is_new: isNew,
      }),
      isNew ? 'Routing added' : 'Routing saved',
      onSaved,
    )
  const remove = () =>
    run(itemxRoutingRemove(supabase, { p_tenant: tenant, p_code: row.code }), 'Routing removed', onSaved)
  return (
    <Drawer
      open
      onClose={onClose}
      width={900}
      kicker="ROUTINGS"
      title={isNew ? 'New routing' : row.code}
      footer={
        <RecordButtons
          busy={busy}
          write={w}
          ready={!!(f.name.trim() && f.code.trim())}
          onSave={save}
          onClose={onClose}
          onRemove={!isNew && remove}
        />
      }
    >
      <div style={grid(3)}>
        {isNew ? (
          <Field label="ROUTING CODE" required>
            <Input value={f.code} onChange={e => up({ code: codeOf(e.target.value) })} placeholder="e.g. SEWING" />
          </Field>
        ) : (
          <div />
        )}
        <Field label="NAME" required>
          <Input value={f.name} disabled={!w} onChange={e => up({ name: e.target.value })} />
        </Field>
      </div>
      <Check label="ACTIVE" checked={!!f.active} disabled={!w} onChange={v => up({ active: v })} />
      <div style={{ ...lab, margin: '12px 0 6px' }}>STEPS</div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <Th>STEP</Th>
            <Th>OPERATION</Th>
            <Th>WORK CENTRE</Th>
            <Th>SETUP MIN.</Th>
            <Th>RUN MIN. / UNIT</Th>
            <Th>COST / HOUR</Th>
            <Th>CURRENCY</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {steps.map((x, k) => {
            const set = (y: Partial<Any>) => setSteps(xs => xs.map((z, j) => (j === k ? { ...z, ...y } : z)))
            return (
              <tr key={k}>
                <Td style={{ width: 70 }}>
                  <Input
                    type="number"
                    value={x.step_no}
                    disabled={!w}
                    onChange={e => set({ step_no: e.target.value })}
                  />
                </Td>
                <Td>
                  <Input value={x.operation} disabled={!w} onChange={e => set({ operation: e.target.value })} />
                </Td>
                <Td>
                  <Input value={x.work_center} disabled={!w} onChange={e => set({ work_center: e.target.value })} />
                </Td>
                {(['setup_minutes', 'run_minutes', 'cost_per_hour'] as const).map(c => (
                  <Td key={c} style={{ width: 100 }}>
                    <Input
                      type="number"
                      value={s(x[c])}
                      disabled={!w}
                      onChange={e =>
                        set({
                          [c]: e.target.value,
                          ...(c === 'cost_per_hour' && e.target.value && !x.currency ? { currency: 'EGP' } : {}),
                        })
                      }
                    />
                  </Td>
                ))}
                <Td style={{ width: 80 }}>
                  <Input
                    value={x.currency}
                    disabled={!w || !x.cost_per_hour}
                    onChange={e => set({ currency: e.target.value.toUpperCase().slice(0, 3) })}
                  />
                </Td>
                <Td>
                  {w && (
                    <Btn
                      small
                      variant="ghost"
                      color="#FB7185"
                      onClick={() => setSteps(xs => xs.filter((_, j) => j !== k))}
                    >
                      REMOVE
                    </Btn>
                  )}
                </Td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {w && (
        <div style={{ marginTop: 8 }}>
          <Btn
            small
            onClick={() =>
              setSteps(xs => [
                ...xs,
                asRow({
                  step_no: String((xs.length + 1) * 10),
                  operation: '',
                  work_center: '',
                  setup_minutes: '0',
                  run_minutes: '0',
                  cost_per_hour: '',
                  currency: '',
                }),
              ])
            }
          >
            + ADD STEP
          </Btn>
        </div>
      )}
    </Drawer>
  )
}
