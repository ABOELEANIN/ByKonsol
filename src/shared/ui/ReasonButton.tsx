import { useState } from 'react'
import { Btn, C, Input } from './kit'

/** Asks for the reason before something is taken back. The row stays in the history. */
export function ReasonButton({
  busy,
  run,
  label = 'REVERSE',
}: {
  busy: boolean
  run: (note: string) => Promise<boolean>
  label?: string
}) {
  const [note, setNote] = useState<string | null>(null)
  if (note === null)
    return (
      <Btn small variant="ghost" color={C.red} onClick={() => setNote('')}>
        {label}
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
          if (await run(note)) setNote(null)
        }}
      >
        {label}
      </Btn>
      <Btn small variant="ghost" onClick={() => setNote(null)}>
        CANCEL
      </Btn>
    </div>
  )
}
