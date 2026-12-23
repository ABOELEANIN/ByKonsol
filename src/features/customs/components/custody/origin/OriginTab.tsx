'use client'
import { useState } from 'react'
import { useOrigin } from '../../../hooks/useOrigin'
import type { CustodyM } from '../../../hooks/useCustody'
import { Btn } from '@/shared/ui/kit'
import { NoAnswer } from '../custody-tables'
import { ExportCheck } from './ExportCheck'
import { ItemCheck } from './ItemCheck'
import { Agreements, SavedResults } from './OriginLists'

/** ORIGIN: do goods, or a saved export, qualify for a preferential agreement? */
export function OriginTab({ m }: { m: CustodyM }) {
  const o = useOrigin(m.supabase, m.flash)
  const [mode, setMode] = useState<'ITEM' | 'EXP'>('ITEM')
  return (
    <div style={{ padding: 12 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <Btn variant={mode === 'ITEM' ? undefined : 'ghost'} onClick={() => setMode('ITEM')}>
          PER GOODS/SERVICE
        </Btn>
        <Btn variant={mode === 'EXP' ? undefined : 'ghost'} onClick={() => setMode('EXP')}>
          PER SAVED EXPORT
        </Btn>
      </div>
      <NoAnswer why={o.failed} again={o.load} />
      {mode === 'ITEM' && <ItemCheck m={m} o={o} />}
      {mode === 'EXP' && <ExportCheck m={m} o={o} />}
      {o.meta && (
        <>
          <SavedResults om={o.meta} />
          <Agreements om={o.meta} />
        </>
      )}
    </div>
  )
}
