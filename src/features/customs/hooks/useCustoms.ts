'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { errMsg } from '@/shared/ui/kit'
import { rowsOf } from '@/shared/lib/answers'
import {
  cstDeclarationGet,
  cstDeclarationSave,
  declarationCorrection,
  cstHome,
  customsStart,
  hsSearch,
  invoiceGet,
  invoiceSave,
} from '../data/customs'
import type { Dec, Home, Inv, Opt } from '../lib/customs'
import { keyed } from '../lib/sources'
import { forForm, hsOptions, hsWorthAsking, newDeclaration } from '../lib/declaration'
import { useRecordForm } from './useRecordForm'
import { useSuggestions } from './useSuggestions'

const invoiceForForm = (data: Inv): Inv => ({ ...data, lines: data.lines || [] })

/** The customs screen: its two lists, the suggestions, and the forms of a declaration and an invoice */
export function useCustoms(flash: (text: string, ok?: boolean) => void) {
  const supabase = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const declaration = useRecordForm<Dec>(flash, forForm)
  const invoice = useRecordForm<Inv>(flash, invoiceForForm)

  const load = useCallback(async () => {
    const { data, error } = await cstHome(supabase)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(data)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  const askHs = useCallback(
    async (text: string) => {
      const { data } = await hsSearch(supabase, { p_q: text })
      return hsOptions(rowsOf<Parameters<typeof hsOptions>[0][number]>(data))
    },
    [supabase],
  )
  const hs = useSuggestions(askHs, hsWorthAsking)

  /** Counts saved declarations, so that lists made from them are read again */
  const [saves, setSaves] = useState(0)
  async function saveDeclaration() {
    const sent = declaration.record
    if (!sent) return
    if (!sent.lines?.length) {
      flash('Add at least one line', false)
      return
    }
    if (!(await declaration.save(sent, p => cstDeclarationSave(supabase, { p: keyed(p) })))) return
    flash('Saved. Duty and VAT estimated.')
    setSaves(n => n + 1)
    load()
  }
  /** What customs decided about a filed declaration; the form is read again, because the answer changes it */
  async function correct(id: string, p: Record<string, unknown>) {
    const { error } = await declarationCorrection(supabase, { p: p as Json })
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash('Saved')
    declaration.read(cstDeclarationGet(supabase, { p_id: id }))
    load()
    return true
  }
  async function saveInvoice() {
    const sent = invoice.record
    if (!sent) return
    if (!sent.lines?.length) {
      flash('Add at least one line', false)
      return
    }
    if (!(await invoice.save(sent, p => invoiceSave(supabase, { p })))) return
    flash('Saved')
    load()
  }

  const shipOpts: Opt[] = (home?.shipments || []).map(s => ({ value: s.id, label: s.reference }))
  return {
    supabase,
    flash,
    ...{ home, why, load },
    shipOpts,
    hs,
    declaration,
    invoice,
    openDeclaration: (id: string) => declaration.read(cstDeclarationGet(supabase, { p_id: id })),
    startFor: (shipment: string, regime?: string) =>
      declaration.read(customsStart(supabase, { p_shipment: shipment, p_regime: regime })),
    startDeclaration: (type: 'ICD' | 'ECD') => declaration.show(newDeclaration(type)),
    saveDeclaration,
    correct,
    saves,
    openInvoice: (id: string) => invoice.read(invoiceGet(supabase, { p_id: id })),
    startInvoice: () => invoice.show({ direction: 'PURCHASE', currency: 'USD', lines: [{ quantity: '' }] }),
    saveInvoice,
  }
}
export type Customs = ReturnType<typeof useCustoms>
