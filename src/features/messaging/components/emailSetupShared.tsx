'use client'

import { Badge, C } from '@/shared/ui/kit'
import type { Mailbox } from '../lib/emailSetup'

export function StatusChip({ m }: { m?: Mailbox | null }) {
  if (!m || !m.is_active) return <Badge color={C.faint}>NOT CONNECTED</Badge>
  if (m.sync_status === 'error') return <Badge color={C.red}>SYNC ERROR</Badge>
  if (m.sync_status === 'pending') return <Badge color={C.amber}>FIRST SYNC PENDING</Badge>
  return <Badge color={C.green}>CONNECTED</Badge>
}
