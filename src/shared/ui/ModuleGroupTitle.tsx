import type { ModuleGroup } from '@/shared/lib/moduleGroups'
import { C, mono } from './kit'

/** The line above the modules of a group: its code and its title */
export const ModuleGroupTitle = ({ group }: { group: ModuleGroup }) => (
  <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '2px 0 12px' }}>
    <span translate="no" style={{ fontFamily: mono, fontSize: 11, fontWeight: 600, color: C.red }}>
      {group.code}
    </span>
    <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, fontWeight: 600, color: 'var(--byk-text)' }}>
      {group.title}
    </span>
  </div>
)
