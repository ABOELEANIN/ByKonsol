import { PickGoods } from '@/features/customs/goods'
import { Btn, C, Field, Input, Select, TextArea } from '@/shared/ui/kit'
import { grid, Hint, Value, Word } from '@/shared/ui/register'
import type { Home, Ica } from '../hooks/useIca'
import { useRecipes } from '../hooks/useRecipes'
import {
  amounts,
  kindOptions,
  labelIn,
  LAYERS,
  LOSS_BASES,
  METHODS,
  newLine,
  qty,
  recipeLine,
  stageYield,
} from '../lib/ica'
import type { FiguresForm as Form, Kind, LineForm, Stage } from '../lib/ica'
import { ChoiceField, DayField, FormWindow, NumberField, Part, siteOptions, TextField } from './parts'

type Set = (part: Partial<Form>) => void
const put = <T,>(list: T[], i: number, part: Partial<T>) => list.map((x, n) => (n === i ? { ...x, ...part } : x))
const out = <T,>(list: T[], i: number) => list.filter((_, n) => n !== i)

const Remove = ({ label, run }: { label: string; run: () => void }) => (
  <Btn small variant="ghost" color={C.red} title={label} onClick={run}>
    ✕
  </Btn>
)

/** The stages of production: their yields are multiplied, never added */
function Stages({ f, set }: { f: Form; set: Set }) {
  const change = (stages: Stage[]) => set({ stages })
  return (
    <Part title="STAGES OF PRODUCTION">
      {f.stages.map((s, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
          <Input
            aria-label="Name of the stage"
            placeholder="Name of the stage"
            value={s.name}
            maxLength={100}
            onChange={e => change(put(f.stages, i, { name: e.target.value }))}
          />
          <Input
            aria-label="Yield in percent"
            placeholder="Yield in percent"
            type="number"
            value={s.yield_pct}
            onChange={e => change(put(f.stages, i, { yield_pct: e.target.value }))}
          />
          <Remove label="Remove this stage" run={() => change(out(f.stages, i))} />
        </div>
      ))}
      <Btn small variant="ghost" onClick={() => change([...f.stages, { name: '', yield_pct: '' }])}>
        + ADD STAGE
      </Btn>{' '}
      {f.stages.length > 0 && (
        <span style={{ color: C.sec, fontSize: 13 }}>
          <Word>All stages together:</Word> <Value>{qty(stageYield(f.stages))} %</Value>
        </span>
      )}
    </Part>
  )
}

function Losses({ l, kinds, set }: { l: LineForm; kinds: Kind[]; set: (part: Partial<LineForm>) => void }) {
  if (l.loss_basis === 'NONE') return null
  return (
    <div style={{ gridColumn: '1 / -1' }}>
      {l.losses.map((x, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
          <Select
            aria-label="Kind of loss"
            value={x.code}
            placeholder="Choose the kind of loss"
            options={kindOptions(kinds)}
            onChange={code => set({ losses: put(l.losses, i, { code }) })}
          />
          <Input
            aria-label="Loss in percent"
            placeholder="Percent"
            type="number"
            value={x.pct}
            onChange={e => set({ losses: put(l.losses, i, { pct: e.target.value }) })}
          />
          <Remove label="Remove this loss" run={() => set({ losses: out(l.losses, i) })} />
        </div>
      ))}
      <Btn small variant="ghost" onClick={() => set({ losses: [...l.losses, { code: '', pct: '' }] })}>
        + ADD LOSS
      </Btn>
    </div>
  )
}

function Material({ f, i, kinds, set }: { f: Form; i: number; kinds: Kind[]; set: Set }) {
  const l = f.lines[i]
  const change = (part: Partial<LineForm>) => set({ lines: put(f.lines, i, part) })
  const a = amounts(l, f.stages)
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 12, marginBottom: 10 }}>
      <div style={grid}>
        <Field label="MATERIAL" required>
          <PickGoods value={l.item_code} set={item_code => change({ item_code, uom: '' })} />
        </Field>
        <NumberField label="QUANTITY" required value={l.qty} set={q => change({ qty: q })} />
        <TextField label="UNIT" value={l.uom} max={20} hint="Empty = base unit" set={uom => change({ uom })} />
        <ChoiceField label="COUNTED" value={l.method} set={method => change({ method })} options={METHODS} />
        {l.method === 'PER_BATCH' && (
          <NumberField
            label="PRODUCTS IN ONE BATCH"
            required
            value={l.batch_qty}
            set={batch_qty => change({ batch_qty })}
          />
        )}
        <ChoiceField
          label="THE LOSS IS"
          value={l.loss_basis}
          options={LOSS_BASES}
          set={loss_basis => change({ loss_basis, ...(loss_basis === 'NONE' && { losses: [] }) })}
        />
        <TextField label="STAGE" value={l.stage} max={100} set={stage => change({ stage })} />
        <Losses l={l} kinds={kinds} set={change} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, color: C.sec, fontSize: 13 }}>
        <span>
          <Word>Net:</Word> <Value>{qty(a.net)}</Value> · <Word>Gross:</Word> <Value>{qty(a.gross)}</Value>
        </span>
        <Remove label="Remove this material" run={() => set({ lines: out(f.lines, i) })} />
      </div>
    </div>
  )
}

/** A standard may begin with the lines of a bill of material */
function FromRecipe({ m, f, set }: { m: Ica; f: Form; set: Set }) {
  const recipes = useRecipes(m.db, f.layer === 'STANDARD' ? f.item_code : '')
  if (!recipes.length) return null
  const take = (id: string) => {
    const r = recipes.find(x => String(x.recipe_id) === id)
    if (r) set({ recipe_id: id, basis_qty: String(r.base_qty), lines: r.lines.map(recipeLine) })
  }
  return (
    <ChoiceField
      label="COPY FROM A BILL OF MATERIAL"
      value={f.recipe_id}
      set={take}
      none="Choose a version"
      options={recipes.map(r => ({ value: String(r.recipe_id), label: `v${r.version} · ${r.effective_from}` }))}
    />
  )
}

/** What the authority is told, and what it answered */
function LayerFields({ f, set }: { f: Form; set: Set }) {
  if (f.layer === 'STANDARD') return null
  return (
    <div style={{ ...grid, marginTop: 12 }}>
      {f.layer === 'SUBMITTED' ? (
        <>
          <TextField
            label="APPLICATION NUMBER"
            value={f.application_no}
            set={application_no => set({ application_no })}
          />
          <DayField label="SUBMITTED ON" value={f.submitted_on} set={submitted_on => set({ submitted_on })} />
        </>
      ) : (
        <>
          <TextField label="DOCUMENT NUMBER" value={f.document_no} set={document_no => set({ document_no })} />
          <DayField label="DOCUMENT DATE" value={f.document_on} set={document_on => set({ document_on })} />
          <TextField label="CONDITIONS" max={4000} value={f.conditions} set={conditions => set({ conditions })} />
        </>
      )}
      <TextField label="TECHNICAL STUDY" value={f.study_ref} set={study_ref => set({ study_ref })} />
    </div>
  )
}

const TITLES = { STANDARD: 'STANDARD', SUBMITTED: 'SUBMISSION TO THE AUTHORITY', ACCEPTED: 'ACCEPTED FIGURES' }

export function FiguresForm({ m, home }: { m: Ica; home: Home }) {
  const { row: f, change, close } = m.edit
  if (!f) return null
  const set: Set = part => change(x => ({ ...x, ...part }))
  const source = home.norms.find(n => n.id === f.source_id)
  return (
    <FormWindow title={TITLES[f.layer]} busy={m.busy} close={close} save={() => m.saveFigures(f)}>
      {source && <Hint>{`Made from ${source.norm_no}, version ${source.version}. The original stays as it is.`}</Hint>}
      <div style={{ ...grid, marginTop: 8 }}>
        <Field label="PRODUCT" required>
          <PickGoods value={f.item_code} set={item_code => set({ item_code, recipe_id: '' })} />
        </Field>
        <NumberField
          label="QUANTITIES ARE FOR THIS MANY UNITS"
          required
          value={f.basis_qty}
          set={basis_qty => set({ basis_qty })}
        />
        <ChoiceField
          label="FACTORY"
          value={f.site_code}
          set={site_code => set({ site_code })}
          none="All factories"
          options={siteOptions(home.sites)}
        />
        {!f.previous_id && (
          <TextField
            label="NUMBER"
            max={60}
            hint="Empty = the next number"
            value={f.norm_no}
            set={norm_no => set({ norm_no })}
          />
        )}
        <DayField label="VALID FROM" value={f.valid_from} set={valid_from => set({ valid_from })} />
        <DayField label="VALID TO" value={f.valid_to} set={valid_to => set({ valid_to })} />
        <FromRecipe m={m} f={f} set={set} />
      </div>
      <LayerFields f={f} set={set} />
      <Stages f={f} set={set} />
      <Part title={`MATERIAL · ${labelIn(LAYERS, f.layer)}`}>
        {f.lines.map((_, i) => (
          <Material key={i} f={f} i={i} kinds={home.kinds} set={set} />
        ))}
        <Btn small variant="ghost" onClick={() => set({ lines: [...f.lines, newLine()] })}>
          + ADD MATERIAL
        </Btn>
      </Part>
      <Part title="TECHNICAL JUSTIFICATION">
        <TextArea
          aria-label="Technical justification"
          value={f.justification}
          maxLength={4000}
          onChange={e => set({ justification: e.target.value })}
        />
      </Part>
    </FormWindow>
  )
}
