import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { zoneData } from '../data/zones'
import type { LicenceForm } from '../lib/licences'
import type { Zone } from '../lib/zone'
import type { Certificate, CertificateForm, Home, Period, PeriodLine, RuleForm, Step } from '../lib/zones'

export type Tab =
  'PERIODS' | 'PRODUCTION' | 'ENTRIES' | 'OUTSIDE' | 'CERTIFICATES' | 'LICENCES' | 'APPROVALS' | 'RULES' | 'FEES'
export type NewPeriod = { regime: string; first_day: string; last_day: string; note: string }

/** The page of one kind of zone: what is read, and every change that can be made */
export function useZones(zone: Zone, flash: (msg: string, ok?: boolean) => void) {
  const data = useMemo(() => zoneData(createClient(), zone), [zone])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('PERIODS')
  const [busy, setBusy] = useState(false)
  const [lines, setLines] = useState<{ of: string; rows: PeriodLine[] } | null>(null)
  const [linesWhy, setLinesWhy] = useState('')
  const newPeriod = useWindow<NewPeriod>()
  const period = useWindow<Period>()
  const certificate = useWindow<CertificateForm>()
  const step = useWindow<{ certificate: Certificate; step: Step }>()
  const licence = useWindow<LicenceForm>()
  const rule = useWindow<RuleForm>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.home()
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [data])
  useEffect(() => void load(), [load])

  const loadLines = useCallback(
    async (of: string) => {
      const { data: answer, error } = await data.periodLines(of)
      setLinesWhy(error ? errMsg(error) : '')
      if (!error) setLines({ of, rows: rowsOf(answer) })
    },
    [data],
  )
  const open = period.row?.id
  useEffect(() => {
    // opened again after a save: never the counts of before
    setLines(null)
    if (open) void loadLines(open)
  }, [open, loadLines])

  /** Runs one change and tells how it ended; true when it is stored */
  async function change(run: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash(done)
    void load()
    return true
  }
  return {
    ...{ zone, data, home, why, load, tab, setTab, busy, newPeriod, period, certificate, step, licence, rule },
    // the lines of the period that is open, never those of the one before
    lines: lines && lines.of === open ? lines.rows : null,
    ...{ linesWhy, loadLines, change },
    addPeriod: (p: NewPeriod) => newPeriod.save(() => change(() => data.savePeriod(p))),
    saveCounts: (p: Json) => period.save(() => change(() => data.savePeriod(p))),
    closePeriod: (id: string, reference: string) =>
      period.save(() => change(() => data.closePeriod(id, reference), 'Closed')),
    reopenPeriod: async (id: string, reason: string) => {
      const ok = await change(() => data.reopenPeriod(id, reason), 'Opened again')
      if (ok) period.close()
      return ok
    },
    saveCertificate: (p: CertificateForm) =>
      certificate.save(() => change(() => data.saveCertificate({ ...p, regime: zone }))),
    saveStep: (p: Json) => step.save(() => change(() => data.certificateStep(p))),
    saveLicence: (p: LicenceForm) => licence.save(() => change(() => data.saveLicence({ ...p, regime: zone }))),
    saveRule: (p: RuleForm) => rule.save(() => change(() => data.saveRule({ ...p, regime: zone }))),
    endRule: (id: string, day: string) => rule.save(() => change(() => data.endRule(id, day))),
  }
}
export type Zones = ReturnType<typeof useZones>
