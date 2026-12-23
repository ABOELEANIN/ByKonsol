'use client'
import { Empty, Panel } from '@/shared/ui/kit'
import { useCustody } from '../../hooks/useCustody'
import CustodyTop from './CustodyTop'
import CustodyTabs from './CustodyTabs'
import { NoAnswer } from './custody-tables'
import { ExportWindow } from './windows/ExportWindow'
import { LotWindow } from './windows/LotWindow'
import { ReceiveWindow } from './windows/ReceiveWindow'
import { ReleaseWindow } from './windows/ReleaseWindow'
import { SiteWindow } from './windows/SiteWindow'

export default function CustodyClient({ companyName }: { companyName: string }) {
  const m = useCustody({ companyName })
  const { node } = m
  if (m.failed && !m.home)
    return (
      <div
        style={{
          padding: '48px 32px',
          fontFamily: "'Poppins',sans-serif",
          color: 'var(--byk-sub)',
          fontSize: 15,
          maxWidth: 620,
          lineHeight: 1.6,
        }}
      >
        <NoAnswer why={m.failed} again={m.load} />
        {m.node}
      </div>
    )
  if (!m.home)
    return (
      <div style={{ padding: '24px 32px' }}>
        <Panel>
          <Empty>LOADING…</Empty>
        </Panel>
        {m.node}
      </div>
    )
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <CustodyTop m={m} />
      <NoAnswer why={m.failed} again={m.load} />
      <CustodyTabs m={m} />
      <SiteWindow m={m} />
      <LotWindow m={m} />
      <ReceiveWindow m={m} />
      <ReleaseWindow m={m} />
      <ExportWindow m={m} />
      {node}
    </div>
  )
}
