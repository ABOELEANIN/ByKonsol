'use client'

import { useEffect, useRef, useState } from 'react'
import { useToast, Panel, C, mono, PageHeader, Btn } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { useCustoms, type Customs } from '../hooks/useCustoms'
import { DeclarationList, InvoiceList } from './CustomsLists'
import { filtered, NO_FILTER } from '../lib/clearance'
import { DeclarationFilter } from './DeclarationFilter'
import { DeclarationDrawer } from './declaration/DeclarationDrawer'
import { DifferencesTab } from './DifferencesTab'
import InvoiceDrawer from './InvoiceDrawer'
import { ByPlace } from './places/ByPlace'
import { ToDeclareTab } from './ToDeclareTab'
import { PlacesTab } from './places/PlacesTab'

function TabButton({ on, label, n, onClick }: { on: boolean; label: string; n?: number; onClick: () => void }) {
  return (
    <button
      onClick={() => onClick()}
      style={{
        background: 'none',
        border: 'none',
        borderBottom: `2px solid ${on ? C.orange : 'transparent'}`,
        padding: '6px 10px',
        color: on ? C.text : C.muted,
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      {label} {n === undefined ? '' : `(${n})`}
    </button>
  )
}

type Tab = 'DEC' | 'NEXT' | 'INV' | 'DIFFERENCES' | 'PLACES' | 'BY'

/** What can be started on this tab */
function Start({ tab, m }: { tab: Tab; m: Customs }) {
  if (tab === 'INV') return <Btn onClick={() => m.startInvoice()}>+ NEW INVOICE</Btn>
  if (tab !== 'DEC') return null
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <Btn onClick={() => m.startDeclaration('ICD')}>+ NEW ICD</Btn>
      <Btn onClick={() => m.startDeclaration('ECD')}>+ NEW ECD</Btn>
    </div>
  )
}

/** What the page was opened for, from the page of a shipment: its declaration, or a new one */
type OpenedFor = { shipment?: string; declaration?: string; regime?: string }
function useOpened(m: Customs, opened: OpenedFor = {}) {
  const { shipment, declaration, regime } = opened
  const done = useRef(false)
  const on = !!m.home?.on
  useEffect(() => {
    if (!on || done.current) return
    done.current = true
    if (declaration) m.openDeclaration(declaration)
    else if (shipment) m.startFor(shipment, regime)
  }, [on, m, shipment, declaration, regime])
}

type Props = { companyName: string; opened?: OpenedFor; way?: string }
export default function CustomsClient({ companyName, opened, way = '' }: Props) {
  const { flash, node } = useToast()
  const m = useCustoms(flash)
  const [tab, setTab] = useState<Tab>('DEC')
  const [only, setOnly] = useState({ ...NO_FILTER, way })
  const { home } = m
  useOpened(m, opened)

  if (!home)
    return (
      <div style={{ padding: '24px 32px' }}>
        <Panel>
          <Waiting why={m.why} again={m.load} />
        </Panel>
        {node}
      </div>
    )
  if (!home.on)
    return (
      <div
        style={{
          padding: '48px 32px',
          fontFamily: "'Poppins',sans-serif",
          color: 'var(--byk-sub)',
          fontSize: 15,
          maxWidth: 560,
          lineHeight: 1.6,
        }}
      >
        Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.
      </div>
    )

  const invoices = home.invoices || []
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={companyName.toUpperCase()}
        title="CUSTOMS"
        sub="IMPORT AND EXPORT CUSTOMS DECLARATIONS"
        right={<Start tab={tab} m={m} />}
      />
      <NoAnswer why={m.why} again={m.load} />
      <Panel>
        <div style={{ padding: 12, borderBottom: `1px solid ${C.border}`, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          <TabButton
            on={tab === 'DEC'}
            label="DECLARATIONS"
            n={home.declarations.length}
            onClick={() => setTab('DEC')}
          />
          <TabButton on={tab === 'NEXT'} label="TO DECLARE" onClick={() => setTab('NEXT')} />
          <TabButton on={tab === 'INV'} label="COMMERCIAL INVOICES" n={invoices.length} onClick={() => setTab('INV')} />
          <TabButton on={tab === 'DIFFERENCES'} label="DIFFERENCES" onClick={() => setTab('DIFFERENCES')} />
          <TabButton on={tab === 'PLACES'} label="PLACES" onClick={() => setTab('PLACES')} />
          <TabButton on={tab === 'BY'} label="NUMBERS BY PLACE" onClick={() => setTab('BY')} />
        </div>
        {tab === 'DEC' && (
          <>
            <DeclarationFilter of={only} set={setOnly} />
            <DeclarationList rows={filtered(home.declarations, only)} onOpen={m.openDeclaration} />
          </>
        )}
        {tab === 'NEXT' && <ToDeclareTab key={m.saves} m={m} />}
        {tab === 'INV' && <InvoiceList rows={invoices} shipOpts={m.shipOpts} onOpen={m.openInvoice} />}
        {tab === 'DIFFERENCES' && <DifferencesTab key={m.saves} m={m} />}
        {tab === 'PLACES' && <PlacesTab key={m.saves} m={m} />}
        {tab === 'BY' && <ByPlace m={m} />}
      </Panel>
      <datalist id="byk-cst-hs">
        {m.hs.options.map(h => (
          <option key={h.value} value={h.value}>
            {h.label}
          </option>
        ))}
      </datalist>
      <DeclarationDrawer m={m} />
      <InvoiceDrawer m={m} />
      {node}
    </div>
  )
}
