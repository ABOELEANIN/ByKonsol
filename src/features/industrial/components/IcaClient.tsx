'use client'
import { C, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useIca, type Home, type Ica, type Tab } from '../hooks/useIca'
import { Balance } from './Balance'
import { Compare } from './Compare'
import { Disputes, DisputeWindow } from './Disputes'
import { FiguresList } from './Figures'
import { FiguresForm } from './FiguresForm'
import { FiguresWindow } from './FiguresWindow'
import { Kinds, TreatmentWindow } from './Kinds'
import { Making, OrderFormWindow, ScrapWindow } from './Making'
import { OrderWindow } from './OrderWindow'
import { Uses, UseWindow } from './Uses'

const TABS: [Tab, string][] = [
  ['FIGURES', 'CONSUMPTION FIGURES'],
  ['MAKING', 'PRODUCTION'],
  ['COMPARE', 'COMPARISON'],
  ['MASS', 'MASS BALANCE'],
  ['DISPUTES', 'DISAGREEMENTS'],
  ['KINDS', 'KINDS OF LOSS'],
  ['USES', 'BILLS OF MATERIAL'],
]

function Windows({ m, home }: { m: Ica; home: Home }) {
  return (
    <>
      <FiguresForm m={m} home={home} />
      {m.figures && <FiguresWindow m={m} f={m.figures} />}
      <OrderFormWindow m={m} home={home} />
      {m.order && <OrderWindow key={m.order.id} m={m} home={home} o={m.order} />}
      <ScrapWindow m={m} />
      <DisputeWindow m={m} home={home} />
      <TreatmentWindow m={m} home={home} />
      <UseWindow m={m} />
    </>
  )
}

/** INDUSTRIAL CONTROL AUTHORITY: how much material a product may use, in four layers that never overwrite each other */
export function IcaClient() {
  const { flash, node } = useToast()
  const m = useIca(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="INDUSTRIAL COMPLIANCE"
        title="INDUSTRIAL CONTROL AUTHORITY (ICA)"
        sub="How much material a product uses: your own standard, what was submitted, what the authority accepted, and what the factory really used."
      />
      {!m.home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          {!m.home.on && (
            <p role="status" style={{ color: C.orange, fontSize: 13 }}>
              The module ICA is switched off for this organization. The Logistics Manager can switch it on in Settings.
            </p>
          )}
          <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
          {m.tab === 'FIGURES' && <FiguresList m={m} home={m.home} />}
          {m.tab === 'MAKING' && <Making m={m} home={m.home} />}
          {m.tab === 'COMPARE' && <Compare m={m} home={m.home} flash={flash} />}
          {m.tab === 'MASS' && <Balance m={m} flash={flash} />}
          {m.tab === 'DISPUTES' && <Disputes m={m} home={m.home} />}
          {m.tab === 'KINDS' && <Kinds m={m} home={m.home} />}
          {m.tab === 'USES' && <Uses m={m} home={m.home} />}
          <Windows m={m} home={m.home} />
        </>
      )}
      {node}
    </div>
  )
}
