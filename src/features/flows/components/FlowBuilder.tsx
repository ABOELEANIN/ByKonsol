'use client'
import { useFlowBuilder } from './useFlowBuilder'
import FlowHeader from './FlowHeader'
import FlowCanvas from './FlowCanvas'
import FlowPanels from './FlowPanels'
import FlowEmpty from './FlowEmpty'
import { NoAnswer } from '@/shared/ui/NoAnswer'

export default function FlowBuilder({
  templateId,
  accent,
  onChanged,
}: {
  templateId: string
  accent: string
  onChanged?: () => void
}) {
  const m = useFlowBuilder({ templateId, accent, onChanged })
  const { rootRef, fsPage, fs } = m
  if (m.loading || !m.start) return <FlowEmpty m={m} />
  return (
    <div
      ref={rootRef}
      style={
        fs
          ? {
              background: 'var(--byk-bg)',
              padding: 14,
              height: '100vh',
              overflow: 'auto',
              ...(fsPage ? { position: 'fixed' as const, inset: 0, zIndex: 2000 } : {}),
            }
          : undefined
      }
    >
      <NoAnswer why={m.why} again={m.load} />
      <FlowHeader m={m} />
      <FlowCanvas m={m} />
      <FlowPanels m={m} />
    </div>
  )
}
