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

/** Sizes and colours: the lists, and the axes, variants, packs and quantities of one style */
export function VariantsTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const base = { supabase, tenant, flash }
  const m = useStyle(base)
  const [scaleEdit, setScaleEdit] = useState<Any | null>(null)
  const [packEdit, setPackEdit] = useState<Any | null>(null)
  const w = !!meta.can_write
  const scales = meta.scales || []
  const { style, now } = m
  const i = now?.d.item
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <ScaleList scales={scales} w={w} onEdit={setScaleEdit} />
      <StylePicker m={m} supabase={supabase} tenant={tenant} />
      {i && !i.is_template && <MakeStyle m={m} w={w} i={i} />}
      {now && i?.is_template && (
        <>
          <StyleAxes m={m} w={w} scales={scales} />
          <VariantLinks variants={now.packs.variants} />
          <StylePacks
            packs={now.packs.packs}
            style={style}
            w={w}
            canAdd={now.packs.variants.length > 0}
            onEdit={setPackEdit}
          />
          <SizeQtySection {...base} meta={meta} recipeId={now.recipeId} version={now.version} style={style} />
        </>
      )}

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
