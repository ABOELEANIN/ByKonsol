'use client'

import { useT } from '@/infra/i18n/client'
import { Btn, C, Field, Input } from '@/shared/ui/kit'
import { pv2SavePartner } from '../data/partners'
import { Section } from './partnersShared'
import type { PartnerModel } from './usePartner'

/** The own code and alias for it; saves the card too. */
export function PartnerCode({ m }: { m: PartnerModel }) {
  const t = useT()
  const { d, card, setCard, busy, run, supabase } = m
  const rel = d.relationship
  const saveCard = () =>
    run(() =>
      pv2SavePartner(supabase, {
        p: {
          rel_id: rel.id,
          name: d.can_edit_org ? card.name : undefined,
          legal_name_local: d.can_edit_org ? card.local : undefined,
          country: d.can_edit_org ? card.country : undefined,
          org_type: d.can_edit_org ? card.type : undefined,
          alias: card.alias,
          partner_code: card.code,
          is_active: card.active,
        },
      }),
    )

  return (
    <Section title={t('External organization code')} note={t('Private to your organization')}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'end' }}>
        <Field label={t('External organization code')}>
          <Input value={card.code} disabled={!d.can_edit} onChange={e => setCard({ ...card, code: e.target.value })} />
        </Field>
        <Field label={t('Alias')}>
          <Input
            value={card.alias}
            disabled={!d.can_edit}
            onChange={e => setCard({ ...card, alias: e.target.value })}
          />
        </Field>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: C.sec, paddingBottom: 8 }}>
          <input
            type="checkbox"
            checked={card.active}
            disabled={!d.can_edit}
            onChange={e => setCard({ ...card, active: e.target.checked })}
          />
          {t('Active')}
        </label>
      </div>
      {(d.can_edit || d.can_edit_org) && (
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
          <Btn small disabled={busy} onClick={saveCard}>
            {t('Save')}
          </Btn>
        </div>
      )}
    </Section>
  )
}
