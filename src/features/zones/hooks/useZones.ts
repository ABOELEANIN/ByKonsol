import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/zones'
import type { LicenceForm } from '../lib/licences'
import type { Certificate, CertificateForm, Home, Period, PeriodLine, RuleForm, Step } from '../lib/zones'

export type Tab = 'PERIODS' | 'PRODUCTION' | 'CERTIFICATES' | 'LICENCES' | 'RULES'
export type NewPeriod = { regime: string; first_day: string; last_day: string; note: string }

/** The page FREE & ECONOMIC ZONES: what is read, and every change that can be made */
export function useZones(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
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
    const { data: answer, error } = await data.zonesHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  const loadLines = useCallback(
    async (of: string) => {
      const { data: answer, error } = await data.periodLines(db, of)
      setLinesWhy(error ? errMsg(error) : '')
      if (!error) setLines({ of, rows: rowsOf(answer) })
    },
    [db],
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
    ...{ home, why, load, tab, setTab, busy, newPeriod, period, certificate, step, licence, rule },
    // the lines of the period that is open, never those of the one before
    lines: lines && lines.of === open ? lines.rows : null,
    ...{ linesWhy, loadLines, change },
    addPeriod: (p: NewPeriod) => newPeriod.save(() => change(() => data.savePeriod(db, p))),
    saveCounts: (p: Json) => period.save(() => change(() => data.savePeriod(db, p))),
    closePeriod: (id: string, reference: string) =>
      period.save(() => change(() => data.closePeriod(db, id, reference), 'Closed')),
    reopenPeriod: async (id: string, reason: string) => {
      const ok = await change(() => data.reopenPeriod(db, id, reason), 'Opened again')
      if (ok) period.close()
      return ok
    },
    saveCertificate: (p: CertificateForm) => certificate.save(() => change(() => data.saveCertificate(db, p))),
    saveStep: (p: Json) => step.save(() => change(() => data.certificateStep(db, p))),
    saveLicence: (p: LicenceForm) => licence.save(() => change(() => data.saveLicence(db, p))),
    saveRule: (p: Json) => rule.save(() => change(() => data.saveRule(db, p))),
    endRule: (id: string, day: string) => rule.save(() => change(() => data.endRule(db, id, day))),
  }
}
export type Zones = ReturnType<typeof useZones>
