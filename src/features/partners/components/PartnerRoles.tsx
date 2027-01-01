'use client'

import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { useT } from '@/infra/i18n/client'
import { partyAreasChanged } from '@/infra/i18n/partnerAreas'
import { Btn, C, Badge } from '@/shared/ui/kit'
import { pv2EndRole } from '../data/partners'
import { insertRole } from '../data/tables'
import { Section, select, meta, ROLE_COLOR, line } from './partnersShared'
import type { PartnerModel } from './usePartner'

/** What it does for the own organization: vendor, customer, carrier. */
export function PartnerRoles({ m }: { m: PartnerModel }) {
  const t = useT()
  const { d, busy, run, supabase, roleTypes, roleLabel } = m
  const [addRole, setAddRole] = useState('')
  const rel = d.relationship
  const activeRoles = d.roles.filter(r => r.is_active && (!r.valid_to || r.valid_to >= todayIso()))
  return (
    <Section
      title={t('Roles')}
      note={t('Private to your organization')}
      right={
        d.can_edit ? (
          <span style={{ display: 'flex', gap: 6 }}>
            <select
              aria-label={t('Add role')}
              value={addRole}
              onChange={e => setAddRole(e.target.value)}
              style={{ ...select, padding: '3px 6px', fontSize: 12 }}
            >
              <option value="">{t('Add role')}…</option>
              {roleTypes
                .filter(r => !activeRoles.some(a => a.role_type === r.code))
                .map(r => (
                  <option key={r.code} value={r.code}>
                    {roleLabel(r.code)}
                  </option>
                ))}
            </select>
            {addRole && (
              <Btn
                small
                disabled={busy}
                onClick={async () => {
                  if (
                    await run(() =>
                      insertRole(supabase, { relationship_id: rel.id, tenant_id: rel.tenant_id, role_type: addRole }),
                    )
                  ) {
                    setAddRole('')
                    partyAreasChanged()
                  }
                }}
              >
                {t('Add')}
              </Btn>
            )}
          </span>
        ) : undefined
      }
    >
      {d.roles.length === 0 && <div style={meta}>—</div>}
      {d.roles.map(r => {
        const ended = !!r.valid_to && r.valid_to < todayIso()
        const info = Object.entries(r.details || {}).filter(
          ([k, v]) => v !== null && v !== '' && !['PRT_CODE', 'PRT_TYPE', 'ACTIVE'].includes(k) && !k.endsWith('_NAME'),
        )
        return (
          <div
            key={r.id}
            style={{ ...line, opacity: ended ? 0.55 : 1, flexDirection: 'column', alignItems: 'stretch' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Badge color={ROLE_COLOR[r.role_type] || C.sec}>{roleLabel(r.role_type)}</Badge>
                <span style={meta}>
                  {t('Since')} {r.valid_from}
                  {r.valid_to ? ` · ${t('Until')} ${r.valid_to}` : ''}
                </span>
              </span>
              {d.can_edit && !r.valid_to && (
                <Btn
                  small
                  variant="ghost"
                  color={C.red}
                  disabled={busy}
                  title={t('Ends today. History is kept.')}
                  onClick={async () => {
                    if (await run(() => pv2EndRole(supabase, { p_role: r.id, p_day: todayIso() }))) partyAreasChanged()
                  }}
                >
                  {t('End role')}
                </Btn>
              )}
            </div>
            {r.terms.length > 0 && (
              <div style={{ fontSize: 12, color: C.sec, marginTop: 4 }}>
                {t('Payment terms')}: <span className="byk-ltr">{r.terms[0].payment_terms}</span>
              </div>
            )}
            {info.length > 0 && (
              <details style={{ marginTop: 4 }}>
                <summary style={{ fontSize: 12, color: C.faint, cursor: 'pointer' }}>{t('Details')}</summary>
                <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 12px', marginTop: 4 }}>
                  {info.map(([k, v]) => [
                    <span key={k} style={meta}>
                      {k}
                    </span>,
                    <span key={k + 'v'} style={{ fontSize: 12, color: C.text }}>
                      {String(v)}
                    </span>,
                  ])}
                </div>
              </details>
            )}
          </div>
        )
      })}
    </Section>
  )
}
