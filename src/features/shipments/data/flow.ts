// Database calls for the running process (workflow) panel of a shipment.
import type { RpcName } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.shipments: the shipment's process run state. */
export const getRun = (db: Db, shipmentId: string) =>
  db
    .from('shipments')
    .select('flow_status,flow_error,flow_version,trigger_type,started_at,completed_at,template_id,created_at')
    .eq('id', shipmentId)
    .maybeSingle()

/** public.workflow_nodes: the nodes of the process version the shipment runs. */
export const listNodes = (db: Db, templateId: string, version: number) =>
  db.from('workflow_nodes').select('id,kind,label,step_id').eq('template_id', templateId).eq('version', version)

/** public.shipment_flow: where the shipment is in each node. */
export const listFlow = (db: Db, shipmentId: string) =>
  db
    .from('shipment_flow')
    .select('node_id,status,outcome,entered_at,done_at,wait_until,attempts,last_error,seq,data')
    .eq('shipment_id', shipmentId)
    .order('seq')

/** public.workflow_events: the latest 300 process events of the shipment. */
export const listEvents = (db: Db, shipmentId: string) =>
  db
    .from('workflow_events')
    .select('id,node_id,kind,actor,detail,at')
    .eq('shipment_id', shipmentId)
    .order('id', { ascending: false })
    .limit(300)

/** public.steps: step names. */
export const stepNames = (db: Db, ids: string[]) => db.from('steps').select('id,name').in('id', ids)

/** public.users: people's names. */
export const userNames = (db: Db, ids: string[]) => db.from('users').select('id,full_name').in('id', ids)

/** One of the process control functions (retry, skip, cancel…) chosen by the panel's buttons. */
export const runFlowAction = (db: Db, fn: RpcName, args: Record<string, unknown>) => db.rpc(fn, args as never)
