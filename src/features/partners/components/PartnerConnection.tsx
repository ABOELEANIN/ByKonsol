'use client'

import { useT } from '@/infra/i18n/client'
import { Btn, C, Badge } from '@/shared/ui/kit'
import { pv2RequestConnection } from '../data/partners'
import { Section } from './partnersShared'
import type { PartnerModel } from './usePartner'

/** Connecting with an organization that also uses the portal. */
export function PartnerConnection({ m }: { m: PartnerModel }) {
  const t = useT()
  const { d, busy, run, supabase } = m
  const rel = d.relationship
  return (
    <Section
      title={t('Connection')}
      note={t('This organization also uses MyLogistics. Connect to share shipments and documents with it.')}
    >
      {d.connection ? (
        <Badge
          color={d.connection.status === 'accepted' ? C.green : d.connection.status === 'pending' ? C.amber : C.muted}
        >
          {t(
            d.connection.status === 'accepted'
              ? 'Connected'
              : d.connection.status === 'pending'
                ? 'Pending'
                : 'Rejected',
          )}
        </Badge>
      ) : (
        d.can_edit && (
          <Btn small disabled={busy} onClick={() => run(() => pv2RequestConnection(supabase, { p_rel: rel.id }))}>
            {t('Request connection')}
          </Btn>
        )
      )}
    </Section>
  )
}
