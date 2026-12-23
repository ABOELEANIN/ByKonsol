'use client'
import { useCallback, useRef, useState } from 'react'
import { errMsg } from '@/shared/ui/kit'
import { afterSave } from '../lib/declaration'

type Answer = PromiseLike<{ data: unknown; error: unknown }>

/**
 * The form of one record in a drawer: opened, changed, saved and closed. An answer that arrives after the form was
 * closed or another record was opened is not shown.
 */
export function useRecordForm<T extends { id?: string }>(
  flash: (text: string, ok?: boolean) => void,
  forForm: (data: T) => T,
) {
  const [record, setRecord] = useState<T | null>(null)
  const [busy, setBusy] = useState(false)
  const round = useRef(0)

  const show = useCallback((r: T | null) => {
    round.current++
    setBusy(false)
    setRecord(r)
  }, [])

  const read = useCallback(
    async (answer: Answer) => {
      const mine = ++round.current
      const { data, error } = await answer
      if (mine !== round.current) return
      if (error) flash(errMsg(error), false)
      else setRecord(forForm(data as T))
    },
    [flash, forForm],
  )

  /** True when the record is stored */
  const save = useCallback(
    async (sent: T, store: (r: T) => Answer) => {
      const mine = round.current
      setBusy(true)
      const { data, error } = await store(sent)
      const same = mine === round.current
      if (same) setBusy(false)
      if (error) {
        flash(errMsg(error), false)
        return false
      }
      if (same) setRecord(now => afterSave(now, sent, forForm(data as T)))
      return true
    },
    [flash, forForm],
  )
  return { record, setRecord, busy, show, read, save }
}
