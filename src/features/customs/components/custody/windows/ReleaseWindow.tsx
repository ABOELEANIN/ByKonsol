'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { C, Btn, Drawer, Field, Input, Select } from '@/shared/ui/kit'
import { REASONS, qty } from '../../../lib/custody'

/** Takes a quantity out of custody without an export. */
export function ReleaseWindow({ m }: { m: CustodyM }) {
  const { busy, call } = m
  const { row: rel, change } = m.release
  return (
    <Drawer
      open={!!rel}
      onClose={() => m.release.close()}
      kicker="RELEASE WITHOUT EXPORT"
      title={rel ? `${rel.item_code} / ${rel.lot_no}` : ''}
      width={520}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={() => m.release.close()}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={() => m.release.save(() => call('fn_cmp_release_save', { p: rel }, 'Saved'))}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {rel && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
          <Field label="REASON" required>
            <Select
              value={rel.reason ?? ''}
              onChange={(v: string) => change(r => ({ ...r, reason: v }))}
              options={REASONS}
            />
          </Field>
          <Field label={`QUANTITY (MAX ${qty(rel.max)} ${rel.uom || ''})`} required>
            <Input value={rel.qty || ''} onChange={e => change(r => ({ ...r, qty: e.target.value }))} />
          </Field>
          <Field label="DATE">
            <Input
              type="date"
              value={rel.released_on || ''}
              onChange={e => change(r => ({ ...r, released_on: e.target.value }))}
            />
          </Field>
          <Field label="CUSTOMS DECLARATION">
            <Input
              value={rel.declaration_ref || ''}
              onChange={e => change(r => ({ ...r, declaration_ref: e.target.value }))}
            />
          </Field>
          <div style={{ gridColumn: '1 / -1' }}>
            <Field label="NOTE">
              <Input value={rel.note || ''} onChange={e => change(r => ({ ...r, note: e.target.value }))} />
            </Field>
          </div>
        </div>
      )}
    </Drawer>
  )
}
