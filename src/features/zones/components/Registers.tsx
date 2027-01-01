import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { useRegister } from '../hooks/useRegister'
import type { Zones } from '../hooks/useZones'
import type { Home } from '../lib/zones'
import { Approvals, ApprovalWindow } from './Approvals'
import { Entries, EntryWindow } from './Entries'
import { Fees, FeeWindow } from './Fees'
import { OutsideGoods, OutWindow } from './Outside'

/** The tabs of the papers of the authority: entry permits, goods outside for a time, approvals and fees */
export function Registers({ m, home }: { m: Zones; home: Home }) {
  const t = useRegister(m)
  const { register: r } = t
  const { busy } = m
  if (!r) return <Waiting why={t.why} again={t.load} />
  return (
    <>
      <NoAnswer why={t.why} again={t.load} />
      {m.tab === 'ENTRIES' && <Entries t={t} r={r} busy={busy} />}
      {m.tab === 'OUTSIDE' && <OutsideGoods t={t} r={r} busy={busy} />}
      {m.tab === 'APPROVALS' && <Approvals t={t} r={r} busy={busy} />}
      {m.tab === 'FEES' && <Fees t={t} r={r} />}
      <EntryWindow t={t} busy={busy} />
      <ApprovalWindow t={t} busy={busy} />
      <OutWindow t={t} busy={busy} lots={home.lots} />
      <FeeWindow t={t} busy={busy} sources={home.sources} />
    </>
  )
}
