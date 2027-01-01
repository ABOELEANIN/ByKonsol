import { useState, type Dispatch, type SetStateAction } from 'react'
import { createClient } from '@/infra/supabase/client'
import { needed, recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { startChoices } from '../data/goods'
import { modulesWith, type StartChoices } from '../lib/goods'
import type { EMPTY } from './newRequest'

type SetForm = Dispatch<SetStateAction<typeof EMPTY>>
/** From which own site the goods leave, or where they arrive: it decides with the other side between FIN or FOU and LIN or LOU (docs/adr/0084) */
export function useOwnSite(first: StartChoices | null, setForm: SetForm, refused: (why: string) => void) {
  const [choices, setChoices] = useState(first)
  /** The same vendors and customers, but their goods may cross the customs border now, or no longer */
  async function chooseSite(own_site: string, kind: string) {
    try {
      const next = recordOf<StartChoices>(needed(await startChoices(createClient(), own_site)))
      setChoices(next)
      setForm(f => {
        const module_code = modulesWith(next, kind, f.counterparty_id)[0] ?? f.module_code
        return { ...f, own_site, trade_capacity: '', module_code }
      })
    } catch (e) {
      refused(errorText(e))
    }
  }
  return { choices, chooseSite }
}
