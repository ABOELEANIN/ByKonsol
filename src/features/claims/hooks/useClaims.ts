import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { usePapers } from '@/features/customs/papers'
import * as data from '../data/claims'
import { coversOf } from '../lib/claims'
import type {
  Claim,
  ClaimForm,
  DutyLine,
  ExportLine,
  Guarantee,
  GuaranteeForm,
  Home,
  Payment,
  Gap,
  Source,
  Step,
} from '../lib/claims'
import { fileProblem, paperPath, type Paper } from '@/shared/lib/papers'
import type { ProgrammeForm } from '../lib/programmes'
import { useTrademarks } from './useTrademarks'

export type Tab =
  | 'OVERVIEW'
  | 'GUARANTEES'
  | 'CLAIMS'
  | 'TAD'
  | 'PAID'
  | 'DRAWBACK'
  | 'REFUSED'
  | 'RETURNS'
  | 'EXTENSIONS'
  | 'MACHINERY'
  | 'PROGRAMMES'
  | 'FORECAST'
  | 'PAIRS'
  | 'REPORTS'
  | 'SOURCES'
type Lines = { PAY: Payment[] | null; DRW: DutyLine[] | null; FNL: DutyLine[] | null; EDF: ExportLine[] | null }

/** The page GUARANTEES & CLAIMS: what is read, and every change that can be made */
export function useClaims(flash: (msg: string, ok?: boolean) => void, first: Tab = 'OVERVIEW') {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [lines, setLines] = useState<Lines>({ PAY: null, DRW: null, FNL: null, EDF: null })
  const [linesWhy, setLinesWhy] = useState('')
  const [tab, setTab] = useState<Tab>(first)
  const [busy, setBusy] = useState(false)
  const [guarantee, move] = [useWindow<GuaranteeForm>(), useWindow<Guarantee>()]
  const claim = useWindow<ClaimForm>()
  const step = useWindow<{ claim: Claim; step: Step }>()
  const [payment, programme] = [useWindow<Payment>(), useWindow<ProgrammeForm>()]
  const source = useWindow<Partial<Source> & { why?: string }>()
  const gap = useWindow<Partial<Gap>>()
  const reading = useWindow<Record<string, string>>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.claimsHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  const loadLines = useCallback(
    async (kind: keyof Lines) => {
      const { data: answer, error } = await data.claimLines(db, kind)
      setLinesWhy(error ? errMsg(error) : '')
      if (!error) setLines(now => ({ ...now, [kind]: rowsOf(answer) }))
    },
    [db],
  )
  // asked again after every change: a claim takes from what is left of a line
  useEffect(() => {
    if (tab === 'PAID' || tab === 'GUARANTEES') void loadLines('PAY')
  }, [tab, home, loadLines])
  const claimed = claim.row?.module
  useEffect(() => {
    if (claimed) void loadLines(claimed)
  }, [claimed, loadLines])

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
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change })
  return {
    papers,
    ...useTrademarks(db, change),
    ...{ home, why, load, lines, linesWhy, loadLines, tab, setTab, busy },
    ...{ guarantee, move, claim, step, payment, programme, source, gap, reading },
    saveGuarantee: (p: GuaranteeForm) => guarantee.save(() => change(() => data.saveGuarantee(db, coversOf(p)))),
    saveMove: (p: Json) => move.save(() => change(() => data.saveGuaranteeMove(db, p))),
    saveClaim: (p: ClaimForm) => claim.save(() => change(() => data.saveClaim(db, p))),
    saveStep: (p: Json) => step.save(() => change(() => data.saveClaimStep(db, p))),
    savePayment: (p: Json) => payment.save(() => change(() => data.savePayment(db, p))),
    saveProgramme: (p: ProgrammeForm) => programme.save(() => change(() => data.saveProgramme(db, p))),
    saveGap: (p: Json) => gap.save(() => change(() => data.saveGap(db, p))),
    saveReading: (p: Json) => reading.save(() => change(() => data.saveReading(db, p))),
    saveSource: (p: Json) => source.save(() => change(() => data.saveSource(db, p))),
    /** Takes a movement or a step of a claim back; the reason is kept with it */
    reverseMove: (id: number, of: string, note: string) =>
      change(
        () => data.saveGuaranteeMove(db, { guarantee_id: of, kind: 'REVERSAL', reverses_id: id, note }),
        home?.two_people ? 'It waits for a second person' : 'Reversed',
      ),
    takeBack: (id: string) => change(() => data.guaranteeStep(db, { id, action: 'TAKE_BACK' })),
    reverseStep: (id: number, of: string, note: string) =>
      change(() => data.saveClaimStep(db, { claim_id: of, action: 'REVERSE', reverses_id: id, note }), 'Reversed'),
    /** Sends the file, then puts it with the claim. A file that was not taken is deleted again. */
    addPaper: (c: Claim, kind: string, file: File) => {
      const problem = fileProblem(file)
      if (problem) return void flash(problem, false)
      return change(async () => {
        const path = paperPath(home?.organization ?? '', 'claims', c.id, file.name)
        const sent = await data.sendPaper(db, path, file)
        if (sent.error) return sent
        const kept = await data.savePaper(db, { claim_id: c.id, kind, file_name: file.name, storage_path: path })
        if (kept.error) await data.deletePaperFile(db, path)
        return kept
      })
    },
    removePaper: (id: number, note: string) => change(() => data.removePaper(db, id, note), 'Taken out'),
    openPaper: async (p: Paper) => {
      const { data: link, error } = await data.paperUrl(db, p.storage_path)
      if (error) return flash(errMsg(error), false)
      window.open(link.signedUrl, '_blank', 'noopener')
    },
    setNoticeDays: (days: number[]) => change(() => data.saveNoticeDays(db, days)),
    setTwoPeople: (on: boolean) => change(() => data.saveTwoPeople(db, on)),
  }
}
export type Claims = ReturnType<typeof useClaims>
