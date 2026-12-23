// Item setup: DETAILS tab (goods_services.goods_services + side tables) and the item files section.
import { type P } from './shared'
import { useDetailsTab } from './useDetailsTab'
import DetailsView from './DetailsView'

export function DetailsTab(props: P & { initialItem?: string }) {
  const m = useDetailsTab(props)
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <DetailsView m={m} />
    </div>
  )
}
