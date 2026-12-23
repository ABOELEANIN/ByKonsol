'use client'
// A report table with its CSV file.
import { Btn, Empty, Panel } from '@/shared/ui/kit'

export default function TableCard({
  id,
  title,
  rows,
  onDownload,
  busy,
  children,
  empty,
}: {
  /** Remembers whether the table is open; the title changes with the number of rows */
  id: string
  title: string
  rows: Record<string, unknown>[]
  onDownload: () => void
  busy?: boolean
  children: React.ReactNode
  empty: string
}) {
  return (
    <Panel
      id={id}
      title={title}
      right={
        rows.length ? (
          <Btn small variant="ghost" disabled={busy} onClick={onDownload}>
            DOWNLOAD CSV
          </Btn>
        ) : undefined
      }
    >
      {rows.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>{children}</table>
        </div>
      ) : (
        <Empty>{empty}</Empty>
      )}
    </Panel>
  )
}
