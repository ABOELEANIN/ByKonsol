'use client'

import dynamic from 'next/dynamic'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Drawer, Empty } from '@/shared/ui/kit'
import { pv2Decide } from '../data/partners'
import { EntryNote } from '@/shared/ui/EntryNote'
import { PartnerCard } from './PartnerCard'
import { PartnerCode } from './PartnerCode'
import { PartnerConfirm } from './PartnerConfirm'
import { PartnerConnection } from './PartnerConnection'
import { PartnerContacts } from './PartnerContacts'
import { PartnerIds } from './PartnerIds'
import { PartnerRoles } from './PartnerRoles'
import { PartnerSites } from './PartnerSites'
import { SOURCE_ONLY } from './partnersShared'
import { usePartner, type PartnerProps } from './usePartner'

// loaded when an organization is opened, so that the list stays light
const PartnerRoutes = dynamic(() => import('./routes/PartnerRoutes'))
const PartnerArea = dynamic(() => import('./routes/PartnerArea'))
const PartnerCategories = dynamic(() => import('./routes/PartnerCategories'))
const PartnerModes = dynamic(() => import('./routes/PartnerModes'))

export function PartnerDrawer(props: PartnerProps) {
  const { onClose } = props
  const t = useT()
  const m = usePartner(props)
  if (!m)
    return (
      <Drawer open onClose={onClose} title={t('Loading…')} width={680}>
        <Empty>{t('Loading…')}</Empty>
      </Drawer>
    )
  const { d, busy, run, supabase } = m
  const rel = d.relationship
  // the card and the code come from a file: they are shown, not changed
  const card = props.byHand ? m : { ...m, d: { ...d, can_edit: false, can_edit_org: false } }
  return (
    <Drawer
      open
      onClose={onClose}
      width={680}
      kicker={rel.partner_code}
      title={rel.alias || d.org.name}
      footer={
        rel.approval_status === 'pending' && d.can_edit ? (
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Btn
              variant="ghost"
              color={C.red}
              disabled={busy}
              onClick={() => run(() => pv2Decide(supabase, { p_rel: rel.id, p_approve: false }))}
            >
              {t('Reject')}
            </Btn>
            <Btn
              color={C.green}
              disabled={busy}
              onClick={() => run(() => pv2Decide(supabase, { p_rel: rel.id, p_approve: true }))}
            >
              {t('Approve')}
            </Btn>
          </div>
        ) : undefined
      }
    >
      <EntryNote mode={props.byHand ? 'BOTH' : 'SOURCE'} manual="" source={t(SOURCE_ONLY)} />
      <PartnerCard m={card} />
      <PartnerArea m={m} />
      <PartnerCategories m={m} />
      <PartnerIds m={m} />
      <PartnerCode m={card} />
      <PartnerRoles m={m} />
      <PartnerSites m={m} />
      <PartnerRoutes m={m} />
      <PartnerModes m={m} />
      <PartnerContacts m={m} />
      {d.org.is_tenant && <PartnerConnection m={m} />}
      <PartnerConfirm m={m} />
    </Drawer>
  )
}
