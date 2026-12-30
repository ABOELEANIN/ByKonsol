'use client'
// ALL SETTINGS > TIME ZONE SETTINGS: in which zone this person sees and types dates with an hour.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { momentText } from '@/shared/lib/when'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { Btn, C, Field, Select, errMsg, exo } from '@/shared/ui/kit'
import { myTimeZone, setMyTimeZone } from '../data/account'
import { zoneChoices, type MyZone } from '../lib/zone'

function Choice({ mine }: { mine: MyZone }) {
  const t = useT()
  const [zone, setZone] = useState(mine.own ?? '')
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const choices = useMemo(() => zoneChoices(mine), [mine])
  const same = mine.country ? `${t("Same as my organization's country")} (${mine.country})` : t('Same as this device')
  const now = momentText(Date.now(), document.documentElement.lang || 'en', {
    ...{ dateStyle: 'full', timeStyle: 'short', timeZone: zone || mine.country || undefined },
  })
  async function save() {
    setBusy(true)
    const { data, error } = await setMyTimeZone(createClient(), zone)
    const wrong = error ? errMsg(error) : data?.ok ? '' : data?.reason || 'Not saved'
    // every date on the page is written again
    if (!wrong) return window.location.assign('/settings?open=time-zone')
    setBusy(false)
    setWhy(wrong)
  }
  return (
    <>
      <Field label="TIME ZONE">
        <div translate="no">
          <Select value={zone} onChange={setZone} options={[{ value: '', label: same }, ...choices]} />
        </div>
      </Field>
      <div style={{ fontFamily: exo, fontSize: 14, color: C.text }}>
        <span>Time there now</span>: <b translate="no">{now}</b>
      </div>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
        Dates with an hour are shown in this time zone, and you type them in it. Free days, demurrage and storage do not
        change.
      </div>
      {why && (
        <div role="alert" style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
          {why}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Btn small color={C.green} disabled={busy || zone === (mine.own ?? '')} onClick={save}>
          SAVE TIME ZONE
        </Btn>
      </div>
    </>
  )
}

function Zone() {
  const [mine, setMine] = useState<MyZone | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await myTimeZone(createClient())
    setWhy(error ? errMsg(error) : '')
    if (!error) setMine(recordOf<MyZone>(data) ?? { own: null, country: null })
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  return (
    <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {mine ? <Choice mine={mine} /> : why ? <NoAnswer why={why} again={load} /> : <span>Loading…</span>}
    </div>
  )
}

export const TimeZoneSettings = () => (
  <SettingsCard id="time-zone" icon="date-and-time" title="TIME ZONE SETTINGS">
    <Zone />
  </SettingsCard>
)
