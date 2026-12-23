'use client'

import { useMemo, useRef, useState, useCallback, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import {
  useToast,
  errMsg,
  mono,
  C,
  PageHeader,
  Select,
  Btn,
  Panel,
  Empty,
  Input,
  Th,
  Td,
  exo,
  Badge,
} from '@/shared/ui/kit'
import { bomMeta, recipeList } from '../data/items'
import { orgLabel } from '../lib/itemForm'
import Link from 'next/link'
import { itemDisplayName } from '@/shared/lib/itemName'
import { lab, KIND_COLOR, fmt, s, STATUS_COLOR, asRow } from './recipesShared'
import type { Meta, Any } from './recipesShared'
import { num } from '../lib/recipeRules'
import { TypesTable, TypeDrawer } from './RecipeTypes'
import { RecipeDrawer } from './RecipeDrawer'
import { pressRow } from '@/shared/ui/press'

export default function RecipesClient({
  isPlatformAdmin,
  initialCompany,
}: {
  isPlatformAdmin: boolean
  initialCompany?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const flashRef = useRef(flash)
  flashRef.current = flash
  const [company, setCompany] = useState<string>(initialCompany || '')
  const [meta, setMeta] = useState<Meta | null>(null)
  const [tab, setTab] = useState<'recipes' | 'types'>('recipes')
  const [q, setQ] = useState('')
  const [qx, setQx] = useState('')
  const [list, setList] = useState<Any>(asRow({ recipes: [], missing: [], missing_total: 0 }))
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<{ id: number | null; item?: Any } | null>(null)
  const [typeEdit, setTypeEdit] = useState<Any | null>(null)
  const tenant = company || null

  const loadMeta = useCallback(async () => {
    const { data, error } = await bomMeta(supabase, { p_tenant: tenant })
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setMeta(data as Meta)
  }, [supabase, tenant])
  useEffect(() => {
    loadMeta()
  }, [loadMeta])
  useEffect(() => {
    const t = setTimeout(() => setQx(q), 300)
    return () => clearTimeout(t)
  }, [q])

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await recipeList(supabase, { p_tenant: tenant, p_q: qx || null })
    setLoading(false)
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setList((data || { recipes: [], missing: [] }) as Any)
  }, [supabase, tenant, qx])
  useEffect(() => {
    load()
  }, [load])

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

      {noCompany ? (
        <Panel>
          <Empty>PICK AN ORGANIZATION</Empty>
        </Panel>
      ) : tab === 'types' ? (
        <TypesTable meta={meta!} onOpen={t => setTypeEdit(t)} />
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
              {(list.recipes || []).length === 0 ? (
                <Empty>{loading ? 'LOADING…' : 'NO BILLS OF MATERIAL YET'}</Empty>
              ) : (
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
                    {(list.recipes as Any[]).map(r => (
                      <tr
                        key={r.recipe_id}
                        {...pressRow(() => setOpen({ id: r.recipe_id }))}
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
              )}
            </div>
          </Panel>
          {num(list.missing_total) > 0 && (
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
                    onClick={() => setOpen({ id: null, item: m })}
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
