'use client'
import { Fields } from '@/features/customs/fields'
import { Empty, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Hint, RecordWindow } from '@/shared/ui/register'
import { type Loaded, useReconciliation } from '../hooks/useReconciliation'
import { STATEMENT_FIELDS } from '../lib/reconciliation'
import { Lines } from './Lines'
import { Overview } from './Overview'
import { Statements } from './Statements'

function StatementWindow({ m }: { m: Loaded }) {
  const v = m.statement.row
  if (!v) return null
  return (
    <RecordWindow
      kicker="CUSTOMS RECONCILIATION"
      title="STATEMENT OF THE BANK"
      busy={m.busy}
      close={m.statement.close}
      save={() => void m.save(v)}
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <Hint>Enter what the bank or the insurer says is used on this day. The app puts its own figure beside it.</Hint>
        <Fields specs={STATEMENT_FIELDS} values={v} set={part => m.statement.change(x => ({ ...x, ...part }))} />
      </div>
    </RecordWindow>
  )
}

/** CUSTOMS RECONCILIATION: what is open in eleven places, and the page that does the work */
export function Reconciliation() {
  const { flash, node } = useToast()
  const m = useReconciliation(flash)
  const { home } = m
  const loaded = home?.rows && { ...m, home }
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCOMPLIANCE"
        title="CUSTOMS RECONCILIATION"
        sub="What is still open in each reconciliation. The work is done on the page of each one, and nothing is counted twice."
      />
      {!home ? (
        <Waiting why={m.why} again={m.load} />
      ) : !loaded ? (
        <Empty>Customs is switched off for this organization.</Empty>
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Overview m={loaded} />
          {m.code && <Lines m={loaded} />}
          {m.code === 'GUA' && <Statements m={loaded} />}
          <StatementWindow m={loaded} />
        </>
      )}
      {node}
    </div>
  )
}
