import type { Category } from '@/shared/lib/transport'
import { Segments } from './Segments'

type CategoriesProps = { list: Category[]; value: string; set: (code: string) => void }
/** The buttons that filter a list by master category of transport: the codes, with the name as their hint */
export const Categories = ({ list, value, set }: CategoriesProps) => (
  <Segments
    label="Master category"
    shown
    value={value}
    set={set}
    choices={[['', 'All'], ...list.map(c => [c.code, c.code, c.name] as const)]}
  />
)
