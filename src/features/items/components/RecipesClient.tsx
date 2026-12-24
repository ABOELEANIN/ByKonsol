'use client'

import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useToast, mono, C, PageHeader, Select, Btn, Panel, Empty, Input, Th, Td, exo, Badge } from '@/shared/ui/kit'
import { orgLabel } from '../lib/itemForm'
import Link from 'next/link'
import { itemDisplayName } from '@/shared/lib/itemName'
import { lab, KIND_COLOR, fmt, s, STATUS_COLOR } from './recipesShared'
import type { Any } from './recipesShared'
import { useRecipes } from './useRecipes'
import { num } from '../lib/recipeRules'
import { TypesTable, TypeDrawer } from './RecipeTypes'
import { RecipeDrawer } from './RecipeDrawer'
import { pressRow } from '@/shared/ui/press'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'

function RecipesTable({ recipes, onOpen }: { recipes: Any[]; onOpen: (id: number) => void }) {
  return (
    <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
      <thead style={{ position: 'sticky', top: 0, background: C.surface, zIndex: 1 }}>
        <tr>
          <Th>MADE GOODS</Th>
          <Th>DESCRIPTION</Th>
          <Th>TYPE</Th>
          <Th>MAKES</Th>
          <Th>ALT.</Th>
          <Th>VERSION</Th>
          <Th>LINES</Th>
          <Th>FROM</Th>
          <Th>TO</Th>
          <Th>STATUS</Th>
        </tr>
      </thead>
      <tbody>
        {recipes.map(r => (
          <tr
            key={r.recipe_id}
            {...pressRow(() => onOpen(r.recipe_id))}
            style={{ cursor: 'pointer' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(56,189,248,0.05)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            <Td style={{ fontFamily: mono, color: C.text, whiteSpace: 'nowrap' }}>{r.item_code}</Td>
            <Td
              style={{
                fontFamily: exo,
                color: C.sec,
                maxWidth: 360,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {itemDisplayName(r)}
            </Td>
            <Td>
              <Badge color={KIND_COLOR[r.kind] || C.muted}>{r.type_code}</Badge>
            </Td>
            <Td style={{ fontFamily: mono, whiteSpace: 'nowrap' }}>
              {fmt(r.base_qty)} {r.uom}
            </Td>
            <Td style={{ fontFamily: mono }}>{r.alternative}</Td>
            <Td style={{ fontFamily: mono }}>{r.version}</Td>
            <Td style={{ fontFamily: mono }}>{typeof r.lines === 'number' ? r.lines : r.lines.length}</Td>
            <Td style={{ fontFamily: mono, whiteSpace: 'nowrap' }}>{s(r.effective_from)}</Td>
            <Td style={{ fontFamily: mono, whiteSpace: 'nowrap' }}>{s(r.effective_to)}</Td>
            <Td>
              <Badge color={STATUS_COLOR[r.status] || C.muted}>{r.status}</Badge>
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Goods made in-house that have no bill of material yet; pressing one starts it */
function WithoutRecipe({ list, w, onNew }: { list: Any; w: boolean; onNew: (item: Any) => void }) {
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ ...lab, marginBottom: 6 }}>
        MADE IN-HOUSE GOODS WITHOUT A BILL OF MATERIAL ·{' '}
        <span style={{ color: C.text }}>{fmt(list.missing_total)}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {(list.missing as Any[]).map(m => (
          <button
            key={m.item_code}
            disabled={!w}
            onClick={() => onNew(m)}
            title={s(m.description)}
            style={{
              fontFamily: mono,
              fontSize: 11,
              padding: '4px 8px',
              borderRadius: 4,
              border: `1px solid ${C.border}`,
              background: 'transparent',
              color: C.sec,
              cursor: w ? 'pointer' : 'default',
            }}
          >
            + {m.item_code}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The bills of material found, or why there are none to show */
function RecipeRows({
  recipes,
  loading,
  why,
  again,
  onOpen,
}: {
  recipes: Any[]
  loading: boolean
  why: string
  again: () => void
  onOpen: (id: number) => void
}) {
  if (why) return <NoAnswer why={why} again={again} />
  if (!recipes?.length) return <Empty>{loading ? 'LOADING…' : 'NO BILLS OF MATERIAL YET'}</Empty>
  return <RecipesTable recipes={recipes} onOpen={onOpen} />
}

export default function RecipesClient({
  isPlatformAdmin,
  initialCompany,
}: {
  isPlatformAdmin: boolean
  initialCompany?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const [company, setCompany] = useState<string>(initialCompany || '')
  const [tab, setTab] = useState<'recipes' | 'types'>('recipes')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ id: number | null; item?: Any } | null>(null)
  const [typeEdit, setTypeEdit] = useState<Any | null>(null)
  const tenant = company || null
  const { meta, list, loading, failed, loadMeta, load } = useRecipes(supabase, tenant, q)

  const noCompany = !meta?.organization_uid
  const w = !!meta?.can_write
  const tabBtn = (k: 'recipes' | 'types', label: string) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.04em',
        padding: '8px 14px',
        cursor: 'pointer',
        background: 'transparent',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? '#38BDF8' : 'transparent'}`,
        color: tab === k ? C.text : C.faint,
      }}
    >
      {label}
    </button>
  )

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader
        kicker={(meta?.organization_name || '').toUpperCase()}
        title="BILL OF MATERIAL"
        sub="WHAT ALL MADE GOODS ARE BUILT FROM · ANY NUMBER OF LEVELS · QUANTITIES AND LOSSES"
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {isPlatformAdmin && (
              <Select
                value={company}
                onChange={(v: string) => setCompany(v)}
                style={{ width: 380, maxWidth: '100%' }}
                placeholder="Pick an organization"
                options={(meta?.companies || []).map(c => ({ value: c.tenant_id, label: orgLabel(c) }))}
              />
            )}
            <Link
              href="/admin/goods&services"
              style={{ fontFamily: mono, fontSize: 12, color: C.sec, textDecoration: 'none', letterSpacing: '0.03em' }}
            >
              ← GOODS &amp; SERVICES
            </Link>
            {w && tab === 'recipes' && <Btn onClick={() => setOpen({ id: null })}>+ NEW BILL OF MATERIAL</Btn>}
            {w && tab === 'types' && <Btn onClick={() => setTypeEdit({} as Any)}>+ NEW TYPE</Btn>}
          </div>
        }
      />

      <div style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 14 }}>
        {tabBtn('recipes', 'BILLS OF MATERIAL')}
        {tabBtn('types', 'GOODS & SERVICES TYPES')}
      </div>

      {failed.meta || !meta ? (
        <Panel>
          <Waiting why={failed.meta} again={loadMeta} />
        </Panel>
      ) : noCompany ? (
        <Panel>
          <Empty>PICK AN ORGANIZATION</Empty>
        </Panel>
      ) : tab === 'types' ? (
        <TypesTable meta={meta} onOpen={t => setTypeEdit(t)} />
      ) : (
        <>
          <Panel>
            <div
              style={{
                padding: '12px 16px',
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              <Input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Search made goods or component…"
                style={{ width: 320 }}
              />
              <span style={{ ...lab, marginLeft: 'auto' }}>
                {loading ? 'LOADING…' : `${(list.recipes || []).length}`} <span>BILLS OF MATERIAL</span>
              </span>
            </div>
            <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 360px)' }}>
              <RecipeRows
                recipes={list.recipes as Any[]}
                loading={loading}
                why={failed.list}
                again={load}
                onOpen={id => setOpen({ id })}
              />
            </div>
          </Panel>
          {num(list.missing_total) > 0 && (
            <WithoutRecipe list={list} w={w} onNew={item => setOpen({ id: null, item })} />
          )}
        </>
      )}

      {open && meta && (
        <RecipeDrawer
          id={open.id}
          startItem={open.item}
          meta={meta}
          supabase={supabase}
          flash={flash}
          tenant={tenant}
          onClose={() => setOpen(null)}
          onChanged={(id?: number | null) => {
            load()
            if (id !== undefined) setOpen(id === null ? null : { id })
          }}
        />
      )}
      {typeEdit && meta && (
        <TypeDrawer
          row={typeEdit}
          meta={meta}
          supabase={supabase}
          flash={flash}
          tenant={tenant}
          onClose={() => setTypeEdit(null)}
          onSaved={() => {
            setTypeEdit(null)
            loadMeta()
          }}
        />
      )}
    </div>
  )
}
