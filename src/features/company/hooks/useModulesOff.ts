'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { modulesGet } from '../data/features'

type FlowsAnswer = { off?: unknown; flows?: { code: string; enabled: boolean }[] }
/** What is off for the person, and the kinds of shipment that are off for the whole organization */
export const offOf = (data: FlowsAnswer): string[] => [
  ...new Set([
    ...(Array.isArray(data.off) ? (data.off as string[]) : []),
    ...(data.flows ?? []).filter(f => !f.enabled).map(f => f.code),
  ]),
]

/** The modules that the signed-in person cannot use: switched off for the person (public.user_module_settings), or a kind of
 *  shipment that is off for the organization. None until loaded. */
export function useModulesOff(): string[] {
  const [codes, setCodes] = useState<string[]>([])
  useEffect(() => {
    let off = false
    const read = () =>
      modulesGet(createClient()).then(({ data }) => {
        if (!off && Array.isArray(data?.off)) setCodes(offOf(data))
      })
    read()
    window.addEventListener('byk-modules-changed', read)
    return () => {
      off = true
      window.removeEventListener('byk-modules-changed', read)
    }
  }, [])
  return codes
}
