import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import ShipmentActions from './ShipmentActions'
import StepActions from './StepActions'
import Link from 'next/link'
import { CollapseCard } from '@/components/ui/Collapse'
import RunPanel from '@/components/portal/RunPanel'
import ShipmentEmails from '@/components/email/ShipmentEmails'
import SharedShipmentCard, { type Shared } from '@/components/portal/SharedShipmentCard'
import ShipmentWhatsApp from '@/components/portal/ShipmentWhatsApp'
import { getMe } from '@/lib/me'
import { toolHref, type SystemTool } from '@/lib/tools'

const moduleColor: Record<string, string> = {
  FOU: '#38BDF8',
  FIN: '#A855F7',
  LOU: '#22C55E',
  LIN: '#F97316',
}
const stepStatusColor: Record<string, string> = {
  PENDING: 'var(--byk-dim)',
  IN_PROGRESS: '#38BDF8',
  COMPLETED: '#22C55E',
  SKIPPED: 'var(--byk-sub)',
  BLOCKED: '#FB7185',
}

export default async function ShipmentDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()

  // Fetch shipment with module code
  const { data: shipment } = await supabase.from('v_shipments').select('*').eq('id', params.id).maybeSingle()

  // Shared shipment: the companies on it and the common milestones (no private steps or documents)
  const me = await getMe()
  const { data: sharedRaw } = await supabase.rpc('fn_shipment_shared', { p_shipment: params.id })
  const shared = (sharedRaw || null) as Shared | null
  const isLM = me?.portal_role === 'logistics_manager' || !!me?.isPlatformAdmin

  if (!shipment) {
    // Another company's shipment that my company is on: only the shared view
    if (!shared) notFound()
    return (
      <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
        <div
          style={{
            marginBottom: 6,
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-dim)',
            letterSpacing: '0.03em',
          }}
        >
          SHARED BY {shared.owner_name.toUpperCase()}
        </div>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 18,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
            marginBottom: 4,
          }}
        >
          {shared.reference || params.id.slice(0, 8).toUpperCase()}
        </div>
        <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-sub)', marginBottom: 18 }}>
          {[
            shared.port_of_loading && `From ${shared.port_of_loading}`,
            shared.port_of_discharge && `to ${shared.port_of_discharge}`,
            shared.incoterm,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
        <SharedShipmentCard shipmentId={params.id} initial={shared} isLogisticsManager={isLM} />
      </div>
    )
  }

  // Tools to offer on this shipment
  const { data: toolRows } = await supabase.from('system_tools').select('*').order('sort').order('name')
  const allTools = (toolRows || []) as unknown as SystemTool[]
  const modCode = (shipment as any).module_code as string | undefined
  const shipTools = allTools.filter(
    t =>
      t.status === 'ACTIVE' && t.show_on_shipment && (!t.modules?.length || (!!modCode && t.modules.includes(modCode))),
  )

  // Fetch extra detail fields from shipments table
  const { data: detail } = await supabase
    .from('shipments')
    .select('port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, description, tenant_id')
    .eq('id', params.id)
    .single()

  // Fetch steps grouped by phase
  const { data: stepsRaw } = await supabase
    .from('shipment_steps')
    .select(
      'id, status, notes, step_id, steps(id, name, position, is_external, sla_hours, tool_type, phase_id, phases(id, name, position))',
    )
    .eq('shipment_id', params.id)
    .order('step_id')

  // Group steps by phase
  const phaseMap = new Map<string, { phase: any; steps: any[] }>()
  for (const ss of stepsRaw ?? []) {
    const step = ss.steps as any
    if (!step) continue
    const phase = step.phases as any
    if (!phase) continue
    const key = phase.id
    if (!phaseMap.has(key)) phaseMap.set(key, { phase, steps: [] })
    phaseMap.get(key)!.steps.push({ ...ss, stepDef: step })
  }
  const phases = Array.from(phaseMap.values()).sort((a, b) => a.phase.position - b.phase.position)
  for (const ph of phases) ph.steps.sort((a: any, b: any) => a.stepDef.position - b.stepDef.position)

  const color = moduleColor[shipment.module_code ?? ''] ?? '#38BDF8'

  const metaRow = (label: string, value: string | null | undefined) =>
    value ? (
      <div
        key={label}
        style={{ display: 'flex', gap: 16, padding: '6px 0', borderBottom: '1px solid var(--byk-border)' }}
      >
        <span
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-dim)',
            letterSpacing: '0.03em',
            width: 140,
            flexShrink: 0,
          }}
        >
          {label}
        </span>
        <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 14, color: 'var(--byk-text)' }}>{value}</span>
      </div>
    ) : null

  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
            <span
              style={{
                fontFamily: "'Poppins',sans-serif",
                fontSize: 13,
                color,
                border: `1px solid ${color}44`,
                borderRadius: 4,
                padding: '3px 9px',
                background: `${color}12`,
              }}
            >
              {shipment.module_code}
            </span>
            <span
              style={{
                fontFamily: "'Poppins',sans-serif",
                fontWeight: 900,
                fontSize: 18,
                color: 'var(--byk-text)',
                letterSpacing: '0.03em',
              }}
            >
              {shipment.reference || params.id.slice(0, 8).toUpperCase()}
            </span>
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            {shipment.status}
          </div>
          {detail?.description && (
            <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-sub)', marginTop: 4 }}>
              {detail.description}
            </div>
          )}
        </div>
        <ShipmentActions shipmentId={params.id} currentStatus={shipment.status ?? ''} />
      </div>

      <div
        style={{
          height: 1,
          background: `linear-gradient(90deg,${color},#6366F1,#A855F7)`,
          marginBottom: 20,
          opacity: 0.4,
        }}
      />

      <RunPanel shipmentId={params.id} />

      <ShipmentWhatsApp shipmentId={params.id} />

      {shared && (shared.parties.length > 1 || (shared.owner_id === shared.my_company && isLM)) && (
        <SharedShipmentCard shipmentId={params.id} initial={shared} isLogisticsManager={isLM} />
      )}

      {/* Meta grid */}
      <CollapseCard
        id="shipment-details"
        style={{ borderLeft: `3px solid ${color}`, padding: '20px 24px', marginBottom: 20 }}
        headerStyle={{ marginBottom: 14 }}
        header={
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
            }}
          >
            SHIPMENT DETAILS
          </div>
        }
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 32px' }}>
          <div>
            {metaRow('PORT OF LOADING', detail?.port_of_loading)}
            {metaRow('PORT OF DISCHARGE', detail?.port_of_discharge)}
            {metaRow('INCOTERM', detail?.incoterm)}
            {metaRow('B/L TYPE', detail?.bl_type)}
            {metaRow('B/L ORIGINALS', detail?.bl_originals?.toString())}
          </div>
          <div>
            {metaRow('COUNTERPARTY', shipment.counterparty_name)}
            {metaRow('DUE DATE', shipment.due_at ? new Date(shipment.due_at).toLocaleDateString() : null)}
            {metaRow('CREATED', shipment.created_at ? new Date(shipment.created_at).toLocaleDateString() : null)}
          </div>
        </div>
      </CollapseCard>

      {detail?.tenant_id && <ShipmentEmails shipmentId={params.id} companyId={detail.tenant_id} />}

      {/* Phase accordion */}
      {phases.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
              marginBottom: 4,
            }}
          >
            WORKFLOW PHASES
          </div>
          {phases.map(({ phase, steps }) => {
            const done = steps.filter((s: any) => s.status === 'COMPLETED').length
            const total = steps.length
            return (
              <CollapseCard
                key={phase.id}
                id={'phase-' + phase.id}
                headerStyle={{
                  padding: '14px 20px',
                  borderBottom: steps.length ? '1px solid var(--byk-border)' : 'none',
                }}
                header={
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }}>
                        {String(phase.position).padStart(2, '0')}
                      </span>
                      <span
                        style={{
                          fontFamily: "'Poppins',sans-serif",
                          fontWeight: 700,
                          fontSize: 13,
                          color: 'var(--byk-text)',
                          letterSpacing: '0.03em',
                        }}
                      >
                        {phase.name}
                      </span>
                    </div>
                    {total > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div
                          style={{
                            width: 80,
                            height: 3,
                            background: 'var(--byk-bg)',
                            borderRadius: 2,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${(done / total) * 100}%`,
                              height: '100%',
                              background: color,
                              transition: 'width 0.3s',
                            }}
                          />
                        </div>
                        <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }}>
                          {done}/{total}
                        </span>
                      </div>
                    )}
                  </div>
                }
              >
                {steps.map((ss: any, i: number) => (
                  <div
                    key={ss.id}
                    style={{
                      padding: '10px 20px 10px 44px',
                      borderBottom: i < steps.length - 1 ? '1px solid var(--byk-bg)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          flexShrink: 0,
                          background: stepStatusColor[ss.status] ?? 'var(--byk-dim)',
                        }}
                      />
                      <span
                        style={{
                          fontFamily: "'Poppins',sans-serif",
                          fontWeight: 600,
                          fontSize: 13,
                          color: ss.status === 'COMPLETED' ? 'var(--byk-dim)' : 'var(--byk-text)',
                        }}
                      >
                        {ss.stepDef.name}
                      </span>
                      {(() => {
                        const tl = ss.stepDef.tool_type
                          ? allTools.find(x => x.code === ss.stepDef.tool_type && x.status === 'ACTIVE')
                          : null
                        if (!tl) return null
                        const ext = tl.kind === 'LINK'
                        return (
                          <Link
                            href={toolHref(tl, params.id, (shipment as any).reference)}
                            target={ext ? '_blank' : undefined}
                            rel={ext ? 'noreferrer' : undefined}
                            style={{
                              fontFamily: "'Poppins',sans-serif",
                              fontSize: 12,
                              color: tl.color,
                              border: `1px solid ${tl.color}44`,
                              borderRadius: 3,
                              padding: '1px 6px',
                              textDecoration: 'none',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {tl.icon} {tl.name}
                          </Link>
                        )
                      })()}
                      {ss.stepDef.is_external && (
                        <span
                          style={{
                            fontFamily: "'Poppins',sans-serif",
                            fontSize: 12,
                            color: '#6366F1',
                            border: '1px solid rgba(99,102,241,0.2)',
                            borderRadius: 3,
                            padding: '1px 5px',
                          }}
                        >
                          EXT
                        </span>
                      )}
                      {ss.stepDef.sla_hours && (
                        <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }}>
                          {ss.stepDef.sla_hours}h
                        </span>
                      )}
                    </div>
                    <StepActions
                      step={{ id: ss.id, status: ss.status, step_name: ss.stepDef.name }}
                      shipmentId={params.id}
                    />
                  </div>
                ))}
              </CollapseCard>
            )
          })}
        </div>
      )}

      {phases.length === 0 && (
        <div
          style={{
            background: 'var(--byk-surface)',
            border: '1px solid var(--byk-border)',
            borderRadius: 10,
            padding: '32px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-dim)' }}>
            NO WORKFLOW STEPS — TEMPLATE MAY NOT BE ASSIGNED
          </div>
        </div>
      )}

      {/* Tool links: from the System Tools catalogue (Settings › Tools) */}
      {shipTools.length > 0 && (
        <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
          {shipTools.map(t => {
            const href = toolHref(t, params.id, (shipment as any).reference)
            const ext = t.kind === 'LINK'
            return (
              <Link
                key={t.id}
                href={href}
                target={ext ? '_blank' : undefined}
                rel={ext ? 'noreferrer' : undefined}
                title={t.description || undefined}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  background: `${t.color}10`,
                  border: `1px solid ${t.color}33`,
                  borderRadius: 7,
                  padding: '9px 16px',
                  textDecoration: 'none',
                  fontFamily: "'Poppins',sans-serif",
                  fontWeight: 700,
                  fontSize: 12,
                  color: t.color,
                  letterSpacing: '0.03em',
                }}
              >
                {t.icon} {t.name.toUpperCase()}
                {ext ? ' ↗' : ''}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
