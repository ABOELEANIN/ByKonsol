'use client'
import { Badge, C, Td, mono } from '@/shared/ui/kit'
import { useT } from '@/infra/i18n/client'
import { ROLE_COLOR, meta, type ListRow } from '../partnersShared'
import { pressRow } from '@/shared/ui/press'
import { SortTh, type Sorting } from '@/shared/ui/table/SortTh'
import { inOrder } from '@/shared/lib/sortValue'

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

const statusOf = (r: ListRow) =>
  `${r.approval_status} ${r.is_active ? 1 : 0}${r.is_tenant ? 1 : 0} ${r.connection ?? ''}`

/** The rows in the order that was asked for, by the words that stand in the column */
function sorted(rows: ListRow[], { sort }: Sorting, { cname, roleLabel, nameOf }: Omit<Names, 'labelOf'>): ListRow[] {
  if (!sort) return rows
  const words: Record<string, (r: ListRow) => string> = {
    code: r => r.partner_code ?? '',
    name: r => r.name,
    country: r => cname(r.country_code),
    type: r => nameOf(r.org_type),
    roles: r => r.roles.map(roleLabel).join(' '),
    sites: r => String(r.sites || ''),
    contacts: r => String(r.contacts || ''),
    status: statusOf,
  }
  const word = words[sort.col]
  return word ? [...rows].sort((a, b) => inOrder(word(a), word(b), sort.down)) : rows
}

export function PartnerTable({
  rows,
  cname,
  roleLabel,
  nameOf,
  labelOf,
  onOpen,
  sorting,
}: Names & { sorting: Sorting; rows: ListRow[]; onOpen: (id: string) => void }) {
  const t = useT()
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <SortTh {...sorting} col="code">
            {t('Code')}
          </SortTh>
          <SortTh {...sorting} col="name">
            {t('Name')}
          </SortTh>
          <SortTh {...sorting} col="country">
            {t('Country')}
          </SortTh>
          <SortTh {...sorting} col="type">
            {t('Organization type')}
          </SortTh>
          <SortTh {...sorting} col="roles">
            {t('Roles')}
          </SortTh>
          <SortTh {...sorting} col="sites">
            {t('Sites')}
          </SortTh>
          <SortTh {...sorting} col="contacts">
            {t('Contacts')}
          </SortTh>
          <SortTh {...sorting} col="status">
            {t('Status')}
          </SortTh>
        </tr>
      </thead>
      <tbody>
        {sorted(rows, sorting, { cname, roleLabel, nameOf }).map(r => (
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
