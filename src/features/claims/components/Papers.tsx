import { PaperList } from '@/shared/ui/PaperList'
import type { Claims } from '../hooks/useClaims'
import type { Claim } from '../lib/claims'
import { PAPER_KINDS } from '../lib/papers'

/** The papers that the claim stands on */
export const Papers = ({ c, m }: { c: Claim; m: Claims }) => (
  <PaperList
    papers={c.files}
    kinds={PAPER_KINDS}
    label="Paper of the claim"
    empty="No papers yet. Keep the declarations, receipts and letters of the claim here."
    closed={c.status === 'CANCELLED'}
    work={{
      busy: m.busy,
      add: (kind, file) => m.addPaper(c, kind, file),
      open: m.openPaper,
      remove: m.removePaper,
    }}
  />
)
