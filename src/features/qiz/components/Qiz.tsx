'use client'
import { C, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { useQiz } from '../hooks/useQiz'
import { EntryWindow } from './EntryWindow'
import { Facilities, FacilityWindow } from './Facilities'
import { PeriodSheet } from './PeriodSheet'
import { Periods, PeriodWindow } from './Periods'
import { Rules, RuleWindow } from './Rules'

/** Qualified zones: factories, their periods, and what each rule gives */
export function Qiz() {
  const { flash, node } = useToast()
  const m = useQiz(flash)
  if (!m.home) return <Waiting why={m.why} again={m.load} />
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      {!m.home.on && (
        <div style={{ color: C.amber, fontSize: 13, marginBottom: 12 }}>
          This module is switched off for this organization. The Logistics Manager can switch it on in Settings.
        </div>
      )}
      {m.at ? (
        <PeriodSheet key={m.at.id} m={m} p={m.at} />
      ) : (
        <>
          <Periods m={m} home={m.home} />
          <Facilities m={m} home={m.home} />
          <Rules m={m} home={m.home} />
        </>
      )}
      <PeriodWindow m={m} home={m.home} />
      <FacilityWindow m={m} />
      <RuleWindow m={m} home={m.home} />
      <EntryWindow m={m} home={m.home} />
      {node}
    </>
  )
}
