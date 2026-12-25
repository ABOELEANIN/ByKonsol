'use client'
import { useInbox } from './useInbox'
import InboxView from './InboxView'

export default function InboxClient({ companyId, kind }: { companyId: string; kind?: 'personal' | 'shared' }) {
  const m = useInbox({ companyId, kind })
  return (
    <div className="byk-edge">
      <InboxView m={m} />
    </div>
  )
}
