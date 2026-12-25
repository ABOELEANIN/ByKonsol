'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { getEntryMode } from '@/shared/data/entryMode'
import { unread } from '@/shared/lib/answers'
import { modeIn, waysOf, type EntryKind, type EntryMode } from '@/shared/lib/entryMode'

/** Which ways of entering data an organization allows. No organization or no answer: both, and the person is told; the database has the last word. */
export function useEntryMode(company: string, kind: EntryKind, flash: (message: string, ok?: boolean) => void) {
  const [mode, setMode] = useState<EntryMode>('BOTH')
  useEffect(() => {
    let off = false
    if (!company) {
      setMode('BOTH')
      return
    }
    getEntryMode(createClient(), company).then(answer => {
      if (off) return
      const failed = unread(answer)
      if (failed) flash(failed, false)
      setMode(modeIn(answer.data, kind))
    })
    return () => {
      off = true
    }
  }, [company, flash, kind])
  return waysOf(mode)
}
