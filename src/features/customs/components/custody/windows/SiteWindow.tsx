'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { C, Btn, Drawer, Field, Input, Select } from '@/shared/ui/kit'
import { REGIMES, dt } from '../../../lib/custody'
import { note } from '../custody-tables'

/** A customs site: a new one, or the one that was clicked. */
export function SiteWindow({ m }: { m: CustodyM }) {
  const { busy, call } = m
  const { row: site, change } = m.site
  return (
    <Drawer
      open={!!site}
      onClose={() => m.site.close()}
      kicker="CUSTOMS SITE"
      title={site?._new ? 'NEW SITE' : site?.site_code || ''}
      width={560}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={() => m.site.close()}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={() => m.site.save(() => call('fn_cmp_site_save', { p: site }, 'Saved'))}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {site && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
          <Field label="SITE CODE" required>
            <Input
              value={site.site_code || ''}
              maxLength={20}
              disabled={!site._new}
              onChange={e =>
                change(s => ({ ...s, site_code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') }))
              }
            />
          </Field>
          <Field label="CUSTOMS REGIME" required>
            <Select
              value={site.customs_regime ?? ''}
              onChange={(v: string) => change(s => ({ ...s, customs_regime: v }))}
              options={REGIMES}
            />
          </Field>
          <Field label="NAME" required>
            <Input value={site.name_en || ''} onChange={e => change(s => ({ ...s, name_en: e.target.value }))} />
          </Field>
          <Field label="VALID FROM">
            <Input
              type="date"
              value={dt(site.effective_from)}
              disabled={!site._new}
              onChange={e => change(s => ({ ...s, effective_from: e.target.value }))}
            />
          </Field>
          <Field label="VALID TO">
            <Input
              type="date"
              value={dt(site.effective_to)}
              onChange={e => change(s => ({ ...s, effective_to: e.target.value }))}
            />
          </Field>
        </div>
      )}
      {note(
        'Lots received at a temporary admission, drawback, free zone or economic zone site are under customs custody. The regime of a site with lots cannot change.',
      )}
    </Drawer>
  )
}
