import { Crumbs, ListCard, PageName } from '@/shared/ui/PageParts'
import { createClient } from '@/infra/supabase/server'
import { changeLog } from '@/features/admin/pages'
import { needed, rowsOf } from '@/shared/lib/answers'
import { When } from '@/shared/ui/TimeZone'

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

function LogRow({ log }: { log: ChangeLogRow }) {
  return (
    <tr style={{ borderBottom: '1px solid var(--byk-border)' }}>
      <td
        style={{
          padding: '8px 14px',
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          whiteSpace: 'nowrap',
        }}
      >
        <When at={log.created_at} />
      </td>
      <td style={{ padding: '8px 14px' }}>
        <span
          style={{
            color: '#129AF1',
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
          color: '#4754E8',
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
  )
}

export default async function ChangeLogPage() {
  const supabase = await createClient()
  // The audit trail lives in audit.change_log; public.fn_change_log gives the newest rows to admins.
  const logs = needed(await changeLog(supabase, { p_limit: 100 }))

  const all = rowsOf<ChangeLogRow>(logs)

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <Crumbs above={[['/admin', 'ADMIN']]} here="CHANGE LOG" color="#FBBF24" />

      <div style={{ marginBottom: 24 }}>
        <PageName sub={`LAST ${all.length} EVENTS`}>CHANGE LOG</PageName>
      </div>

      <ListCard
        none="NO AUDIT RECORDS FOUND"
        empty={!all.length}
        head={['TIMESTAMP', 'FIELD', 'ENTITY', 'RECORD', 'BEFORE → AFTER', 'NOTE']}
      >
        {all.map(log => (
          <LogRow key={log.id} log={log} />
        ))}
      </ListCard>
    </div>
  )
}
