import { useState } from 'react'
import { Btn, Input } from '@/shared/ui/kit'

/** The day the goods left the country and the paper that shows it */
export function ProofButton({ busy, run }: { busy: boolean; run: (day: string, ref: string) => Promise<boolean> }) {
  const [f, setF] = useState<{ day: string; ref: string } | null>(null)
  if (!f)
    return (
      <Btn small variant="ghost" onClick={() => setF({ day: '', ref: '' })}>
        PROOF OF DEPARTURE
      </Btn>
    )
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
      <Input
        aria-label="Left the country on"
        type="date"
        value={f.day}
        onChange={e => setF({ ...f, day: e.target.value })}
      />
      <Input
        aria-label="Number of the paper"
        placeholder="Number of the paper"
        value={f.ref}
        maxLength={200}
        onChange={e => setF({ ...f, ref: e.target.value })}
      />
      <Btn
        small
        disabled={busy || !f.day || !f.ref.trim()}
        onClick={async () => {
          if (await run(f.day, f.ref)) setF(null)
        }}
      >
        SAVE
      </Btn>
      <Btn small variant="ghost" onClick={() => setF(null)}>
        CANCEL
      </Btn>
    </div>
  )
}
