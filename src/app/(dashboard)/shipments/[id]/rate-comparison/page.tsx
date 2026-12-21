import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import RateComparisonActions from './RateComparisonActions'
import { MODULE_COLORS } from '@/lib/modules'

export default async function RateComparisonPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const { data: shipment } = await supabase
    .from('v_shipments')
    .select('id, reference, module_code, status')
    .eq('id', params.id)
    .single()
  if (!shipment) notFound()

  const { data: quotations } = await supabase
    .from('quotations')
    .select('*')
    .eq('shipment_id', params.id)
    .order('total_amount', { ascending: true })

  const accent = MODULE_COLORS[shipment.module_code ?? ''] || '#38BDF8'
  const allQuotes: any[] = quotations || []
  const minTotal = allQuotes.length ? Math.min(...allQuotes.map((q: any) => parseFloat(q.total_amount || 0))) : 0

  const rateTypes = Array.from(
    new Set(allQuotes.flatMap((q: any) => (q.rate_lines || []).map((l: any) => l.type))),
  ) as string[]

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
        <span style={{ color: accent }}>RATE COMPARISON</span>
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
          RATE COMPARISON
        </h1>
      </div>

      {allQuotes.length === 0 ? (
        <div
          style={{
            background: 'var(--byk-surface)',
            border: '1px solid var(--byk-border)',
            borderRadius: 10,
            padding: '40px 24px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 13,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
              marginBottom: 8,
            }}
          >
            NO QUOTATIONS YET
          </div>
          <Link
            href={`/shipments/${params.id}/quotations`}
            style={{ color: accent, fontFamily: "'Poppins',sans-serif", fontSize: 13, letterSpacing: '0.03em' }}
          >
            ADD QUOTATIONS →
          </Link>
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{ width: '100%', borderCollapse: 'collapse', fontFamily: "'Poppins',sans-serif", fontSize: 13 }}
          >
            <thead>
              <tr style={{ borderBottom: '1px solid var(--byk-border)' }}>
                <th
                  style={{
                    textAlign: 'left',
                    padding: '8px 12px',
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 12,
                    color: 'var(--byk-dim)',
                    letterSpacing: '0.03em',
                    fontWeight: 400,
                  }}
                >
                  LINE ITEM
                </th>
                {allQuotes.map((q: any) => (
                  <th
                    key={q.id}
                    style={{
                      textAlign: 'right',
                      padding: '8px 12px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      letterSpacing: '0.03em',
                      fontWeight: 400,
                      color: q.status === 'SELECTED' ? accent : 'var(--byk-sub)',
                      minWidth: 140,
                    }}
                  >
                    {q.lsp_name}
                    <br />
                    <span style={{ fontSize: 11, color: 'var(--byk-dim)' }}>{q.lsp_role}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rateTypes.map(type => (
                <tr key={type} style={{ borderBottom: '1px solid var(--byk-border)' }}>
                  <td
                    style={{
                      padding: '8px 12px',
                      color: 'var(--byk-sub)',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      letterSpacing: '0.03em',
                    }}
                  >
                    {type}
                  </td>
                  {allQuotes.map((q: any) => {
                    const line = (q.rate_lines || []).find((l: any) => l.type === type)
                    return (
                      <td
                        key={q.id}
                        style={{
                          padding: '8px 12px',
                          textAlign: 'right',
                          color: line ? 'var(--byk-text)' : 'var(--byk-muted)',
                          fontFamily: "'Poppins',sans-serif",
                          fontSize: 13,
                        }}
                      >
                        {line
                          ? `${q.currency_code} ${parseFloat(line.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                          : '—'}
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr style={{ borderTop: '2px solid var(--byk-border)', background: 'var(--byk-bg)' }}>
                <td
                  style={{
                    padding: '10px 12px',
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 700,
                    fontSize: 12,
                    color: 'var(--byk-text)',
                    letterSpacing: '0.03em',
                  }}
                >
                  TOTAL
                </td>
                {allQuotes.map((q: any) => {
                  const total = parseFloat(q.total_amount || 0)
                  const isLowest = total === minTotal
                  return (
                    <td
                      key={q.id}
                      style={{
                        padding: '10px 12px',
                        textAlign: 'right',
                        fontFamily: "'Poppins',sans-serif",
                        fontWeight: 900,
                        fontSize: 16,
                        color: isLowest ? '#22C55E' : 'var(--byk-text)',
                      }}
                    >
                      {q.currency_code} {total.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      {isLowest && (
                        <span
                          style={{
                            display: 'block',
                            fontFamily: "'Poppins',sans-serif",
                            fontSize: 11,
                            color: '#22C55E',
                            letterSpacing: '0.03em',
                            fontWeight: 400,
                          }}
                        >
                          LOWEST
                        </span>
                      )}
                    </td>
                  )
                })}
              </tr>
              <tr>
                <td style={{ padding: '10px 12px' }}></td>
                {allQuotes.map((q: any) => (
                  <td key={q.id} style={{ padding: '10px 12px', textAlign: 'right' }}>
                    <RateComparisonActions
                      quotationId={q.id}
                      shipmentId={params.id}
                      isSelected={q.status === 'SELECTED'}
                    />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
