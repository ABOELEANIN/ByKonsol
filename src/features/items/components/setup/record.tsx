'use client'
import { useState } from 'react'
import { Btn, C, errMsg } from '@/shared/ui/kit'

type Saving = PromiseLike<{ error: { message: string } | null }>

/** Saves or removes the record of a window: one at a time, and a refusal stays on the screen with its reason. */
export function useSaving(flash: (m: string, ok?: boolean) => void) {
  const [busy, setBusy] = useState(false)
  async function run(saving: Saving, done: string, then: () => void) {
    setBusy(true)
    const { error } = await saving
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(done)
    then()
  }
  return { busy, run }
}

/** The buttons under a record: REMOVE for one that exists, CANCEL (CLOSE for a reader) and SAVE. */
export function RecordButtons({
  busy,
  write = true,
  ready,
  onSave,
  onClose,
  onRemove,
  removeText = 'REMOVE',
}: {
  busy: boolean
  write?: boolean
  /** everything that has to be filled in is filled in */
  ready: boolean
  onSave: () => void
  onClose: () => void
  /** left out when the record is new or may not be removed */
  onRemove?: false | (() => void)
  removeText?: string
}) {
  return (
    <>
      {onRemove && write && (
        <Btn variant="ghost" color="#FB7185" onClick={onRemove} disabled={busy}>
          {removeText}
        </Btn>
      )}
      <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
        {write ? 'CANCEL' : 'CLOSE'}
      </Btn>
      {write && (
        <Btn disabled={busy || !ready} onClick={onSave}>
          {busy ? 'SAVING…' : 'SAVE'}
        </Btn>
      )}
    </>
  )
}
