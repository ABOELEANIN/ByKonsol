'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useLocale } from '@/infra/i18n/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf, unread } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { orgAdminDelete, orgAdminGet, orgAdminLists, orgAdminSave } from '../data/orgAdmin'
import type { OrgDetail, OrgLists, Part, Row } from '../lib/orgDetails'

/** All details of one organization, and saving and deleting its parts. */
export function useOrgDetails(id: string, flash: (text: string, ok?: boolean) => void, onChanged: () => void) {
  const supabase = useMemo(() => createClient(), [])
  const locale = useLocale()
  const [detail, setDetail] = useState<OrgDetail | null>(null)
  const [lists, setLists] = useState<OrgLists>({ countries: [], site_types: [] })
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [d, l] = await Promise.all([
      orgAdminGet(supabase, { p_org: id }),
      orgAdminLists(supabase, { p_lang: locale }),
    ])
    const failed = unread(d, l)
    setWhy(failed)
    if (failed) return
    setDetail(recordOf<OrgDetail>(d.data))
    const found = recordOf<OrgLists>(l.data)
    setLists({ countries: found?.countries || [], site_types: found?.site_types || [] })
  }, [id, locale, supabase])
  useEffect(() => {
    load()
  }, [load])

  /** The answer is the organization as it is now */
  const run = async (question: PromiseLike<{ data: Json | null; error: { message: string } | null }>, done: string) => {
    setBusy(true)
    const { data, error } = await question
    setBusy(false)
    if (error) flash(errorText(error), false)
    else {
      setDetail(recordOf<OrgDetail>(data))
      flash(done)
      onChanged()
    }
    return !error
  }
  return {
    ...{ detail, lists, why, busy, load },
    save: (part: 'card' | Part, row: Row) =>
      run(orgAdminSave(supabase, { p_org: id, p_part: part, p: row as Json }), 'Saved'),
    remove: (part: Part, row: string) =>
      run(orgAdminDelete(supabase, { p_org: id, p_part: part, p_id: row }), 'Deleted'),
  }
}
export type OrgDetails = ReturnType<typeof useOrgDetails>
