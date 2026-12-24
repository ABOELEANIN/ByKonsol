// Item setup: VARIANTS tab (goods_services.variant_scale, variant_axis, size_pack, size quantities).
import { useState } from 'react'
import { type Any, type P } from './shared'
import { PackDrawer } from './variants/PackDrawer'
import { ScaleDrawer } from './variants/ScaleDrawer'
import { ScaleList } from './variants/ScaleList'
import { SizeQtySection } from './variants/SizeQty'
import { MakeStyle, StyleAxes, StylePicker } from './variants/StyleAxes'
import { StylePacks, VariantLinks } from './variants/StylePacks'
import { useStyle } from './variants/useStyle'

type PartsProps = {
  m: ReturnType<typeof useStyle>
  w: boolean
  scales: Any[]
  base: Pick<P, 'supabase' | 'tenant' | 'flash' | 'meta'>
  onEdit: (pack: Any | null) => void
}
/** The axes, variants, packs and quantities of the chosen style */
function StyleParts({ m, w, scales, base, onEdit }: PartsProps) {
  const { style, now } = m
  if (!now?.d.item?.is_template) return null
  return (
    <>
      <StyleAxes m={m} w={w} scales={scales} />
      <VariantLinks variants={now.packs.variants} />
      <StylePacks packs={now.packs.packs} style={style} w={w} canAdd={now.packs.variants.length > 0} onEdit={onEdit} />
      <SizeQtySection {...base} recipeId={now.recipeId} version={now.version} style={style} />
    </>
  )
}

/** Sizes and colours: the lists, and the axes, variants, packs and quantities of one style */
export function VariantsTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const base = { supabase, tenant, flash }
  const m = useStyle(base)
  const [scaleEdit, setScaleEdit] = useState<Any | null>(null)
  const [packEdit, setPackEdit] = useState<Any | null>(null)
  const w = !!meta.can_write
  const scales = meta.scales || []
  const { now } = m
  const i = now?.d.item
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <ScaleList scales={scales} w={w} onEdit={setScaleEdit} />
      <StylePicker m={m} supabase={supabase} tenant={tenant} />
      {i && !i.is_template && <MakeStyle m={m} w={w} i={i} />}
      <StyleParts m={m} w={w} scales={scales} base={{ ...base, meta }} onEdit={setPackEdit} />

      {scaleEdit && (
        <ScaleDrawer
          {...base}
          meta={meta}
          row={scaleEdit}
          onClose={() => setScaleEdit(null)}
          onSaved={() => {
            setScaleEdit(null)
            reloadMeta()
          }}
        />
      )}
      {packEdit && now && (
        <PackDrawer
          {...base}
          row={packEdit}
          variants={now.packs.variants}
          onClose={() => setPackEdit(null)}
          onSaved={() => {
            setPackEdit(null)
            m.reload()
          }}
        />
      )}
    </div>
  )
}
