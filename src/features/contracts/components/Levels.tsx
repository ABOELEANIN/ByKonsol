import { Badge, Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { freeMeasures, labelIn, MEASURES, type ContractForm, type Level, type LevelForm } from '../lib/contract'
import { grid } from './look'

/** What the contract promises: within how many days, and for how many of a hundred shipments */
export function LevelsForm({ f, set }: { f: ContractForm; set: (change: Partial<ContractForm>) => void }) {
  const free = freeMeasures(f)
  const change = (at: number, part: Partial<LevelForm>) =>
    set({ levels: f.levels.map((v, i) => (i === at ? { ...v, ...part } : v)) })
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ color: C.faint, fontSize: 12 }}>
        Service levels: what was promised. What really happened is worked out from the shipments of this contract.
      </div>
      {f.levels.map((v, i) => (
        <div key={v.measure} style={{ ...grid, alignItems: 'end' }}>
          <Field label="SERVICE LEVEL">
            <Select
              value={v.measure}
              onChange={measure => change(i, { measure: measure as LevelForm['measure'] })}
              options={MEASURES.filter(m => m.value === v.measure || free.includes(m))}
            />
          </Field>
          <Field label="AT MOST DAYS" required>
            <Input
              type="number"
              min={0}
              max={365}
              step="any"
              value={v.days}
              onChange={e => change(i, { days: e.target.value })}
            />
          </Field>
          <Field label="FOR % OF THE SHIPMENTS">
            <Input
              type="number"
              min={1}
              max={100}
              step="any"
              value={v.share}
              onChange={e => change(i, { share: e.target.value })}
            />
          </Field>
          <Btn
            small
            variant="ghost"
            color={C.red}
            onClick={() => set({ levels: f.levels.filter((_, at) => at !== i) })}
          >
            REMOVE
          </Btn>
        </div>
      ))}
      {free.length > 0 && (
        <div>
          <Btn
            small
            variant="ghost"
            onClick={() => set({ levels: [...f.levels, { measure: free[0].value, days: '', share: '100' }] })}
          >
            + ADD SERVICE LEVEL
          </Btn>
        </div>
      )}
    </div>
  )
}

/** One service level in the list: what was promised, what happened, and whether it was kept */
export function LevelText({ v }: { v: Level }) {
  return (
    <div style={{ padding: '2px 0', fontSize: 12 }}>
      <span>{labelIn(MEASURES, v.measure)}</span> <span translate="no">{`≤ ${v.days} · ${v.share} %`}</span>{' '}
      {v.met === null ? (
        <Badge>Nothing to compare yet</Badge>
      ) : (
        <>
          <Badge color={v.met ? C.green : C.red}>{v.met ? 'Kept' : 'Not kept'}</Badge>{' '}
          <span translate="no">{`${v.kept}/${v.n} · Ø ${v.average}`}</span>
        </>
      )}
    </div>
  )
}
