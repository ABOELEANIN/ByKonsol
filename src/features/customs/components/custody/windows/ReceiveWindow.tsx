'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { C, Btn, Drawer, Field, Select } from '@/shared/ui/kit'
import { regimeLabel } from '../../../lib/custody'
import { Search } from '../Search'
import { note } from '../custody-tables'

/** The lines of an import declaration become lots. */
export function ReceiveWindow({ m }: { m: CustodyM }) {
  const { supabase, busy, sites, receiveIcd } = m
  const { row: recv, change } = m.receive
  return (
    <Drawer
      open={!!recv}
      onClose={() => m.receive.close()}
      kicker="RECEIVE INTO CUSTODY"
      title={recv?.declaration_no || ''}
      width={560}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={() => m.receive.close()}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={() => m.receive.save(() => receiveIcd(recv))}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {recv && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
          <Field label="SITE" required>
            <Select
              value={recv.site_code ?? ''}
              onChange={(v: string) => change(r => ({ ...r, site_code: v }))}
              options={sites.map(s => ({
                value: s.site_code ?? '',
                label: `${s.site_code} · ${regimeLabel(s.customs_regime)}`,
              }))}
            />
          </Field>
          <Field label="SUPPLIER">
            <Search
              rpc="fn_cmp_partner_search"
              supabase={supabase}
              value={recv.partner_name || ''}
              placeholder="Leave empty for an opening balance"
              keyOf={h => h.name}
              render={h => `${h.name} · ${h.country_code || ''}`}
              onPick={h => change(r => ({ ...r, partner_uid: h.partner_uid, partner_name: h.name }))}
              onType={text => change(r => ({ ...r, partner_uid: null, partner_name: text }))}
            />
          </Field>
        </div>
      )}
      {note(
        'Every goods line of this ICD not yet in custody becomes a lot named ICD no/line no. Origin, regime, value and release date are taken from the ICD.',
      )}
    </Drawer>
  )
}
