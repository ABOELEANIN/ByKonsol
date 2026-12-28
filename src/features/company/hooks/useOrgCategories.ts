'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useLocale } from '@/infra/i18n/client'
import { rowsOf } from '@/shared/lib/answers'
import { listOrgCategories } from '../data/orgTypes'

/** One category of an organization type: MKTO, MFG, Make to Order */
export type OrgCategory = { code: string; org_type: string; name: string }

/** The categories of all organization types in the language of the viewer, and one of them as CODE · Name (docs/adr/0056). */
export function useOrgCategories() {
  const supabase = useMemo(() => createClient(), [])
  const locale = useLocale()
  const [categories, setCategories] = useState<OrgCategory[]>([])
  useEffect(() => {
    listOrgCategories(supabase, { p_lang: locale }).then(({ data }) => setCategories(rowsOf<OrgCategory>(data)))
  }, [supabase, locale])
  const labelOf = useCallback(
    (code: string) => {
      const name = categories.find(x => x.code === code)?.name
      return name ? `${code} · ${name}` : code
    },
    [categories],
  )
  return { categories, labelOf }
}
