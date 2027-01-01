'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { modulesGet } from '../data/features'

type Switch = { code: string; enabled: boolean }
type FlowsAnswer = { off?: unknown; flows?: Switch[]; modules?: Switch[] }
/** What is off for the person, and what is off for the whole organization */
export const offOf = (data: FlowsAnswer): string[] => [
  ...new Set([
    ...(Array.isArray(data.off) ? (data.off as string[]) : []),
    ...[...(data.flows ?? []), ...(data.modules ?? [])].filter(m => !m.enabled).map(m => m.code),
  ]),
]

/** The modules that the signed-in person cannot use: switched off for the person (public.user_module_settings) or for the
 *  organization. Null until loaded, and for who belongs to no organization with modules. */
export function useModulesKnown(): string[] | null {
  const [codes, setCodes] = useState<string[] | null>(null)
  useEffect(() => {
    let off = false
    const read = () =>
      modulesGet(createClient()).then(({ data }) => {
        if (!off && Array.isArray(data?.off)) setCodes(data.modules?.length ? offOf(data) : null)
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

const NONE: string[] = []
/** The same, for who only leaves out what is off: nothing is off until it is known */
export const useModulesOff = () => useModulesKnown() ?? NONE
