'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import { rowsOf } from '@/shared/lib/answers'
import {
  cstDeclarationGet,
  cstDeclarationSave,
  cstHome,
  hsSearch,
  invoiceGet,
  invoiceSave,
  unlocodeSearch,
} from '../data/customs'
import type { Dec, Home, Inv, Opt } from '../lib/customs'
import { forForm, hsOptions, hsWorthAsking, newDeclaration, portOptions } from '../lib/declaration'
import { useRecordForm } from './useRecordForm'
import { useSuggestions } from './useSuggestions'

const invoiceForForm = (data: Inv): Inv => ({ ...data, lines: data.lines || [] })
const twoLetters = (text: string) => text.length >= 2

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
  const askPorts = useCallback(
    async (text: string) => {
      const { data } = await unlocodeSearch(supabase, { p_q: text, p_limit: 20 })
      return portOptions(rowsOf<Parameters<typeof portOptions>[0][number]>(data))
    },
    [supabase],
  )
  const hs = useSuggestions(askHs, hsWorthAsking)
  const ports = useSuggestions(askPorts, twoLetters)

  async function saveDeclaration() {
    const sent = declaration.record
    if (!sent) return
    if (!sent.lines?.length) {
      flash('Add at least one line', false)
      return
    }
    if (!(await declaration.save(sent, p => cstDeclarationSave(supabase, { p })))) return
    flash('Saved. Duty and VAT estimated.')
    load()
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
    ports,
    declaration,
    invoice,
    openDeclaration: (id: string) => declaration.read(cstDeclarationGet(supabase, { p_id: id })),
    startDeclaration: (type: 'ICD' | 'ECD') => declaration.show(newDeclaration(type)),
    saveDeclaration,
    openInvoice: (id: string) => invoice.read(invoiceGet(supabase, { p_id: id })),
    startInvoice: () => invoice.show({ direction: 'PURCHASE', currency: 'USD', lines: [{ quantity: '' }] }),
    saveInvoice,
  }
}
export type Customs = ReturnType<typeof useCustoms>
