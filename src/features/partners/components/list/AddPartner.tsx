'use client'
import { useT } from '@/infra/i18n/client'
import { OrgTypeSelect, useOrgTypes } from '@/features/company/orgTypes'
import { AreaFields } from '@/features/company/places'
import { Btn, C, Drawer, Field, Input } from '@/shared/ui/kit'
import { NoTaxId } from '@/shared/ui/NoTaxId'
import { useNewPartner } from '../../hooks/useNewPartner'
import { canSavePartner, isLogistics, placeNeeded, toggleRole } from '../../lib/partnerList'
import { Chip, LSP_NOTE, ROLE_COLOR, type RoleType } from '../partnersShared'

type Form = ReturnType<typeof useNewPartner>

/** Country and tax ID, and whether an organization with that tax ID is already on ByKONSOL. */
function TaxFields({ m }: { m: Form }) {
  const t = useT()
  const { f, found } = m
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 10 }}>
        <Field label={t('Country')} required>
          <Input value={f.country} maxLength={2} onChange={e => m.set({ country: e.target.value.toUpperCase() })} />
        </Field>
        <Field label={t('Tax ID')} required={!f.noTax}>
          <Input value={f.tax} disabled={f.noTax} onChange={e => m.set({ tax: e.target.value })} />
        </Field>
      </div>
      <div style={{ marginTop: 8 }}>
        <NoTaxId none={f.noTax} onChange={noTax => m.set({ noTax, tax: noTax ? '' : f.tax })} />
      </div>
      <div style={{ fontSize: 12, color: found ? C.green : C.faint, margin: '6px 0 14px', lineHeight: 1.5 }}>
        {found
          ? t('Found on MyLogistics: {name}. It will be linked, not duplicated.', { name: found.name })
          : t('If an organization with this tax ID already exists on MyLogistics, it is linked instead of duplicated.')}
      </div>
    </>
  )
}

function RoleField({ m, roleTypes, roleLabel }: { m: Form; roleTypes: RoleType[]; roleLabel: (r: string) => string }) {
  const t = useT()
  const { roles } = m.f
  return (
    <Field label={t('Roles')} required>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {roleTypes.map(r => (
          <Chip
            key={r.code}
            on={roles.includes(r.code)}
            color={ROLE_COLOR[r.code] || C.sec}
            onClick={() => m.set({ roles: toggleRole(roles, r.code) })}
          >
            {roleLabel(r.code)}
            {r.portal_only ? ' · ' + t('Portal Team only') : ''}
          </Chip>
        ))}
      </div>
    </Field>
  )
}

export function AddPartner({
  tenant,
  canEdit,
  roleTypes,
  roleLabel,
  flash,
  onClose,
  onDone,
}: {
  tenant: string
  canEdit: boolean
  roleTypes: RoleType[]
  roleLabel: (r: string) => string
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onDone: (id: string) => void
}) {
  const t = useT()
  const { types } = useOrgTypes()
  const m = useNewPartner({
    tenant,
    onError: text => flash(text, false),
    onSaved: id => {
      flash(canEdit ? t('Saved') : t('Request sent for approval'))
      onDone(id)
    },
  })
  const { f, found } = m
  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      title={canEdit ? t('Add external organization') : t('Request external organization')}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Btn variant="ghost" color={C.sec} onClick={onClose}>
            {t('Cancel')}
          </Btn>
          <Btn disabled={m.busy || !canSavePartner(f)} onClick={m.save}>
            {canEdit ? t('Save') : t('Request external organization')}
          </Btn>
        </div>
      }
    >
      <TaxFields m={m} />
      <div style={{ display: 'grid', gap: 10 }}>
        <Field label={t('Legal name')} required>
          <Input value={f.name} disabled={!!found} onChange={e => m.set({ name: e.target.value })} />
        </Field>
        {!found && (
          <Field label={t('Local legal name')}>
            <Input value={f.local} onChange={e => m.set({ local: e.target.value })} />
          </Field>
        )}
        {!found && (
          <Field label={t('Organization type')}>
            <OrgTypeSelect value={f.type} onChange={type => m.set({ type })} types={types} />
          </Field>
        )}
        <RoleField m={m} roleTypes={roleTypes} roleLabel={roleLabel} />
        {isLogistics(f) && <div style={{ fontSize: 12, color: C.faint, lineHeight: 1.5 }}>{t(LSP_NOTE)}</div>}
        {placeNeeded(f) && <AreaFields required place={f.place} set={place => m.set({ place })} />}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label={t('External organization code')}>
            <Input
              value={f.code}
              placeholder={t('Leave empty to number it automatically.')}
              onChange={e => m.set({ code: e.target.value })}
            />
          </Field>
          <Field label={t('Alias')}>
            <Input value={f.alias} onChange={e => m.set({ alias: e.target.value })} />
          </Field>
        </div>
      </div>
    </Drawer>
  )
}
