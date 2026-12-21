import { createClient } from '@/infra/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { QuotationForm } from '@/features/shipments/quotations'
import { MODULE_COLORS } from '@/shared/lib/modules'

export default async function QuotationsPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const { data: shipment } = await supabase
    .from('v_shipments')
    .select('id, reference, module_code, status, tenant_id')
    .eq('id', params.id)
    .single()
  if (!shipment) notFound()

  const { data: quotations } = await supabase
    .from('quotations')
    .select('*')
    .eq('shipment_id', params.id)
    .order('submitted_at', { ascending: false })

  const accent = MODULE_COLORS[shipment.module_code ?? ''] || '#38BDF8'

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 20,
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
        }}
      >
        <Link href="/shipments" style={{ color: 'var(--byk-dim)', textDecoration: 'none' }}>
          SHIPMENTS
        </Link>
        <span>/</span>
        <Link href={`/shipments/${params.id}`} style={{ color: 'var(--byk-sub)', textDecoration: 'none' }}>
          {shipment.reference || params.id.slice(0, 8).toUpperCase()}
        </Link>
        <span>/</span>
        <span style={{ color: accent }}>QUOTATIONS</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <span
          style={{
            background: accent,
            color: 'var(--byk-bg)',
            borderRadius: 4,
            padding: '2px 8px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 12,
            letterSpacing: '0.03em',
          }}
        >
          {shipment.module_code}
        </span>
        <h1
          style={{
            margin: 0,
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 18,
            color: 'var(--byk-text)',
            letterSpacing: '0.01em',
          }}
        >
          RATE QUOTATIONS
        </h1>
      </div>

      <div style={{ marginBottom: 28 }}>
        <QuotationForm shipmentId={params.id} tenantId={shipment.tenant_id ?? ''} />
      </div>

      {quotations && quotations.length > 0 && (
        <div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
              marginBottom: 12,
            }}
          >
            {quotations.length} QUOTATION{quotations.length !== 1 ? 'S' : ''} RECEIVED
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {quotations.map((q: any) => {
              const lines: any[] = Array.isArray(q.rate_lines) ? q.rate_lines : []
              return (
                <div
                  key={q.id}
                  style={{
                    background: 'var(--byk-surface)',
                    border: '1px solid var(--byk-border)',
                    borderRadius: 10,
                    padding: '16px 20px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      marginBottom: 12,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontFamily: "'Poppins',sans-serif",
                          fontWeight: 700,
                          fontSize: 14,
                          color: 'var(--byk-text)',
                          marginBottom: 4,
                        }}
                      >
                        {q.lsp_name}
                      </div>
                      <span
                        style={{
                          background: 'var(--byk-border)',
                          color: '#6366F1',
                          borderRadius: 3,
                          padding: '2px 7px',
                          fontFamily: "'Poppins',sans-serif",
                          fontSize: 12,
                          letterSpacing: '0.03em',
                        }}
                      >
                        {q.lsp_role}
                      </span>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 900, fontSize: 20, color: accent }}>
                        {q.currency}{' '}
                        {parseFloat(q.total_rate || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </div>
                      <div
                        style={{
                          fontFamily: "'Poppins',sans-serif",
                          fontSize: 12,
                          color: 'var(--byk-dim)',
                          letterSpacing: '0.03em',
                        }}
                      >
                        {new Date(q.submitted_at).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                  {lines.length > 0 && (
                    <div style={{ borderTop: '1px solid var(--byk-border)', paddingTop: 10 }}>
                      {lines.map((line: any, i: number) => (
                        <div
                          key={i}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            padding: '3px 0',
                            fontFamily: "'Poppins',sans-serif",
                            fontSize: 13,
                          }}
                        >
                          <span style={{ color: 'var(--byk-sub)' }}>
                            {line.type}
                            {line.desc ? ` — ${line.desc}` : ''}
                          </span>
                          <span style={{ color: 'var(--byk-text)', fontFamily: "'Poppins',sans-serif" }}>
                            {q.currency}{' '}
                            {parseFloat(line.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
