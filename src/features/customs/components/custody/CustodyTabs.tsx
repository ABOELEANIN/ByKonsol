'use client'
import { useEffect, useState } from 'react'
import type { CustodyM } from '../../hooks/useCustody'
import { C, Panel, mono } from '@/shared/ui/kit'
import type { Tab } from '../../lib/custody'
import { OriginTab } from './origin/OriginTab'
import { DeclarationsTab } from './tabs/DeclarationsTab'
import { ExportTab } from './tabs/ExportTab'
import { LossRulesTab } from './tabs/LossRulesTab'
import { LotsTab } from './tabs/LotsTab'

export default function CustodyTabs({ m }: { m: CustodyM }) {
  const { homeV, tab, setTab } = m
  const [orgSeen, setOrgSeen] = useState(false) // what was typed on ORIGIN stays when another tab is opened
  useEffect(() => {
    if (tab === 'ORG') setOrgSeen(true)
  }, [tab])
  const tabBtn = (k: Tab, label: string, n?: number) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        background: 'none',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? C.orange : 'transparent'}`,
        padding: '6px 10px',
        color: tab === k ? C.text : C.muted,
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      {label}
      {n !== undefined ? ` (${n})` : ''}
    </button>
  )
  return (
    <Panel>
      <div
        className="byk-tabs"
        style={{ padding: 12, borderBottom: `1px solid ${C.border}`, display: 'flex', gap: 4, flexWrap: 'wrap' }}
      >
        {m.customs && (
          <>
            {tabBtn('CUS', 'CUSTODY', (homeV.custody || []).length)}
            {tabBtn('ICD', 'IMPORT DECLARATIONS (ICD)')}
            {tabBtn('LOSS', 'LOSS RULES')}
          </>
        )}
        {tabBtn('EXP', 'EXPORT CONSUMPTION', (homeV.consumptions || []).length)}
        {tabBtn('ORG', 'ORIGIN')}
      </div>
      {tab === 'CUS' && <LotsTab m={m} />}
      {tab === 'ICD' && <DeclarationsTab m={m} />}
      {tab === 'LOSS' && <LossRulesTab m={m} />}
      {tab === 'EXP' && <ExportTab m={m} />}
      {orgSeen && (
        <div style={{ display: tab === 'ORG' ? undefined : 'none' }}>
          <OriginTab m={m} />
        </div>
      )}
    </Panel>
  )
}
