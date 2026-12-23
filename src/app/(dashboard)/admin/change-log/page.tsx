import { createClient } from '@/infra/supabase/server'
import Link from 'next/link'
import { changeLog } from '@/features/admin/pages'
import { needed, rowsOf } from '@/shared/lib/answers'

/** A row of public.fn_change_log (audit.change_log). */
type ChangeLogRow = {
  id: string
  created_at: string
  field_changed: string | null
  entity_type: string | null
  entity_id: string | null
  value_before: unknown
  value_after: unknown
  note: string | null
}

export default async function ChangeLogPage() {
  const supabase = await createClient()
  // The audit trail lives in audit.change_log; public.fn_change_log gives the newest rows to admins.
  const logs = needed(await changeLog(supabase, { p_limit: 100 }))

  const all = rowsOf<ChangeLogRow>(logs)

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
        <Link href="/admin" style={{ color: 'var(--byk-dim)', textDecoration: 'none' }}>
          ADMIN
        </Link>
        <span>/</span>
        <span style={{ color: '#FBBF24' }}>CHANGE LOG</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1
            style={{
              margin: '0 0 4px',
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 20,
              color: 'var(--byk-text)',
              letterSpacing: '0.01em',
            }}
          >
            CHANGE LOG
          </h1>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            LAST {all.length} EVENTS
          </div>
        </div>
      </div>

      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        {all.length === 0 ? (
          <div
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 13,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            NO AUDIT RECORDS FOUND
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--byk-border)', background: 'var(--byk-bg)' }}>
                {['TIMESTAMP', 'FIELD', 'ENTITY', 'RECORD', 'BEFORE → AFTER', 'NOTE'].map(h => (
                  <th
                    key={h}
                    style={{
                      padding: '10px 14px',
                      textAlign: 'left',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      color: 'var(--byk-dim)',
                      letterSpacing: '0.03em',
                      fontWeight: 400,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {all.map(log => (
                <tr key={log.id} style={{ borderBottom: '1px solid var(--byk-border)' }}>
                  <td
                    style={{
                      padding: '8px 14px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      color: 'var(--byk-dim)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td style={{ padding: '8px 14px' }}>
                    <span
                      style={{
                        color: '#38BDF8',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 12,
                        letterSpacing: '0.03em',
                      }}
                    >
                      {log.field_changed || 'RECORD'}
                    </span>
                  </td>
                  <td
                    style={{
                      padding: '8px 14px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      color: '#6366F1',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {log.entity_type}
                  </td>
                  <td
                    style={{
                      padding: '8px 14px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      color: 'var(--byk-dim)',
                    }}
                  >
                    {log.entity_id?.slice(0, 8) || '—'}
                  </td>
                  <td
                    style={{
                      padding: '8px 14px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 13,
                      color: 'var(--byk-sub)',
                    }}
                  >{`${JSON.stringify(log.value_before ?? '—').slice(0, 30)} → ${JSON.stringify(log.value_after ?? '—').slice(0, 30)}`}</td>
                  <td
                    style={{
                      padding: '8px 14px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 13,
                      color: 'var(--byk-dim)',
                      maxWidth: 200,
                    }}
                  >
                    {log.note ? String(log.note).slice(0, 60) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
