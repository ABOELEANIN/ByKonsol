import { useState } from 'react'
import { useBriefly } from '@/shared/ui/useBriefly'
import { errMsg } from '@/shared/ui/kit'
import { createClient } from '@/infra/supabase/client'

/** One change at a time, and a short message with how it ended */
export function useTplSaving() {
  const [supabase] = useState(() => createClient())
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useBriefly<{ text: string; ok: boolean }>(3000)
  const flash = (text: string, ok = true) => setMsg({ text, ok })
  return {
    ...{ supabase, saving, msg, flash },
    refused: (error: unknown) => flash(errMsg(error), false),
    /** The answer, or null when it was refused (and told) */
    save: async <T>(ask: () => PromiseLike<{ data: T; error: unknown }>): Promise<{ data: T } | null> => {
      if (saving) return null
      setSaving(true)
      const { data, error } = await ask()
      setSaving(false)
      if (error) flash(errMsg(error), false)
      return error ? null : { data }
    },
  }
}
export type TplSaving = ReturnType<typeof useTplSaving>
