'use client'
import { useState } from 'react'
import { Btn, Empty, PageHeader, Panel, useToast } from '@/shared/ui/kit'
import { useLegal } from '../../hooks/useLegal'
import { AiManagerTabs } from '../learning/AiManagerTabs'
import { GRID, GRID_CSS, Growth, Heatmap, PAGE, WIDE } from './legal-shared'
import { Domains, Phases } from './LegalCoverage'
import { EngineCard } from './LegalEngine'
import { GiveLinks } from './LegalInbox'
import { Changes, Gaps, Glossary, InboxPanel, Questions, Runs, Signals } from './LegalLists'
import { Deadlines, Since, Totals } from './LegalOverview'
import { Instrument, Registry } from './LegalRegistry'
import { QueriesEditor, SourcesEditor } from './LegalSources'

export default function LegalClient() {
  const { flash, node: toast } = useToast()
  const m = useLegal(flash)
  const { supabase, d, load } = m
  const [openId, setOpenId] = useState<string | null>(null)

  if (!d)
    return (
      <div style={{ padding: 32 }}>
        {toast}
        {m.failed ? (
          <Empty>
            <span role="alert">{m.failed}</span>{' '}
            <Btn small variant="ghost" onClick={load}>
              TRY AGAIN
            </Btn>
          </Empty>
        ) : (
          <Empty>LOADING…</Empty>
        )}
      </div>
    )

  return (
    <div style={PAGE}>
      <style dangerouslySetInnerHTML={{ __html: GRID_CSS }} />
      {toast}
      <PageHeader
        kicker="PLATFORM OWNER ONLY"
        title="AI LOGISTICS MANAGER"
        sub="LEGAL & REGULATORY INTELLIGENCE · EGYPT 1952 → TODAY · ARABIC · ENGLISH · FRENCH · SILENT"
        right={
          <Btn variant="ghost" onClick={load}>
            REFRESH
          </Btn>
        }
      />
      <AiManagerTabs active="legal" />

      <div className="ai-grid" style={GRID}>
        <div style={WIDE}>
          <EngineCard supabase={supabase} flash={flash} onRunEnded={load} />
        </div>
        <GiveLinks supabase={supabase} flash={flash} items={d.inbox} onDone={load} />
        <Deadlines rows={d.deadlines} open={setOpenId} />

        <Since m={m} d={d} open={setOpenId} />

        <Totals d={d} />

        <Phases d={d} />

        <Domains d={d} />

        <Panel id="lex-growth" title="GROWTH">
          <Growth points={d.growth} />
        </Panel>
        <Panel id="lex-heat" style={WIDE} title="INSTRUMENTS BY YEAR AND TYPE · 1952 → TODAY">
          <Heatmap cells={d.heatmap} />
        </Panel>

        <Panel id="lex-registry" style={WIDE} title="REGISTRY">
          <Registry supabase={supabase} flash={flash} open={setOpenId} />
        </Panel>

        <Changes d={d} />

        <Signals d={d} />

        <Questions m={m} d={d} />

        <Gaps d={d} />

        <InboxPanel m={m} d={d} flash={flash} />

        <Glossary m={m} count={d.glossary_count} />

        <Panel id="lex-sources" style={WIDE} title={`WATCHED SOURCES · ${d.sources.filter(x => x.active).length} ON`}>
          <SourcesEditor supabase={supabase} flash={flash} sources={d.sources} onChanged={load} />
        </Panel>

        <Panel
          id="lex-queries"
          style={WIDE}
          title={`SEARCH QUERIES · ${d.queries.filter(q => !q.retired).length} ACTIVE`}
        >
          <QueriesEditor supabase={supabase} flash={flash} queries={d.queries} onChanged={load} />
        </Panel>

        <Runs d={d} />
      </div>
      {openId && <Instrument supabase={supabase} id={openId} onClose={() => setOpenId(null)} />}
    </div>
  )
}
