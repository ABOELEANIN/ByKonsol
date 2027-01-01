'use client'
import { useEffect, useMemo, useState } from 'react'
import { useLocale } from '@/infra/i18n/client'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { companyLists } from '../data/orgTypes'
import { NO_LISTS, type CompanyLists } from '../lib/companyProfile'

/** The lists of the company profile in the language of the viewer; empty until they are there */
export function useCompanyLists() {
  const supabase = useMemo(() => createClient(), [])
  const locale = useLocale()
  const [lists, setLists] = useState<CompanyLists>(NO_LISTS)
  useEffect(() => {
    companyLists(supabase, { p_lang: locale }).then(({ data }) => setLists(recordOf<CompanyLists>(data) ?? NO_LISTS))
  }, [supabase, locale])
  return lists
}
