'use client'
import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { createClient } from '@/infra/supabase/client'
import { OWN_ICONS_STYLE, ownIconsCss } from '@/shared/lib/ownIcons'
import { errMsg } from '@/shared/ui/kit'
import { refusal } from '@/shared/ui/refusal'
import { ownIcons, removeOwnIcon, saveOwnIcon } from '../data/icons'

export type OwnIconRow = { name: string; note: string | null; updated_at: string }

/** The uploaded pictures and the changes to them. A change shows at once here, for others at their next page load. */
export function useIconLibrary(flash: (msg: string, ok?: boolean) => void) {
  const t = useT()
  const [own, setOwn] = useState<Map<string, OwnIconRow> | null>(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await ownIcons(createClient())
    if (error) return setFailed(errMsg(error))
    setFailed('')
    setOwn(new Map(data.map(r => [r.name, r])))
    const style = document.getElementById(OWN_ICONS_STYLE)
    if (style) style.textContent = ownIconsCss(data)
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const change = async (run: () => PromiseLike<{ error: unknown; data?: unknown }>, done: string) => {
    setBusy(true)
    const refused = refusal(await run())
    if (refused) flash(refused, false)
    else {
      // without an answer the others see it a few minutes later
      await Promise.all([load(), fetch('/api/icons', { method: 'POST' }).catch(() => null)])
      flash(t(done))
    }
    setBusy(false)
    return !refused
  }
  const save = (icon: { name: string; dark: string; light: string | null; note: string }) =>
    change(
      () =>
        saveOwnIcon(createClient(), { ...icon, note: icon.note.trim() || null, updated_at: new Date().toISOString() }),
      'Picture saved. Everybody sees it at the next page they open.',
    )
  const remove = (name: string) => change(() => removeOwnIcon(createClient(), name), 'The first picture is back.')

  return { own, failed, busy, load, save, remove }
}
