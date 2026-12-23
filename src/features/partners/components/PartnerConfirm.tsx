'use client'

import { useT } from '@/infra/i18n/client'
import { Btn, C } from '@/shared/ui/kit'
import type { PartnerModel } from './usePartner'

/** The question before something is deleted. */
export function PartnerConfirm({ m }: { m: PartnerModel }) {
  const t = useT()
  const { busy, confirm, setConfirm } = m
  if (!confirm) return null
  return (
    <div
      role="alertdialog"
      style={{
        position: 'sticky',
        bottom: 0,
        background: C.surface,
        border: `1px solid ${C.red}`,
        borderRadius: 8,
        padding: 12,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <span style={{ fontSize: 13, color: C.text }}>{confirm.msg}</span>
      <span style={{ display: 'flex', gap: 6 }}>
        <Btn small variant="ghost" color={C.sec} onClick={() => setConfirm(null)}>
          {t('Cancel')}
        </Btn>
        <Btn
          small
          color={C.red}
          disabled={busy}
          onClick={async () => {
            const c = confirm
            setConfirm(null)
            await c.run()
          }}
        >
          {t('Yes, delete')}
        </Btn>
      </span>
    </div>
  )
}
