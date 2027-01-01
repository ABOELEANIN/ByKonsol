import { useCallback, useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { declarationChoices } from '../data/customs'
import type { Dec } from '../lib/customs'
import { isExport } from '../lib/declaration'
import { rowsOfChoices, type Choice, type Choices } from '../lib/sources'

/** What the lines of one declaration can take their goods from, read again when its shipment or the search changes */
export function useSources(db: Db, dec: Dec) {
  const [rows, setRows] = useState<Choice[]>([])
  const [needed, setNeeded] = useState(false)
  const [containers, setContainers] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [why, setWhy] = useState('')
  const direction = isExport(dec) ? 'EXPORT' : 'IMPORT'
  const { id, shipment_id } = dec

  const load = useCallback(async () => {
    const p = { declaration_id: id ?? null, shipment_id: shipment_id || null, direction, search }
    const { data, error } = await declarationChoices(db, { p })
    return { error, choices: recordOf<Choices>(data) }
  }, [db, id, shipment_id, direction, search])
  useEffect(() => {
    let mine = true
    const wait = setTimeout(async () => {
      const { error, choices } = await load()
      if (!mine) return
      setWhy(error ? errMsg(error) : '')
      if (error || !choices) return
      setNeeded(choices.needed)
      setContainers(choices.containers ?? [])
      setRows(rowsOfChoices(choices))
    }, 250)
    return () => {
      mine = false
      clearTimeout(wait)
    }
  }, [load])
  return { rows, needed, containers, search, setSearch, why }
}
export type Sources = ReturnType<typeof useSources>
