import { C, Panel, exo } from '@/shared/ui/kit'

export function HowItWorks() {
  return (
    <Panel title="HOW IT WORKS">
      <div style={{ padding: '12px 16px 16px', fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.7 }}>
        <div>
          <b>Alerts</b> show the organization and shipment, e.g. "Example Trading · FIN-0231".
        </div>
        <div>
          <b>DONE</b> marks the step done, with the same rules as in the portal. <b>NEED HELP</b> flags it on the
          shipment.
        </div>
        <div>
          <b>Reply to an alert</b> with a photo, PDF or text and it is filed on that shipment.
        </div>
        <div>
          <b>New message?</b> Include the shipment reference (e.g. FIN-0231) and it is filed there.
        </div>
        <div>
          Only you and your organization's managers see your messages; messages filed on a shipment are visible to your
          organization on that shipment.
        </div>
      </div>
    </Panel>
  )
}
