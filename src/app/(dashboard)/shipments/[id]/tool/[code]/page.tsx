import type { ComponentProps } from 'react'
import { createClient } from '@/infra/supabase/server'
import { notFound } from 'next/navigation'
import { redirect } from '@/infra/http/open'
import Link from '@/shared/lib/nav'
import { ToolRunForm } from '@/features/shipments/tool'
import { toolHref, type SystemTool } from '@/lib/tools'
import { shipmentView, systemTool, toolRun } from '@/features/shipments/pages'
import { found, needed, recordOf } from '@/shared/lib/answers'

export default async function ToolRunPage(props: { params: Promise<{ id: string; code: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const [view, tool] = await Promise.all([
    shipmentView(supabase, params.id).maybeSingle(),
    systemTool(supabase, decodeURIComponent(params.code).toUpperCase()),
  ])
  const shipment = found(view)
  const t = recordOf<SystemTool>(found(tool))
  if (!shipment || !t) notFound()
  if (t.kind === 'BUILT_IN' || t.kind === 'LINK') redirect(toolHref(t, params.id, shipment.reference))
  const run = needed(await toolRun(supabase, t.id, params.id))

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
        <ToolRunForm
          tool={t}
          shipmentId={params.id}
          existing={recordOf<NonNullable<ComponentProps<typeof ToolRunForm>['existing']>>(run)}
        />
      )}
    </div>
  )
}
