'use client'
import { Btn, Select } from '@/shared/ui/kit'
import { NO_FILTER, PROCEDURES, PURPOSES, SCENARIOS, TREATMENTS, WAYS, type Filter } from '../lib/clearance'
import { REGIMES } from '../lib/customs'

const CHOICES = [
  { key: 'way', all: 'Imports and exports', options: WAYS },
  { key: 'regime', all: 'All regimes', options: REGIMES },
  { key: 'procedure', all: 'All procedures', options: PROCEDURES },
  { key: 'scenario', all: 'All export scenarios', options: SCENARIOS },
  { key: 'purpose', all: 'All import purposes', options: PURPOSES },
  { key: 'treatment', all: 'All customs treatments', options: TREATMENTS },
] as const

/** Only the declarations of one regime, procedure, import purpose or customs treatment */
export function DeclarationFilter({ of, set }: { of: Filter; set: (to: Filter) => void }) {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: 12, alignItems: 'center' }}>
      {CHOICES.map(c => (
        <div key={c.key} style={{ width: 230 }}>
          <Select
            aria-label={c.all}
            value={of[c.key]}
            placeholder={c.all}
            onChange={(v: string) => set({ ...of, [c.key]: v })}
            options={[...c.options]}
          />
        </div>
      ))}
      {Object.values(of).some(Boolean) && (
        <Btn small variant="ghost" onClick={() => set(NO_FILTER)}>
          SHOW ALL
        </Btn>
      )}
    </div>
  )
}
