import { lspCategory } from '@/shared/lib/lspCategories'
import { Crumbs } from '@/shared/ui/PageParts'
import { createClient } from '@/infra/supabase/server'
import { notFound } from 'next/navigation'
import Link from '@/shared/lib/nav'
import { RateComparisonActions } from '@/features/shipments/rateComparison'
import { MODULE_COLORS } from '@/shared/lib/modules'
import { shipmentQuotations, shipmentView } from '@/features/shipments/pages'
import { found, needed } from '@/shared/lib/answers'

type Quotes = NonNullable<Awaited<ReturnType<typeof shipmentQuotations>>['data']>
function Offers({ quotes, accent }: { quotes: Quotes; accent: string }) {
  return (
    <thead>
      <tr style={{ borderBottom: '1px solid var(--byk-border)' }}>
        <th
          style={{
            textAlign: 'start',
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
        {quotes.map(q => (
          <th
            key={q.id}
            style={{
              textAlign: 'end',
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
            <span style={{ fontSize: 11, color: 'var(--byk-dim)' }}>{lspCategory(q.lsp_role)}</span>
            {q.tender_id && (
              <span translate="no" style={{ display: 'block', fontSize: 11 }}>
                {[q.carrier, q.freight_code, q.quote_ref].filter(Boolean).join(' · ')}
              </span>
            )}
          </th>
        ))}
      </tr>
    </thead>
  )
}

/** The lowest total among the quotes for the same equipment type. Amounts in different currencies cannot be compared. */
function lowestOf(quotes: Quotes): Set<string> {
  const same = Map.groupBy(
    quotes.filter(q => q.total_rate !== null),
    q => q.freight_code,
  )
  return new Set(
    [...same.values()].flatMap(group => {
      if (new Set(group.map(q => q.currency)).size > 1) return []
      const least = Math.min(...group.map(q => Number(q.total_rate)))
      return group.filter(q => Number(q.total_rate) === least).map(q => q.id)
    }),
  )
}

function Totals({ quotes }: { quotes: Quotes }) {
  const lowest = lowestOf(quotes)
  return (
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
      {quotes.map(q => {
        const isLowest = lowest.has(q.id)
        return (
          <td
            key={q.id}
            style={{
              padding: '10px 12px',
              textAlign: 'end',
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 900,
              fontSize: 16,
              color: isLowest ? '#22C55E' : 'var(--byk-text)',
            }}
          >
            {q.total_rate === null
              ? '—'
              : `${q.currency} ${Number(q.total_rate).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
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
  )
}

type ComparisonProps = { quotes: Quotes; accent: string; shipmentId: string }
/** One row for each kind of cost, one column for each offer */
function Comparison({ quotes, accent, shipmentId }: ComparisonProps) {
  const rateTypes = Array.from(new Set(quotes.flatMap(q => (q.rate_lines || []).map(l => l.type)))) as string[]
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: "'Poppins',sans-serif", fontSize: 13 }}>
        <Offers {...{ quotes, accent }} />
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
              {quotes.map(q => {
                const line = (q.rate_lines || []).find(l => l.type === type)
                return (
                  <td
                    key={q.id}
                    style={{
                      padding: '8px 12px',
                      textAlign: 'end',
                      color: line ? 'var(--byk-text)' : 'var(--byk-muted)',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 13,
                    }}
                  >
                    {line
                      ? `${q.currency} ${parseFloat(String(line.amount || 0)).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                      : '—'}
                  </td>
                )
              })}
            </tr>
          ))}
          <Totals quotes={quotes} />
          <tr>
            <td style={{ padding: '10px 12px' }}></td>
            {quotes.map(q => (
              <td key={q.id} style={{ padding: '10px 12px', textAlign: 'end' }}>
                {q.tender_id && q.status !== 'SELECTED' ? (
                  <Link
                    href={`/shipments/${shipmentId}/comparison/${q.tender_id}`}
                    style={{ color: accent, fontFamily: "'Poppins',sans-serif", fontSize: 12 }}
                  >
                    COMPARE THE QUOTES
                  </Link>
                ) : (
                  <RateComparisonActions
                    quotationId={q.id}
                    shipmentId={shipmentId}
                    isSelected={q.status === 'SELECTED'}
                  />
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )
}

function NoQuotations({ accent, shipmentId }: { accent: string; shipmentId: string }) {
  return (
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
        href={`/shipments/${shipmentId}/quotations`}
        style={{ color: accent, fontFamily: "'Poppins',sans-serif", fontSize: 13, letterSpacing: '0.03em' }}
      >
        ADD QUOTATIONS →
      </Link>
    </div>
  )
}

export default async function RateComparisonPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const shipment = found(await shipmentView(supabase, params.id).maybeSingle())
  if (!shipment) notFound()

  const quotations = needed(await shipmentQuotations(supabase, params.id, 'total_rate'))

  const accent = MODULE_COLORS[shipment.module_code ?? ''] || '#129AF1'
  const allQuotes = quotations || []

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <Crumbs
        above={[
          ['/shipments', 'SHIPMENTS'],
          [`/shipments/${params.id}`, shipment.reference || params.id.slice(0, 8).toUpperCase()],
        ]}
        here="RATE COMPARISON"
        color={accent}
      />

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
        <NoQuotations accent={accent} shipmentId={params.id} />
      ) : (
        <Comparison accent={accent} quotes={allQuotes} shipmentId={params.id} />
      )}
    </div>
  )
}
