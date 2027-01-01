import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { fitsMode } from '@/shared/lib/vehicles'
import { mailLoad, submitLoad } from '../data/load'
import {
  countryChoices,
  filterOf,
  passes,
  providersOf,
  sumOf,
  usedOf,
  type Filter,
  type Load,
  type LoadChoices,
  type Quantities,
} from '../lib/load'

/** The window of STEP 3: filters, the chosen requests, their equipment, and submitting them */
export function useNewLoad(choices: LoadChoices, first?: string) {
  const router = useRouter()
  const start = choices.requests.filter(r => r.id === first && !r.missing)
  const [filter, setFilter] = useState<Filter>(filterOf(start[0]))
  const [ids, setIds] = useState<string[]>(start.map(r => r.id))
  const [typed, setTyped] = useState<Quantities>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')

  const shown = choices.requests.filter(r => passes(r, filter))
  const chosen = shown.filter(r => ids.includes(r.id))
  // the vehicles somebody chose stand under the equipment of the mode
  const own = Object.keys(typed).filter(code => fitsMode(code, filter.mode))
  const list = [...(choices.equipment[filter.mode] ?? []), ...own.map(code => ({ code, whole: true }))]
  // a volume or weight starts with that of the requests, until somebody enters another
  const form: Quantities = Object.fromEntries(
    list.map(e => [e.code, typed[e.code] ?? (e.whole ? '' : sumOf(chosen, e.code))]),
  )
  const used = usedOf(form, list)

  /** A filter takes back the ones after it, and what was chosen */
  function narrow(change: Partial<Filter>) {
    const next = { ...filter, ...change }
    if ('flow' in change) next.mode = ''
    if (!('country' in change)) {
      const left = next.mode ? countryChoices(choices.requests, next) : []
      next.country = left.length === 1 ? left[0] : ''
    }
    setFilter(next)
    setIds([])
    setTyped({})
  }
  const toggle = (id: string) => setIds(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])

  async function submit() {
    setBusy(true)
    setWhy('')
    const { data, error } = await submitLoad(createClient(), {
      ...{ requests: chosen.map(r => r.id), equipment: used, note },
    })
    const load = recordOf<Load>(data)
    if (error || !load) {
      setBusy(false)
      return setWhy(error ? errorText(error) : 'Something went wrong. Please try again.')
    }
    // the notice stands in the app now; the e-mail to those who decide is on top of that
    // eslint-disable-next-line local/answer-read -- the page that opens now says whether an e-mail went out
    if (!load.shipment) await mailLoad(load.id)
    router.push(load.shipment ? `/shipments/${load.shipment.id}` : `/shipments/load/${load.id}`)
  }
  return {
    ...{ filter, narrow, shown, chosen, toggle, list, form, used, note, setNote, busy, why, submit },
    ...{ setQty: (code: string, qty: string) => setTyped({ ...typed, [code]: qty }) },
    countries: countryChoices(choices.requests, filter),
    providers: providersOf(chosen),
    ready: !!filter.flow && !!filter.mode && !!filter.country,
  }
}
export type NewLoad = ReturnType<typeof useNewLoad>
