import type { EntryMode } from '@/shared/lib/entryMode'
import { C, exo } from './kit'

/** On a screen: what is switched off, if anything is */
export const EntryNote = ({ mode, manual, source }: { mode: EntryMode; manual: string; source: string }) =>
  mode === 'BOTH' ? null : (
    <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginBottom: 12 }}>
      {mode === 'MANUAL' ? manual : source}
    </div>
  )
