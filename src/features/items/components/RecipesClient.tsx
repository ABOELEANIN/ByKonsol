'use client'

import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useToast, mono, C, PageHeader, Select, Btn, Panel, Empty, Input, Th, Td, exo, Badge } from '@/shared/ui/kit'
import { orgLabel } from '../lib/itemForm'
import Link from '@/shared/lib/nav'
import { itemDisplayName } from '@/shared/lib/itemName'
import { lab, KIND_COLOR, fmt, s, STATUS_COLOR } from './recipesShared'
import type { Any } from './recipesShared'
import { useRecipes } from './useRecipes'
import { num } from '../lib/recipeRules'
import { TypesTable, TypeDrawer } from './RecipeTypes'
import { RecipeDrawer } from './RecipeDrawer'
import { RecipeUpload } from './RecipeUpload'
import { entryMode, waysOf } from '@/shared/lib/entryMode'
import { EntryNote } from '@/shared/ui/EntryNote'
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
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(18,154,241,0.05)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            <Td style={{ fontFamily: mono, color: C.text, whiteSpace: 'nowrap' }}>{r.item_code}</Td>
            <Td
              dir="auto"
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

type Tab = 'recipes' | 'types'
const TabButton = ({ on, choose, label }: { on: boolean; choose: () => void; label: string }) => (
  <button
    onClick={choose}
    style={{
      fontFamily: mono,
      fontSize: 12,
      letterSpacing: '0.04em',
      padding: '8px 14px',
      cursor: 'pointer',
      background: 'transparent',
      border: 'none',
      borderBottom: `2px solid ${on ? '#129AF1' : 'transparent'}`,
      color: on ? C.text : C.faint,
    }}
  >
    {label}
  </button>
)

/** What is open on this screen: the organization, the tab, and the window of a bill of material or of a type */
function useScreen(initialCompany?: string) {
  const supabase = useMemo(() => createClient(), [])
  const [company, setCompany] = useState<string>(initialCompany || '')
  const [tab, setTab] = useState<Tab>('recipes')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ id: number | null; item?: Any } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [typeEdit, setTypeEdit] = useState<Any | null>(null)
  const tenant = company || null
  const found = useRecipes(supabase, tenant, q)
  return {
    ...{ supabase, company, setCompany, tab, setTab, q, setQ, open, setOpen, typeEdit, setTypeEdit, tenant },
    ...{ ...found, w: !!found.meta?.can_write, ways: waysOf(entryMode(found.meta?.entry_mode)) },
    ...{ uploading, setUploading },
  }
}
type Screen = ReturnType<typeof useScreen>

const NewButton = ({ s: { w, ways, tab, setOpen, setTypeEdit, setUploading } }: { s: Screen }) => {
  if (!w) return null
  if (tab === 'types') return <Btn onClick={() => setTypeEdit({} as Any)}>+ NEW TYPE</Btn>
  return (
    <>
      {ways.source && (
        <Btn variant="ghost" color={C.blue} onClick={() => setUploading(true)}>
          UPLOAD
        </Btn>
      )}
      {ways.manual && <Btn onClick={() => setOpen({ id: null })}>+ NEW BILL OF MATERIAL</Btn>}
    </>
  )
}

function Recipes({ s: { q, setQ, loading, list, failed, load, setOpen, w, ways } }: { s: Screen }) {
  return (
    <>
      <EntryNote
        mode={ways.mode}
        manual="Bills of material are entered by hand only. Uploading is switched off in Settings."
        source="Bills of material are read from a source only. Adding and editing by hand is switched off in Settings."
      />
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
          <span style={{ ...lab, marginInlineStart: 'auto' }}>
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
        <WithoutRecipe list={list} w={w && ways.manual} onNew={item => setOpen({ id: null, item })} />
      )}
    </>
  )
}
/** The open tab; before that why there is nothing, or that an organization has to be picked */
function Found({ s }: { s: Screen }) {
  const { meta, failed, loadMeta, tab, setTypeEdit } = s
  if (failed.meta || !meta)
    return (
      <Panel>
        <Waiting why={failed.meta} again={loadMeta} />
      </Panel>
    )
  if (!meta.organization_uid)
    return (
      <Panel>
        <Empty>PICK AN ORGANIZATION</Empty>
      </Panel>
    )
  return tab === 'types' ? <TypesTable meta={meta} onOpen={t => setTypeEdit(t)} /> : <Recipes s={s} />
}

type Flash = ReturnType<typeof useToast>['flash']
function Windows({ s, flash }: { s: Screen; flash: Flash }) {
  const { open, setOpen, typeEdit, setTypeEdit, meta, supabase, tenant, load, loadMeta } = s
  if (!meta) return null
  return (
    <>
      {s.uploading && (
        <RecipeUpload
          meta={meta}
          supabase={supabase}
          tenant={tenant}
          onClose={() => s.setUploading(false)}
          onDone={load}
        />
      )}
      {open && (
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
      {typeEdit && (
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
    </>
  )
}

type Props = { isPlatformAdmin: boolean; initialCompany?: string }
export default function RecipesClient({ isPlatformAdmin, initialCompany }: Props) {
  const { flash, node: toast } = useToast()
  const s = useScreen(initialCompany)
  const { meta, company, setCompany, tab, setTab } = s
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
            <NewButton s={s} />
          </div>
        }
      />

      <div style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 14 }}>
        <TabButton on={tab === 'recipes'} choose={() => setTab('recipes')} label="BILLS OF MATERIAL" />
        <TabButton on={tab === 'types'} choose={() => setTab('types')} label="GOODS & SERVICES TYPES" />
      </div>
      <Found s={s} />
      <Windows s={s} flash={flash} />
    </div>
  )
}
