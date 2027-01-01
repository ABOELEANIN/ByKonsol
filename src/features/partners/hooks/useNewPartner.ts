'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { partyAreasChanged } from '@/infra/i18n/partnerAreas'
import { errMsg } from '@/shared/ui/kit'
import { rowsOf, unread } from '@/shared/lib/answers'
import { orgLookupByIdentifier, pv2SavePartner } from '../data/partners'
import { EMPTY_PARTNER, canLookUp, partnerToSave, type FoundOrg, type NewPartner } from '../lib/partnerList'

/** The window that adds an external organization: its fields, the search by tax ID, and saving. */
export function useNewPartner({
  tenant,
  onSaved,
  onError,
}: {
  tenant: string
  onSaved: (id: string) => void
  onError: (m: string) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [f, setF] = useState<NewPartner>(EMPTY_PARTNER)
  const [found, setFound] = useState<FoundOrg | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (change: Partial<NewPartner>) => setF(x => ({ ...x, ...change }))

  const { tax, country } = f
  const told = useRef(onError) // made again on every redraw: no reason to look again
  told.current = onError
  useEffect(() => {
    if (!canLookUp(tax, country)) return
    let live = true
    let hitName = ''
    const h = setTimeout(async () => {
      const answer = await orgLookupByIdentifier(supabase, { p_type: 'TAX', p_country: country, p_value: tax })
      if (!live) return
      const why = unread(answer)
      if (why) told.current(why) // it may be in the list already, so silence would say too much
      const hit = rowsOf<FoundOrg>(answer.data)[0]
      if (!hit) return
      setFound(hit)
      hitName = hit.name
      setF(x => (x.name ? x : { ...x, name: hit.name })) // a name typed meanwhile stays
    }, 400)
    return () => {
      live = false
      clearTimeout(h)
      setFound(null)
      // the name came with the other tax ID, so it goes with it
      setF(x => (hitName && x.name === hitName ? { ...x, name: '' } : x))
    }
  }, [tax, country, supabase])

  const save = async () => {
    setBusy(true)
    const { data, error } = await pv2SavePartner(supabase, { p: partnerToSave(f, tenant, found) })
    setBusy(false)
    if (error) onError(errMsg(error))
    else {
      partyAreasChanged()
      onSaved(data as string)
    }
  }
  return { f, set, found, busy, save }
}
