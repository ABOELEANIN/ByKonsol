'use client'
// The choice under the tax ID of a new organization: tick it when the organization really has none.
import { useT } from '@/infra/i18n/client'
import { C } from './kit'

export function NoTaxId({ none, onChange }: { none: boolean; onChange: (none: boolean) => void }) {
  const t = useT()
  return (
    <div style={{ fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
      <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
        <input type="checkbox" checked={none} onChange={e => onChange(e.target.checked)} />
        {t('This organization has no tax ID')}
      </label>
      {!none && (
        <div style={{ fontSize: 12, color: C.faint }}>
          {t('Enter the tax ID, or tick the box when the organization has none.')}
        </div>
      )}
    </div>
  )
}
