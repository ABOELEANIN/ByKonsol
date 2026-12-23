'use client'
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Empty, PageHeader, Panel, errMsg, exo, useToast } from '@/shared/ui/kit'
import { learnDashboard, learnSetPersonal } from '../../data/platform'
import type { Dash, LegalUpdate } from '../../lib/aiManager'
import { AiKeyPanel } from './AiKeyPanel'
import { AiManagerTabs } from './AiManagerTabs'
import { FlagsDrawer } from './overview/FlagsDrawer'
import { HealthPanel } from './overview/HealthPanel'
import { BrainsPanel, QualityPanel } from './overview/LearnedTables'
import { LegalDrawer } from './overview/LegalDrawer'
import { LegalPanel } from './overview/LegalPanel'
import { WIDE } from './overview/parts'
import { SilentPlan } from './overview/SilentPlan'

// Page fills the window; cards flow into as many columns as fit (one on phones, two or more on wide screens).
const PAGE: CSSProperties = { padding: 'clamp(14px, 2.2vw, 32px)', width: '100%', boxSizing: 'border-box' }
const GRID: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 20 }
const GRID_CSS = '.ai-grid > * { min-width: 0 }'

export default function LearningClient() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const [d, setD] = useState<Dash | null>(null)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(false)
  const [flagsFor, setFlagsFor] = useState<LegalUpdate | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await learnDashboard(supabase)
    if (error) setErr(errMsg(error))
    else {
      setD(data as Dash)
      setErr('')
    }
  }, [supabase])
  useEffect(() => {
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [load])

  const setPersonal = async (on: boolean) => {
    const { error } = await learnSetPersonal(supabase, { p_on: on })
    if (error) flash(errMsg(error), false)
    else load()
  }

  // a refresh that fails leaves the page, and a window that is being filled in, as they are
  if (!d)
    return (
      <div style={{ padding: 32 }}>
        <Empty>{err || 'LOADING…'}</Empty>
      </div>
    )

  return (
    <div style={PAGE}>
      <style dangerouslySetInnerHTML={{ __html: GRID_CSS }} />
      <PageHeader
        kicker="PLATFORM OWNER ONLY"
        title="AI LOGISTICS MANAGER"
        sub="SILENT FOR 2 YEARS · LEARNING ONLY · NOTHING ON THIS PAGE IS SHOWN TO ANY CUSTOMER"
        right={
          <Btn variant="ghost" onClick={load}>
            REFRESH
          </Btn>
        }
      />
      <AiManagerTabs active="learning" />
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red, marginBottom: 12 }}>{err}</div>}

      <div className="ai-grid" style={GRID}>
        <div style={WIDE}>
          <SilentPlan supabase={supabase} flash={flash} />
        </div>

        <AiKeyPanel supabase={supabase} flash={flash} />

        <HealthPanel h={d.health} onPersonal={setPersonal} />
        <BrainsPanel companies={d.companies} />
        <QualityPanel quality={d.quality} />
        <Panel title="PLATFORM INTELLIGENCE · CROSS-ORGANIZATION">
          <div style={{ padding: '14px 16px', fontFamily: exo, fontSize: 14, color: C.sec }}>
            {d.platform.phase}. When switched on, a lane or HS pattern appears only after {d.platform.min_sample}{' '}
            anonymised shipments from different organizations.
          </div>
        </Panel>

        <LegalPanel legal={d.legal} onAdd={() => setAdding(true)} onShipments={setFlagsFor} />
      </div>

      {adding && (
        <LegalDrawer
          d={d}
          onClose={() => setAdding(false)}
          onSaved={n => {
            setAdding(false)
            flash(`Logged · ${n} open shipment(s) flagged for review`)
            load()
          }}
        />
      )}
      {flagsFor && (
        <FlagsDrawer
          u={flagsFor}
          onClose={() => {
            setFlagsFor(null)
            load()
          }}
        />
      )}
      {toast}
    </div>
  )
}
