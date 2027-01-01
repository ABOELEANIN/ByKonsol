'use client'
import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { C, Field, Select } from '@/shared/ui/kit'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { PAPERS, type PaperKind } from '../lib/provider'
import { ClaimForm } from './ClaimForm'
import { InvoiceForm } from './InvoiceForm'

type Props = {
  customers: { id: string; name: string }[]
  customer?: string
  job?: string
  back: string
  kind?: PaperKind
}
/** A new invoice or claim request: the customer first, then one of its shipments with its jobs or what was paid for it */
export function NewInvoice({ customers, customer, job, back, kind = 'INVOICE' }: Props) {
  const name = kind === 'CLAIM' ? 'NEW CLAIM REQUEST' : 'NEW INVOICE'
  const Form = kind === 'CLAIM' ? ClaimForm : InvoiceForm
  const router = useRouter()
  const known = customers.some(c => c.id === customer) ? customer! : customers.length === 1 ? customers[0].id : ''
  const [who, setWho] = useState(known)
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1200 }}>
      <Crumbs above={[['/provider', 'SERVICE PROVIDER']]} here={name} color={C.blue} />
      <PageName sub="It stays a draft until you send it">{name}</PageName>
      <div style={{ maxWidth: 420, margin: '18px 0' }}>
        <Field label="CUSTOMER" required>
          <Select
            value={who}
            onChange={setWho}
            placeholder="Choose…"
            options={customers.map(c => ({ value: c.id, label: c.name }))}
          />
        </Field>
      </div>
      {who && (
        <Form
          key={who}
          customer={who}
          job={who === customer ? job : undefined}
          close={() => router.push(back)}
          saved={i => router.push(`${PAPERS[kind].path}/${i.id}`)}
        />
      )}
    </div>
  )
}
