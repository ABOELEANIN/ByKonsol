'use client'
import { Badge, C, Td, Th, mono } from '@/shared/ui/kit'
import { useT } from '@/infra/i18n/client'
import { ROLE_COLOR, meta, type ListRow } from '../partnersShared'
import { pressRow } from '@/shared/ui/press'

export type Names = {
  cname: (c: string | null) => string
  roleLabel: (r: string) => string
  nameOf: (c: string | null) => string
  /** A category of an organization type as CODE · Name */
  labelOf: (c: string) => string
}

function StatusBadges({ r }: { r: ListRow }) {
  const t = useT()
  return (
    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {r.approval_status === 'pending' && <Badge color={C.amber}>{t('Pending')}</Badge>}
      {r.approval_status === 'rejected' && <Badge color={C.red}>{t('Rejected')}</Badge>}
      {!r.is_active && <Badge color={C.muted}>{t('Inactive')}</Badge>}
      {/* An external organization that was upgraded is a Portal Customer. */}
      {r.is_tenant && <Badge color={C.blue}>{t('Portal Customer')}</Badge>}
      {r.connection === 'accepted' && <Badge color={C.green}>{t('Connected')}</Badge>}
    </span>
  )
}

export function PartnerTable({
  rows,
  cname,
  roleLabel,
  nameOf,
  labelOf,
  onOpen,
}: Names & { rows: ListRow[]; onOpen: (id: string) => void }) {
  const t = useT()
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <Th>{t('Code')}</Th>
          <Th>{t('Name')}</Th>
          <Th>{t('Country')}</Th>
          <Th>{t('Organization type')}</Th>
          <Th>{t('Roles')}</Th>
          <Th>{t('Sites')}</Th>
          <Th>{t('Contacts')}</Th>
          <Th>{t('Status')}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id} {...pressRow(() => onOpen(r.id))} style={{ cursor: 'pointer' }} className="byk-row">
            <Td style={{ fontFamily: mono, fontSize: 13, color: C.sec }}>
              <span className="byk-ltr">{r.partner_code}</span>
            </Td>
            <Td style={{ color: C.text, fontWeight: 600 }}>
              {r.name}
              {r.legal_name_local && r.legal_name_local !== r.name && (
                <div style={{ ...meta, fontWeight: 400 }}>{r.legal_name_local}</div>
              )}
            </Td>
            <Td style={{ color: C.sec }}>{cname(r.country_code)}</Td>
            <Td style={{ color: C.sec }}>
              {nameOf(r.org_type)}
              {!!r.categories?.length && <div style={meta}>{r.categories.map(labelOf).join(', ')}</div>}
            </Td>
            <Td>
              <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {r.roles.map(x => (
                  <Badge key={x} color={ROLE_COLOR[x] || C.sec}>
                    {roleLabel(x)}
                  </Badge>
                ))}
              </span>
            </Td>
            <Td style={{ color: C.sec }}>{r.sites || ''}</Td>
            <Td style={{ color: C.sec }}>{r.contacts || ''}</Td>
            <Td>
              <StatusBadges r={r} />
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
