'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import { findImportProfile, saveImportProfile } from '../data/imports'
import { dataRows, EMPTY_MAPPING, profileName, samples, stillNeeded, withSource } from '../lib/mappingRules'
import type { OrderKind } from '../lib/ordersExcel'
import {
  distinctUoms,
  looksLikeHeader,
  signatureOf,
  suggestFromHeader,
  suggestUom,
  type FieldKey,
  type Mapping,
} from '../lib/ordersMapping'
import type { Flash } from './useOrderList'

// The layout of a file does not depend on what the person ticks, so the mapping is found again next time
const layoutOf = (rows: string[][]) => signatureOf(rows, looksLikeHeader(rows))

/** The matching of a report's columns: saved for this layout, or suggested from the column titles */
export function useImportMapping({
  open,
  rows,
  fileName,
  kind,
  company,
  uomCodes,
  flash,
}: {
  open: boolean
  rows: string[][]
  fileName: string
  kind: OrderKind
  company: string
  uomCodes: string[]
  flash: Flash
}) {
  const supabase = useMemo(() => createClient(), [])
  const flashRef = useRef(flash)
  flashRef.current = flash
  const [map, setMap] = useState<Mapping>(EMPTY_MAPPING)
  const [profile, setProfile] = useState<{ id?: string; name: string } | null>(null)
  const ncols = useMemo(() => Math.max(0, ...rows.slice(0, 50).map(r => r.length)), [rows])

  // Start from a saved mapping for this layout, else from the column titles
  useEffect(() => {
    if (!open || !rows.length) return
    const header = looksLikeHeader(rows)
    const sig = layoutOf(rows)
    let alive = true
    ;(async () => {
      const { data, error } = await findImportProfile(supabase, company, kind, sig)
      if (!alive) return
      if (error) flashRef.current(errMsg(error), false) // the saved mapping is there and not used
      if (data) {
        setMap(data.mapping as Mapping)
        setProfile({ id: data.id, name: data.name })
        return
      }
      const fields = header ? suggestFromHeader(rows[0], kind) : {}
      setMap({ fields, uom: {}, skipNoItemCode: true, headerRow: header })
      setProfile({ name: profileName(fileName) })
    })()
    return () => {
      alive = false
    }
  }, [open, rows, company, kind, supabase, fileName])

  // Suggest portal codes for UOM texts not mapped yet
  const uomValues = useMemo(() => distinctUoms(rows, map), [rows, map.fields.uom?.col, map.headerRow]) // eslint-disable-line react-hooks/exhaustive-deps -- only these two choices change the list of units
  useEffect(() => {
    const missing = uomValues.filter(u => map.uom[u.value] === undefined)
    if (missing.length)
      setMap(m => ({
        ...m,
        uom: { ...m.uom, ...Object.fromEntries(missing.map(u => [u.value, suggestUom(u.value, uomCodes)])) },
      }))
  }, [uomValues]) // eslint-disable-line react-hooks/exhaustive-deps -- suggests a code for units that are new in the list; a choice the person makes must stay

  const body = dataRows(rows, map)
  async function save() {
    const name = (profile?.name || 'Report').trim()
    const { data, error } = await saveImportProfile(supabase, {
      tenant_id: company,
      kind,
      name,
      signature: layoutOf(rows),
      mapping: map,
    })
    if (error) {
      flash(`The mapping was not saved: ${error.message}`, false)
      return
    }
    setProfile({ id: data.id, name })
  }
  return {
    ...{ map, setMap, profile, setProfile, ncols, body, uomValues, save },
    sample: (col: number) => samples(body, col),
    /** The title of a column, or its first value */
    title: (col: number) => (map.headerRow ? rows[0][col] : '') || samples(body, col)[0] || '',
    setField: (k: FieldKey, v: string) => setMap(m => withSource(m, k, v)),
    setFixed: (k: FieldKey, fixed: string) => setMap(m => ({ ...m, fields: { ...m.fields, [k]: { fixed } } })),
    missing: stillNeeded(map),
    unmappedUom: uomValues.filter(u => !map.uom[u.value]),
  }
}
export type ImportMapping = ReturnType<typeof useImportMapping>
