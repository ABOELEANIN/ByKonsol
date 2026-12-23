import { Badge, C, Panel, exo, mono } from '@/shared/ui/kit'
import type { WaStatus } from '../../lib/waScreen'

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

/** What the portal still needs for its own number (Portal Super Admin only) */
export function NumberSetup({ status, setup }: { status: WaStatus; setup: Record<string, boolean> }) {
  return (
    <Panel title="BYKONSOL NUMBER · SETUP">
      <div style={{ padding: '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          Vercel environment variables (values are never shown here):
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {Object.entries(setup).map(([k, ok]) => (
            <Badge key={k} color={ok ? C.green : C.red}>
              {ok ? '✓' : '✗'} {k}
            </Badge>
          ))}
        </div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          Webhook URL for Meta: <span style={{ fontFamily: mono, color: C.text }}>{status.webhook}</span> · subscribe to{' '}
          <b>messages</b>.
        </div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          Message templates to submit in WhatsApp Manager (category Utility, language English):
          <span style={{ fontFamily: mono, color: C.text }}> byk_step_ready</span> (4 variables, quick replies Done /
          Need help),
          <span style={{ fontFamily: mono, color: C.text }}> byk_notice</span> (3 variables),
          <span style={{ fontFamily: mono, color: C.text }}> byk_milestone</span> (3 variables).
        </div>
      </div>
    </Panel>
  )
}
