'use client'

import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { modesOf } from '@/shared/lib/loadTypes'
import { LoadSign } from '@/shared/ui/LoadSign'
import { Badge, Btn, C } from '@/shared/ui/kit'
import { deletePartyRoute, partyRoutes, savePartyForeign, savePartyRoute } from '../../data/partners'
import {
  formOf,
  hasPorts,
  newRoute,
  wayOf,
  type RouteForm as Form,
  type UsualRoute,
  type UsualRoutes,
} from '../../lib/usualRoutes'
import { line, meta, Section } from '../partnersShared'
import type { PartnerModel } from '../usePartner'
import { RouteForm } from './RouteForm'

type RowProps = { all: UsualRoutes; route: UsualRoute; onEdit: () => void; onDelete: () => void }
function RouteRow({ all, route: r, onEdit, onDelete }: RowProps) {
  const t = useT()
  const mode = modesOf(r.module).find(m => m.code === r.mot)?.label
  return (
    <div style={line}>
      <div>
        <div style={{ color: C.text, fontSize: 13, fontWeight: 600 }}>
          <Badge color={C.blue}>{r.module}</Badge> <LoadSign load={r.mot} size={26} />{' '}
          <span>{mode ? t(mode) : r.mot}</span>
        </div>
        <div style={meta}>
          <span translate="no">{wayOf(all, r)}</span>
          {hasPorts(r.module) && (
            <span>
              {' · '}
              {t('Port of filing')} <span translate="no">{r.pof || '—'}</span>
            </span>
          )}
        </div>
      </div>
      {all.may && (
        <span style={{ display: 'flex', gap: 4 }}>
          <Btn small variant="ghost" color={C.sec} onClick={onEdit}>
            {t('Edit')}
          </Btn>
          <Btn small variant="ghost" color={C.red} onClick={onDelete}>
            {t('Delete')}
          </Btn>
        </span>
      )}
    </div>
  )
}

/** The routes are read again when the facilities or the roles of the organization change */
function useRoutes({ supabase, d }: PartnerModel) {
  const [all, setAll] = useState<UsualRoutes | null>(null)
  const [why, setWhy] = useState('')
  const rel = d.relationship.id
  const load = useCallback(async () => {
    const answer = await partyRoutes(supabase, { p_rel: rel })
    setWhy(unread(answer))
    setAll(recordOf<UsualRoutes>(answer.data) ?? null)
  }, [supabase, rel])
  useEffect(() => {
    load()
  }, [load, d])
  return { all, why }
}

/** Foreign: FIN and FOU. Local: LIN and LOU. The country says it, the Logistics team corrects it for a zone. */
function ForeignOrLocal({ m, all }: { m: PartnerModel; all: UsualRoutes }) {
  const t = useT()
  if (all.foreign == null) return null
  const change = (foreign: boolean) =>
    m.run(() => savePartyForeign(m.supabase, { p_rel: m.d.relationship.id, p_foreign: foreign }))
  return (
    <Section
      title={t('Foreign or local')}
      note={t(
        'Another country is foreign, the same country is local. An organization in a free or economic zone can be set to foreign.',
      )}
      right={
        all.may ? (
          <Btn small variant="ghost" color={C.blue} disabled={m.busy} onClick={() => void change(!all.foreign)}>
            {all.foreign ? t('Change to local') : t('Change to foreign')}
          </Btn>
        ) : undefined
      }
    >
      <div style={{ ...line, color: C.text, fontSize: 13, fontWeight: 600 }}>
        <span>{all.foreign ? t('Foreign organization') : t('Local organization')}</span>
        <Badge color={C.blue}>{all.kinds.join(' · ')}</Badge>
      </div>
    </Section>
  )
}

/** USUAL ROUTES of a vendor or customer: set beforehand, they fill THE MOVEMENT of a new shipment (docs/adr/0037, 0043). */
export default function PartnerRoutes({ m }: { m: PartnerModel }) {
  const t = useT()
  const { all, why } = useRoutes(m)
  const [form, setForm] = useState<Form | null>(null)
  const rel = m.d.relationship.id
  if (why)
    return (
      <Section title={t('Usual routes')}>
        <span role="alert">{why}</span>
      </Section>
    )
  // neither a vendor nor a customer: nothing is shipped with this organization
  if (!all?.kinds.length) return null
  const save = async () => {
    if (form && (await m.run(() => savePartyRoute(m.supabase, { p_rel: rel, p: form })))) setForm(null)
  }
  const remove = (id: string) =>
    m.setConfirm({
      msg: t('Delete this route?'),
      run: async () => {
        await m.run(() => deletePartyRoute(m.supabase, { p_rel: rel, p_id: id }))
      },
    })
  return (
    <>
      <ForeignOrLocal {...{ m, all }} />
      <Section
        title={`${t('Usual routes')} · ${all.routes.length}`}
        note={t('THE PLAN of a new shipment starts from these routes.')}
        right={
          all.may && !form ? (
            <Btn small variant="ghost" color={C.blue} onClick={() => setForm(newRoute(all.kinds[0]))}>
              + {t('Add route')}
            </Btn>
          ) : undefined
        }
      >
        {form && <RouteForm {...{ rel, all, form, setForm, busy: m.busy, onSave: save }} />}
        {all.routes.map(r => (
          <RouteRow key={r.id} {...{ all, route: r }} onEdit={() => setForm(formOf(r))} onDelete={() => remove(r.id)} />
        ))}
      </Section>
    </>
  )
}
