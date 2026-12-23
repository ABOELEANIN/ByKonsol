'use client'

import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT, useLocale } from '@/infra/i18n/client'
import { errMsg, Field, Input, Select } from '@/shared/ui/kit'
import { listOrgTypes, orgTypeOf, orgTypeSet } from '../data/orgTypes'

export type OrgType = { code: string; name: string }

/** The organization types in the language of the viewer, and the name of one. */
export function useOrgTypes() {
  const supabase = useMemo(() => createClient(), [])
  const locale = useLocale()
  const [types, setTypes] = useState<OrgType[]>([])
  useEffect(() => {
    listOrgTypes(supabase, { p_lang: locale }).then(({ data }) => setTypes((data || []) as OrgType[]))
  }, [supabase, locale])
  const nameOf = (code: string | null | undefined) => (code ? types.find(x => x.code === code)?.name || code : '')
  return { types, nameOf }
}

export function OrgTypeSelect({
  value,
  onChange,
  types,
  style,
}: {
  value: string
  onChange: (code: string) => void
  types: OrgType[]
  style?: CSSProperties
}) {
  const t = useT()
  return (
    <Select
      value={value}
      onChange={onChange}
      placeholder={t('No type yet')}
      options={types.map(x => ({ value: x.code, label: `${x.code} · ${x.name}` }))}
      style={style}
    />
  )
}

/** The type in a form: a choice, or its name for a person who may not change it. */
export function OrgTypeField({
  value,
  edit,
  onChange,
}: {
  value: string
  edit: boolean
  onChange: (code: string) => void
}) {
  const t = useT()
  const { types, nameOf } = useOrgTypes()
  return (
    <Field label={t('Organization type')}>
      {edit ? (
        <OrgTypeSelect value={value} onChange={onChange} types={types} />
      ) : (
        <Input value={nameOf(value) || t('No type yet')} disabled readOnly />
      )}
    </Field>
  )
}

/** The type of one organization; choosing another saves it at once. */
export function OrgTypeEditor({ companyId, flash }: { companyId: string; flash: (msg: string, ok?: boolean) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const t = useT()
  const { types } = useOrgTypes()
  const [type, setType] = useState('')
  useEffect(() => {
    let live = true
    setType('')
    orgTypeOf(supabase, { p_ids: [companyId] }).then(({ data }) => {
      if (live) setType(data?.[0]?.org_type || '')
    })
    return () => {
      live = false
    }
  }, [supabase, companyId])

  const save = async (code: string) => {
    const before = type
    setType(code)
    const { error } = await orgTypeSet(supabase, { p_company: companyId, p_type: code })
    if (error) setType(before)
    flash(error ? errMsg(error) : t('Saved'), !error)
  }
  return (
    <div style={{ width: 280 }}>
      <Field label={t('ORGANIZATION TYPE')}>
        <OrgTypeSelect value={type} onChange={save} types={types} />
      </Field>
    </div>
  )
}
