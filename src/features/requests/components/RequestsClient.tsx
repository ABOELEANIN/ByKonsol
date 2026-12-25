'use client'
import { Btn, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { useRequests } from '../hooks/useRequests'
import { requestForm } from '../lib/requests'
import { OrderWindow } from './OrderWindow'
import { RequestList } from './RequestList'
import { RequestWindow } from './RequestWindow'

/** PURCHASE REQUESTS: ask for goods, get them approved, and make orders of them */
export function RequestsClient() {
  const { flash, node } = useToast()
  const m = useRequests(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="OPERATIONS"
        title="PURCHASE REQUESTS"
        sub="Ask for goods or services. A manager approves, and Purchasing makes the orders. Never more is ordered than was approved."
        right={
          <Btn disabled={!home} onClick={() => m.request.open(requestForm())}>
            + NEW REQUEST
          </Btn>
        }
      />
      {home ? (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <RequestList m={{ ...m, home }} />
          <RequestWindow m={{ ...m, home }} />
          <OrderWindow m={{ ...m, home }} />
        </>
      ) : (
        <Waiting why={m.why} again={m.load} />
      )}
      {node}
    </div>
  )
}
