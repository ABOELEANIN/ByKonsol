import { useState } from 'react'
import { Btn, C, Input } from '@/shared/ui/kit'

/** Asks for the reason before something is taken back. The row stays in the history. */
export function ReverseButton({ busy, reverse }: { busy: boolean; reverse: (note: string) => Promise<boolean> }) {
  const [note, setNote] = useState<string | null>(null)
  if (note === null)
    return (
      <Btn small variant="ghost" color={C.red} onClick={() => setNote('')}>
        REVERSE
      </Btn>
    )
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <Input
        aria-label="Reason"
        placeholder="Reason"
        value={note}
        maxLength={2000}
        onChange={e => setNote(e.target.value)}
        style={{ minWidth: 140 }}
      />
      <Btn
        small
        color={C.red}
        disabled={busy || !note.trim()}
        onClick={async () => {
          if (await reverse(note)) setNote(null)
        }}
      >
        REVERSE
      </Btn>
      <Btn small variant="ghost" onClick={() => setNote(null)}>
        CANCEL
      </Btn>
    </div>
  )
}
