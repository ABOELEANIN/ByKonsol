'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { C, Field, Select } from '@/shared/ui/kit'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { InvoiceForm } from './InvoiceForm'

type Props = { customers: { id: string; name: string }[]; customer?: string; job?: string; back: string }
/** A new invoice: the customer first, then its jobs */
export function NewInvoice({ customers, customer, job, back }: Props) {
  const router = useRouter()
  const known = customers.some(c => c.id === customer) ? customer! : customers.length === 1 ? customers[0].id : ''
  const [who, setWho] = useState(known)
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1200 }}>
      <Crumbs above={[['/provider', 'SERVICE PROVIDER']]} here="NEW INVOICE" color={C.blue} />
      <PageName sub="It stays a draft until you send it">NEW INVOICE</PageName>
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
        <InvoiceForm
          key={who}
          customer={who}
          job={who === customer ? job : undefined}
          close={() => router.push(back)}
          saved={i => router.push(`/provider/invoices/${i.id}`)}
        />
      )}
    </div>
  )
}
