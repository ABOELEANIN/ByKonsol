'use client'
/** WECOM: people in WeChat write to the organization, managers answer here. Set up by the portal administrators in WECOM SETUP. */
import { useState } from 'react'
import { C, Empty, PageHeader, Panel, useToast } from '@/shared/ui/kit'
import { useConversations } from '../hooks/useWecom'
import { ChatView } from './wecom/ChatView'
import { ConversationList } from './wecom/ConversationList'
import { MyLink } from './wecom/MyLink'

export default function WecomClient({ isPlatformAdmin, isManager }: { isPlatformAdmin: boolean; isManager: boolean }) {
  const { flash, node } = useToast()
  const { list, why, reload } = useConversations()
  const [openId, setOpenId] = useState<string | null>(null)
  const open = list?.find(c => c.id === openId)
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%', color: C.text }}>
      {node}
      <PageHeader title="WeCom" sub="Messages with people in WeChat." />
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: 20 }}>
        <div style={{ flex: '1 1 280px', maxWidth: 420 }}>
          <ConversationList
            list={list}
            why={why}
            again={reload}
            openId={openId}
            showOrganization={isPlatformAdmin}
            onOpen={setOpenId}
          />
        </div>
        <div style={{ flex: '3 1 320px', minWidth: 0 }}>
          {open ? (
            <ChatView key={open.id} c={open} reloadList={reload} flash={flash} />
          ) : (
            <Panel>
              <Empty>CHOOSE A CONVERSATION</Empty>
            </Panel>
          )}
        </div>
      </div>
      {(isManager || isPlatformAdmin) && <MyLink />}
    </div>
  )
}
