import { createClient } from '@/infra/supabase/server'
import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { ToolRunForm } from '@/features/shipments/tool'
import { toolHref, type SystemTool } from '@/lib/tools'

export default async function ToolRunPage(props: { params: Promise<{ id: string; code: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const [{ data: shipment }, { data: tool }] = await Promise.all([
    supabase.from('v_shipments').select('id, reference').eq('id', params.id).maybeSingle(),
    supabase.from('system_tools').select('*').eq('code', decodeURIComponent(params.code).toUpperCase()).maybeSingle(),
  ])
  if (!shipment || !tool) notFound()
  const t = tool as unknown as SystemTool
  if (t.kind === 'BUILT_IN' || t.kind === 'LINK') redirect(toolHref(t, params.id, shipment.reference))
  const { data: run } = await supabase
    .from('tool_runs')
    .select('*')
    .eq('tool_id', t.id)
    .eq('shipment_id', params.id)
    .maybeSingle()

  return (
    <div style={{ padding: '28px 32px', maxWidth: 860 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <Link
          href={`/shipments/${params.id}`}
          style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', textDecoration: 'none' }}
        >
          ← SHIPMENT
        </Link>
        <span style={{ color: 'var(--byk-border)' }}>/</span>
        <div style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 900, fontSize: 18, color: t.color }}>
          {t.icon} {t.name.toUpperCase()}
        </div>
        {shipment.reference && (
          <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-dim)' }}>
            {shipment.reference}
          </span>
        )}
      </div>
      {t.status !== 'ACTIVE' ? (
        <div style={{ fontSize: 14, color: 'var(--byk-sub)' }}>
          This tool is {t.status === 'OFF' ? 'switched off' : 'not available yet'}.
        </div>
      ) : (
        <ToolRunForm tool={t} shipmentId={params.id} existing={run} />
      )}
    </div>
  )
}
