'use client'

import { useT } from '@/infra/i18n/client'
import { C, Badge, Field, Input } from '@/shared/ui/kit'
import { Section } from './partnersShared'
import type { PartnerModel } from './usePartner'
import { OrgTypeField } from '@/features/company/orgTypes'

/** The shared card of the organization: names, country, type. */
export function PartnerCard({ m }: { m: PartnerModel }) {
  const t = useT()
  const { d, card, setCard } = m
  const verification =
    d.org.verification === 'verified'
      ? t('Verified')
      : d.org.verification === 'claimed'
        ? t('Claimed')
        : t('Unverified')

  return (
    <Section
      title={t('Organization')}
      note={
        d.org.is_tenant && !d.can_edit_org
          ? t('This organization manages its own card on MyLogistics; only it can change these details.')
          : t('Shared organization card: changes are seen by every organization that works with it.')
      }
      right={
        <span style={{ display: 'flex', gap: 4 }}>
          {d.org.is_tenant && <Badge color={C.blue}>{t('Portal Customer')}</Badge>}
          <Badge color={d.org.verification === 'verified' ? C.green : C.muted}>{verification}</Badge>
        </span>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Field label={t('Legal name')}>
          <Input
            value={card.name}
            disabled={!d.can_edit_org}
            onChange={e => setCard({ ...card, name: e.target.value })}
          />
        </Field>
        <Field label={t('Local legal name')}>
          <Input
            value={card.local}
            disabled={!d.can_edit_org}
            onChange={e => setCard({ ...card, local: e.target.value })}
          />
        </Field>
        <Field label={t('Country')}>
          <Input
            value={card.country}
            maxLength={2}
            disabled={!d.can_edit_org}
            onChange={e => setCard({ ...card, country: e.target.value.toUpperCase() })}
          />
        </Field>
        <OrgTypeField value={card.type} edit={d.can_edit_org} onChange={type => setCard({ ...card, type })} />
        {d.org.parent && (
          <div style={{ fontSize: 12, color: C.sec, alignSelf: 'end' }}>
            {t('Group organization of {name}', { name: d.org.parent })}
          </div>
        )}
      </div>
    </Section>
  )
}
