import { useCallback } from 'react'
import { createClient } from '@/infra/supabase/client'
import { C } from '@/shared/ui/kit'
import { Typed, Word } from '@/shared/ui/register'
import { sentBack } from '../../data/sentBack'
import { useRead } from '../../hooks/useRead'

type Back = { kind: string; subject: string; title: string | null; why: string }
const KINDS: Record<string, string> = {
  INVOICE: 'Commercial invoice',
  PACKING: 'Quantities and weights of the packing list',
  TRANSPORT: 'Transport document',
  ACID: 'ACID number',
  UCRD: 'UCRD number',
  HS: 'HS code of the goods',
}

/** What the customs team sent back to Logistics; nothing when all is well */
export function SentBack({ shipmentId }: { shipmentId: string }) {
  const { data } = useRead<Back[]>(useCallback(() => sentBack(createClient(), shipmentId), [shipmentId]))
  if (!data?.length) return null
  return (
    <div role="status" style={{ borderInlineStart: `3px solid ${C.red}`, paddingInlineStart: 12 }}>
      <strong style={{ color: C.red }}>CUSTOMS SENT THIS BACK</strong>
      {data.map(b => (
        <div key={`${b.kind} ${b.subject}`}>
          <Word>{KINDS[b.kind] ?? b.kind}</Word> <Typed>{[b.title, b.why].filter(Boolean).join(' · ')}</Typed>
        </div>
      ))}
    </div>
  )
}
