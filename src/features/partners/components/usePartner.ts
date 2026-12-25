'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT } from '@/infra/i18n/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { refusal } from '@/shared/ui/refusal'
import { pv2Detail } from '../data/partners'
import type { Detail, RoleType } from './partnersShared'

type Card = {
  name: string
  local: string
  country: string
  /** Code in core.org_type, '' = no type yet */
  type: string
  alias: string
  code: string
  active: boolean
}

export type PartnerProps = {
  id: string
  /** Its card and code may be changed here; if not they come from a file */
  byHand: boolean
  onClose: () => void
  onChanged: () => void
  roleTypes: RoleType[]
  cname: (c: string | null) => string
  roleLabel: (r: string) => string
  flash: (m: string, ok?: boolean) => void
}

/** One external organization: loads it, holds the card being edited, and runs a change (message, reload). */
export function usePartner({ id, onClose, onChanged, roleTypes, cname, roleLabel, flash }: PartnerProps) {
  const supabase = useMemo(() => createClient(), [])
  const t = useT()
  const [d, setD] = useState<Detail | null>(null)
  const [busy, setBusy] = useState(false)
  const [card, setCard] = useState<Card | null>(null)
  const [confirm, setConfirm] = useState<{ msg: string; run: () => Promise<void> } | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await pv2Detail(supabase, { p_rel: id })
    const x = recordOf<Detail>(data)
    if (error || !x) {
      flash(error ? errMsg(error) : 'Something went wrong. Please try again.', false)
      onClose()
      return
    }
    setD(x)
    setCard({
      name: x.org.name,
      local: x.org.legal_name_local || '',
      country: x.org.country_code || '',
      type: x.org.org_type || '',
      alias: x.relationship.alias || '',
      code: x.relationship.partner_code,
      active: x.relationship.is_active,
    })
  }, [supabase, id]) // eslint-disable-line react-hooks/exhaustive-deps -- onClose is made again on every redraw of the list behind the drawer
  useEffect(() => {
    load()
  }, [load])

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null; data?: unknown }>, ok = t('Saved')) => {
    setBusy(true)
    const refused = refusal(await fn())
    setBusy(false)
    if (refused) {
      flash(refused, false)
      return false
    }
    flash(ok)
    await load()
    onChanged()
    return true
  }

  if (!d || !card) return null
  return { d, card, setCard, busy, run, confirm, setConfirm, supabase, cname, roleLabel, roleTypes, flash }
}

export type PartnerModel = NonNullable<ReturnType<typeof usePartner>>
