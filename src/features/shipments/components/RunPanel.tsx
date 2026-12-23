'use client'
import { Btn, C, Empty, Panel, exo, useToast } from '@/shared/ui/kit'
import { useRun } from '../hooks/useRun'
import { aiAsks } from '../lib/run'
import { AiAsk } from './run/AiAsk'
import { BoxTable } from './run/BoxTable'
import { HistoryLog } from './run/HistoryLog'
import { RunButtons, RunFacts } from './run/RunHeader'

/** The workflow run of a shipment: what has run, what waits, and what a person can do about it. */
export default function RunPanel({ shipmentId }: { shipmentId: string }) {
  const { flash, node: toast } = useToast()
  const { view, failed, busy, load, act } = useRun(shipmentId, flash)
  const noAnswer = failed && (
    <div role="alert" style={{ padding: '10px 16px', fontFamily: exo, fontSize: 13, color: C.sec }}>
      {failed}{' '}
      <Btn small variant="ghost" onClick={load}>
        TRY AGAIN
      </Btn>
    </div>
  )
  if (!view)
    return noAnswer ? (
      <Panel title="WORKFLOW RUN" style={{ marginBottom: 20 }}>
        {noAnswer}
      </Panel>
    ) : null

  return (
    <Panel
      title={`WORKFLOW RUN · v${view.run.flow_version}`}
      style={{ marginBottom: 20 }}
      right={<RunButtons st={view.run.flow_status || ''} busy={busy} act={act} />}
    >
      {toast}
      {noAnswer}
      <RunFacts run={view.run} />
      {view.flow.length === 0 ? (
        <Empty>NOTHING HAS RUN YET</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          {aiAsks(view.flow).map(f => (
            <AiAsk
              key={f.node_id}
              f={f}
              label={view.nodes.find(x => x.id === f.node_id)?.label}
              busy={busy}
              act={act}
            />
          ))}
          <BoxTable view={view} busy={busy} act={act} />
        </div>
      )}
      <HistoryLog view={view} />
    </Panel>
  )
}
