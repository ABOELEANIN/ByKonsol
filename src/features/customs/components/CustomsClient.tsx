'use client'

import { useState } from 'react'
import { useToast, Panel, C, mono, PageHeader, Btn } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { useCustoms } from '../hooks/useCustoms'
import { DeclarationList, InvoiceList } from './CustomsLists'
import { DeclarationDrawer } from './declaration/DeclarationDrawer'
import InvoiceDrawer from './InvoiceDrawer'

function TabButton({ on, label, n, onClick }: { on: boolean; label: string; n: number; onClick: () => void }) {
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
      {label} ({n})
    </button>
  )
}

export default function CustomsClient({ companyName }: { companyName: string }) {
  const { flash, node } = useToast()
  const m = useCustoms(flash)
  const [tab, setTab] = useState<'DEC' | 'INV'>('DEC')
  const { home } = m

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
        right={
          tab === 'DEC' ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn onClick={() => m.startDeclaration('ICD')}>+ NEW ICD</Btn>
              <Btn onClick={() => m.startDeclaration('ECD')}>+ NEW ECD</Btn>
            </div>
          ) : (
            <Btn onClick={() => m.startInvoice()}>+ NEW INVOICE</Btn>
          )
        }
      />
      <NoAnswer why={m.why} again={m.load} />
      <Panel>
        <div style={{ padding: 12, borderBottom: `1px solid ${C.border}`, display: 'flex', gap: 4 }}>
          <TabButton
            on={tab === 'DEC'}
            label="DECLARATIONS"
            n={home.declarations.length}
            onClick={() => setTab('DEC')}
          />
          <TabButton on={tab === 'INV'} label="COMMERCIAL INVOICES" n={invoices.length} onClick={() => setTab('INV')} />
        </div>
        {tab === 'DEC' ? (
          <DeclarationList rows={home.declarations} onOpen={m.openDeclaration} />
        ) : (
          <InvoiceList rows={invoices} shipOpts={m.shipOpts} onOpen={m.openInvoice} />
        )}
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
