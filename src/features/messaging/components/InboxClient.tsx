'use client'
import { useInbox, type InboxIn } from './useInbox'
import InboxView from './InboxView'

export default function InboxClient(props: InboxIn) {
  const m = useInbox(props)
  return (
    <div className="byk-edge">
      <InboxView m={m} />
    </div>
  )
}
