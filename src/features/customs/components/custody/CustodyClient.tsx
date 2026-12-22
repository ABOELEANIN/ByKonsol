'use client'
import { Empty, Panel } from '@/shared/ui/kit'
import { useCustody } from './useCustody'
import CustodyTop from './CustodyTop'
import CustodyTabs from './CustodyTabs'
import CustodyDrawers from './CustodyDrawers'

export default function CustodyClient({ companyName }: { companyName: string }) {
  const m = useCustody({ companyName })
  const { node } = m
  if (m.err)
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
        {m.err}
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
      <CustodyTabs m={m} />
      <CustodyDrawers m={m} />
      {node}
    </div>
  )
}
