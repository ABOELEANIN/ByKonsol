'use client'

import { useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Input, mono } from '@/shared/ui/kit'
import { insertIdentifier } from '../data/tables'
import { Section, line, select } from './partnersShared'
import type { PartnerModel } from './usePartner'

/** Its registration numbers. */
export function PartnerIds({ m }: { m: PartnerModel }) {
  const t = useT()
  const { d, busy, run, supabase, cname } = m
  const [newId, setNewId] = useState<{ type: string; country: string; value: string } | null>(null)
  return (
    <Section
      title={t('Registration numbers')}
      right={
        d.can_edit_org && !newId ? (
          <Btn
            small
            variant="ghost"
            color={C.blue}
            onClick={() => setNewId({ type: 'TAX', country: d.org.country_code || '', value: '' })}
          >
            + {t('Add')}
          </Btn>
        ) : undefined
      }
    >
      {d.identifiers.map(i => (
        <div key={i.id} style={line}>
          <span style={{ color: C.sec, fontSize: 13 }}>
            {i.type} · {cname(i.country)}
          </span>
          <span className="byk-ltr" style={{ fontFamily: mono, fontSize: 13, color: C.text }}>
            {i.value}
          </span>
        </div>
      ))}
      {newId && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '110px 70px 1fr auto',
            gap: 8,
            alignItems: 'end',
            marginTop: 8,
          }}
        >
          <select value={newId.type} onChange={e => setNewId({ ...newId, type: e.target.value })} style={select}>
            {['TAX', 'CR', 'VAT', 'EORI', 'SWIFT', 'CUSTOMS'].map(x => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <Input
            value={newId.country}
            maxLength={2}
            onChange={e => setNewId({ ...newId, country: e.target.value.toUpperCase() })}
          />
          <Input value={newId.value} onChange={e => setNewId({ ...newId, value: e.target.value })} />
          <span style={{ display: 'flex', gap: 6 }}>
            <Btn
              small
              disabled={busy || !newId.value.trim() || newId.country.length !== 2}
              onClick={async () => {
                if (
                  await run(() =>
                    insertIdentifier(supabase, {
                      org_id: d.org.id,
                      id_type: newId.type,
                      country_code: newId.country,
                      value: newId.value.replace(/[^0-9A-Za-z]/g, ''),
                    }),
                  )
                )
                  setNewId(null)
              }}
            >
              {t('Save')}
            </Btn>
            <Btn small variant="ghost" color={C.sec} onClick={() => setNewId(null)}>
              {t('Cancel')}
            </Btn>
          </span>
        </div>
      )}
    </Section>
  )
}
