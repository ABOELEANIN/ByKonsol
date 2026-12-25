import type { EntryMode } from '@/shared/lib/entryMode'
import { EntryNote } from '@/shared/ui/EntryNote'

export const OrderEntryNote = ({ mode, kind }: { mode: EntryMode; kind: string }) =>
  kind === 'SO' ? (
    <EntryNote
      mode={mode}
      manual="Sales orders are entered by hand only. Uploading is switched off in Settings."
      source="Sales orders are read from a source only. Adding and editing by hand is switched off in Settings."
    />
  ) : (
    <EntryNote
      mode={mode}
      manual="Purchase orders are entered by hand only. Uploading is switched off in Settings."
      source="Purchase orders are read from a source only. Adding and editing by hand is switched off in Settings."
    />
  )
