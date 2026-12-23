'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Drawer, Td, Th, errMsg, mono } from '@/shared/ui/kit'
import { refusal } from '@/shared/ui/refusal'
import { rowsOf } from '@/shared/lib/answers'
import { openReviewItems } from '../../data/reads'
import { setReviewStatus } from '../../data/tables'

export function ReviewList({ onClose, flash }: { onClose: () => void; flash: (m: string, ok?: boolean) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const t = useT()
  const [rows, setRows] = useState<
    { id: string; legacy_prt_code: string; name: string; country_code: string | null; reason: string }[]
  >([])
  const load = useCallback(() => {
    openReviewItems(supabase).then(({ data, error }) => {
      if (error) flash(errMsg(error), false)
      else setRows(rowsOf<(typeof rows)[number]>(data))
    })
  }, [supabase, flash])
  useEffect(() => {
    load()
  }, [load])
  return (
    <Drawer
      open
      onClose={onClose}
      width={760}
      title={t('Review list')}
      kicker={t('External organizations to check after the move to the new structure')}
    >
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>{t('Code')}</Th>
            <Th>{t('Name')}</Th>
            <Th>{t('Country')}</Th>
            <Th>{t('Reason')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{r.legacy_prt_code}</Td>
              <Td style={{ color: C.text }}>{r.name}</Td>
              <Td>{r.country_code}</Td>
              <Td style={{ fontSize: 12, color: C.sec }}>{r.reason}</Td>
              <Td>
                <Btn
                  small
                  variant="ghost"
                  color={C.green}
                  onClick={async () => {
                    const refused = refusal(await setReviewStatus(supabase, r.id, 'done'))
                    if (refused) flash(refused, false)
                    else load()
                  }}
                >
                  {t('Mark checked')}
                </Btn>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </Drawer>
  )
}
