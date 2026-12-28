'use client'

import { useCallback, useEffect, useState } from 'react'
import { orgCategoryOf, orgCategorySave, useOrgCategories } from '@/features/company/orgTypes'
import { useT } from '@/infra/i18n/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { meta, Section } from '../partnersShared'
import type { PartnerModel } from '../usePartner'
import { TickedPart } from './TickedPart'

/** public.fn_org_category_of; types: the organization types whose categories fit */
type Mine = { may: boolean; types: string[]; categories: string[] }
const WORDS = {
  title: 'Categories',
  note: 'What this organization does, within its organization type. It can have one category or more.',
  none: 'No category yet',
}

/** What an external organization is within its organization type (docs/adr/0056). */
export default function PartnerCategories({ m }: { m: PartnerModel }) {
  const t = useT()
  const { categories, labelOf } = useOrgCategories()
  const [mine, setMine] = useState<Mine | null>(null)
  const [why, setWhy] = useState('')
  const { supabase, d } = m
  const p_rel = d.relationship.id
  const load = useCallback(async () => {
    const answer = await orgCategoryOf(supabase, { p_rel })
    setWhy(unread(answer))
    setMine(recordOf<Mine>(answer.data) ?? null)
  }, [supabase, p_rel])
  // read again when its type or its roles change
  useEffect(() => {
    load()
  }, [load, d])
  if (why)
    return (
      <Section title={t(WORDS.title)}>
        <span role="alert">{why}</span>
      </Section>
    )
  if (!mine) return null
  if (!mine.types.length)
    return (
      <Section title={t(WORDS.title)}>
        <div style={meta}>{t('Choose the organization type first: each type has its own categories.')}</div>
      </Section>
    )
  const choices = categories
    .filter(x => mine.types.includes(x.org_type))
    .map(x => ({ code: x.code, label: labelOf(x.code) }))
  return (
    <TickedPart
      m={m}
      may={mine.may}
      now={mine.categories}
      choices={choices}
      words={WORDS}
      save={p_categories => orgCategorySave(supabase, { p_rel, p_categories })}
    />
  )
}
