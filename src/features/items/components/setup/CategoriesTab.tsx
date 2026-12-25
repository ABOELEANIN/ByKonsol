// Item setup: CATEGORIES tab (goods_services.goods_services_category).
import { RecordButtons, useSaving } from './record'
import { shownText } from '@/infra/i18n/shown'
import { itemxCategoryRemove, itemxCategorySave } from '../../data/items'
import { useMemo, useState } from 'react'
import { Btn, C, Drawer, Empty, Field, Input, Select, Td, Th, exo, mono } from '@/shared/ui/kit'
import { type Any, s, fmt, codeOf, Section, Check, type P } from './shared'
import type { Db } from '@/infra/supabase/types'
import { pressRow } from '@/shared/ui/press'

// ================================================================ CATEGORIES
export function CategoriesTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const [edit, setEdit] = useState<Any | null>(null)
  const w = !!meta.can_write
  const cats = useMemo(() => (meta.categories || []) as Any[], [meta.categories])
  const rows = useMemo(() => {
    const out: { c: Any; depth: number }[] = []
    const walk = (parent: string | null, depth: number) =>
      cats
        .filter(c => (c.parent || null) === parent)
        .forEach(c => {
          out.push({ c, depth })
          if (depth < 20) walk(c.code, depth + 1)
        })
    walk(null, 0)
    return out
  }, [cats])
  return (
    <>
      <Section
        title="CATEGORIES"
        sub="A TREE · EACH OF THE GOODS & SERVICES BELONGS TO ONE CATEGORY"
        right={w && <Btn onClick={() => setEdit({} as Any)}>+ NEW CATEGORY</Btn>}
      >
        {rows.length === 0 ? (
          <Empty>NO CATEGORIES YET</Empty>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>CODE</Th>
                <Th>NAME</Th>
                <Th>NAME (ARABIC)</Th>
                <Th>GOODS &amp; SERVICES</Th>
                <Th>ACTIVE</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, depth }) => (
                <tr key={c.code} {...pressRow(() => setEdit(c))} style={{ cursor: 'pointer' }}>
                  <Td style={{ fontFamily: mono, color: C.text, paddingInlineStart: 12 + depth * 22 }}>
                    {depth > 0 ? '└ ' : ''}
                    {c.code}
                  </Td>
                  <Td style={{ fontFamily: exo }}>{c.name}</Td>
                  <Td style={{ fontFamily: exo }}>
                    <span dir="rtl">{c.name_ar}</span>
                  </Td>
                  <Td style={{ fontFamily: mono }}>{fmt(c.items)}</Td>
                  <Td style={{ fontFamily: mono }}>{c.active ? 'Yes' : 'No'}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      {edit && (
        <CategoryDrawer
          row={edit}
          meta={meta}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            reloadMeta()
          }}
        />
      )}
    </>
  )
}

function CategoryDrawer({
  row,
  meta,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  meta: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    parent: s(row.parent),
    name: shownText(s(row.name), s(row.name_ar)),
    name_ar: s(row.name_ar),
    sort: s(row.sort || 0),
    active: row.active !== false,
  } as Any)
  const { busy, run } = useSaving(flash)
  const w = !!meta.can_write
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  const save = () =>
    run(
      itemxCategorySave(supabase, { p_tenant: tenant, p_cat: f, p_is_new: isNew }),
      isNew ? 'Category added' : 'Category saved',
      onSaved,
    )
  const remove = () =>
    run(itemxCategoryRemove(supabase, { p_tenant: tenant, p_code: row.code }), 'Category removed', onSaved)
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      kicker="CATEGORIES"
      title={isNew ? 'New category' : row.code}
      footer={
        <RecordButtons
          busy={busy}
          write={w}
          ready={!!(f.name.trim() && f.code.trim())}
          onSave={save}
          onClose={onClose}
          onRemove={!isNew && remove}
        />
      }
    >
      {isNew && (
        <Field label="CATEGORY CODE" required>
          <Input value={f.code} onChange={e => up({ code: codeOf(e.target.value) })} placeholder="e.g. APPAREL" />
        </Field>
      )}
      <Field label="INSIDE CATEGORY">
        <Select
          value={f.parent}
          disabled={!w}
          onChange={(v: string) => up({ parent: v })}
          options={[
            { value: '', label: '— (top level)' },
            ...((meta.categories || []) as Any[])
              .filter(c => c.code !== row.code)
              .map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
          ]}
        />
      </Field>
      <Field label="NAME" required>
        <Input value={f.name} disabled={!w} onChange={e => up({ name: e.target.value })} />
      </Field>
      <Field label="SORT ORDER">
        <Input type="number" value={f.sort} disabled={!w} onChange={e => up({ sort: e.target.value })} />
      </Field>
      <Check label="ACTIVE" checked={!!f.active} disabled={!w} onChange={v => up({ active: v })} />
    </Drawer>
  )
}
