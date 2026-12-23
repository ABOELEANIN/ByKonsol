// Item setup: TAX tab (md.tax_code).
import { shownText } from '@/infra/i18n/shown'
import { itemxTaxSave, itemxTypeAccountsSave } from '../../data/items'
import { useEffect, useState } from 'react'
import { Badge, Btn, C, Drawer, Field, Input, Select, Td, Th, errMsg, exo, mono } from '@/shared/ui/kit'
import { type Any, s, fmt, opt, grid, Section, Check, type P } from './shared'
import type { Db } from '@/infra/supabase/types'
import { pressRow } from '@/shared/ui/press'

// ================================================================ TAX & ACCOUNTS
export function TaxTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const [edit, setEdit] = useState<Any | null>(null)
  const [acc, setAcc] = useState<Record<string, Record<string, string>>>({})
  const [busy, setBusy] = useState('')
  const sa = !!meta.is_platform_admin
  const w = !!meta.can_write
  useEffect(() => {
    setAcc(
      Object.fromEntries(
        ((meta.types || []) as Any[]).map(t => [
          t.code,
          {
            inventory_account: s(t.inventory_account),
            cogs_account: s(t.cogs_account),
            revenue_account: s(t.revenue_account),
            expense_account: s(t.expense_account),
          },
        ]),
      ),
    )
  }, [meta.types])
  async function saveAcc(code: string) {
    setBusy(code)
    const { error } = await itemxTypeAccountsSave(supabase, {
      p_tenant: tenant,
      p_type: code,
      p_acc: acc[code],
    })
    setBusy('')
    if (error) return flash(errMsg(error), false)
    flash('Accounts saved')
    reloadMeta()
  }
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Section
        title="TAX CODES"
        sub="MD.TAX_CODE · SHARED BY ALL ORGANIZATIONS · PLATFORM ADMINS EDIT"
        right={
          sa && (
            <Btn onClick={() => setEdit({ country_code: 'EG', tax_kind: 'VAT', active: true } as Any)}>
              + NEW TAX CODE
            </Btn>
          )
        }
      >
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>CODE</Th>
              <Th>COUNTRY</Th>
              <Th>KIND</Th>
              <Th>RATE %</Th>
              <Th>NAME</Th>
              <Th>NAME (ARABIC)</Th>
              <Th>E-INVOICE TYPE</Th>
              <Th>FROM</Th>
              <Th>TO</Th>
              <Th>ACTIVE</Th>
            </tr>
          </thead>
          <tbody>
            {((meta.tax_codes || []) as Any[]).map(t => (
              <tr
                key={t.tax_code}
                {...pressRow(sa && (() => setEdit(t)))}
                style={{ cursor: sa ? 'pointer' : 'default' }}
              >
                <Td style={{ fontFamily: mono, color: C.text }}>{t.tax_code}</Td>
                <Td style={{ fontFamily: mono }}>{t.country_code}</Td>
                <Td>
                  <Badge color={C.muted}>{t.tax_kind}</Badge>
                </Td>
                <Td style={{ fontFamily: mono }}>{fmt(t.rate_pct)}</Td>
                <Td style={{ fontFamily: exo }}>{t.name_en}</Td>
                <Td style={{ fontFamily: exo }}>
                  <span dir="rtl">{t.name_ar}</span>
                </Td>
                <Td style={{ fontFamily: mono }}>{t.einvoice_type || '—'}</Td>
                <Td style={{ fontFamily: mono }}>{t.effective_from}</Td>
                <Td style={{ fontFamily: mono }}>{t.effective_to || '—'}</Td>
                <Td style={{ fontFamily: mono }}>{t.active ? 'Yes' : 'No'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section
        title="ACCOUNTS BY GOODS/SERVICE TYPE"
        sub="GOODS_SERVICES.GOODS_SERVICES_TYPE · A SERVICE CAN OVERRIDE ITS OWN REVENUE AND EXPENSE ACCOUNTS"
      >
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>TYPE</Th>
              <Th>KIND</Th>
              <Th>INVENTORY</Th>
              <Th>COST OF SALES</Th>
              <Th>REVENUE</Th>
              <Th>EXPENSE</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {((meta.types || []) as Any[]).map(t => {
              const a = acc[t.code] || {}
              const set = (x: Record<string, string>) => setAcc(v => ({ ...v, [t.code]: { ...a, ...x } }))
              return (
                <tr key={t.code}>
                  <Td style={{ fontFamily: mono, color: C.text }}>{t.code}</Td>
                  <Td>
                    <Badge color={C.muted}>{t.kind}</Badge>
                  </Td>
                  {(['inventory_account', 'cogs_account', 'revenue_account', 'expense_account'] as const).map(c => (
                    <Td key={c}>
                      <Input value={s(a[c])} disabled={!w} onChange={e => set({ [c]: e.target.value })} />
                    </Td>
                  ))}
                  <Td>
                    {w && (
                      <Btn small disabled={busy === t.code} onClick={() => saveAcc(t.code)}>
                        SAVE
                      </Btn>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Section>
      {edit && (
        <TaxDrawer
          row={edit}
          supabase={supabase}
          flash={flash}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            reloadMeta()
          }}
        />
      )}
    </div>
  )
}

function TaxDrawer({
  row,
  supabase,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.tax_code
  const [f, setF] = useState<Any>(
    () =>
      Object.fromEntries(
        Object.entries({
          tax_code: '',
          country_code: 'EG',
          tax_kind: 'VAT',
          rate_pct: '0',
          name_en: '',
          name_ar: '',
          einvoice_type: '',
          effective_from: '',
          effective_to: '',
          active: true,
          ...(row as Partial<Any>),
          ...(isNew ? {} : { name_en: shownText(s(row.name_en), s(row.name_ar)) }),
        }).map(([k, v]) => [k, typeof v === 'boolean' ? v : s(v)]),
      ) as Any,
  )
  const [busy, setBusy] = useState(false)
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await itemxTaxSave(supabase, { p_tax: f })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Tax code saved')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      kicker="TAX CODES"
      title={isNew ? 'New tax code' : row.tax_code}
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !f.tax_code || !f.name_en.trim()} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <div style={grid(2)}>
        {isNew ? (
          <Field label="TAX CODE" required>
            <Input
              value={f.tax_code}
              onChange={e =>
                up({
                  tax_code: e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9_-]/g, '')
                    .slice(0, 20),
                })
              }
              placeholder="e.g. EG-VAT-14"
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="COUNTRY" required>
          <Input
            value={f.country_code}
            onChange={e =>
              up({
                country_code: e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z]/g, '')
                  .slice(0, 2),
              })
            }
          />
        </Field>
        <Field label="KIND" required>
          <Select
            value={f.tax_kind}
            onChange={(v: string) => up({ tax_kind: v })}
            options={opt(['VAT', 'SALES_TAX', 'TABLE_TAX', 'EXEMPT', 'ZERO', 'WITHHOLDING', 'OTHER'])}
          />
        </Field>
        <Field label="RATE %" required>
          <Input type="number" value={f.rate_pct} onChange={e => up({ rate_pct: e.target.value })} />
        </Field>
        <Field label="NAME" required>
          <Input value={f.name_en} onChange={e => up({ name_en: e.target.value })} />
        </Field>
        <Field label="E-INVOICE TAX TYPE">
          <Input value={f.einvoice_type} onChange={e => up({ einvoice_type: e.target.value })} />
        </Field>
        <div />
        <Field label="FROM">
          <Input type="date" value={f.effective_from} onChange={e => up({ effective_from: e.target.value })} />
        </Field>
        <Field label="TO">
          <Input type="date" value={f.effective_to} onChange={e => up({ effective_to: e.target.value })} />
        </Field>
      </div>
      <Check label="ACTIVE" checked={!!f.active} onChange={v => up({ active: v })} />
    </Drawer>
  )
}
