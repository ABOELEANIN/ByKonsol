import { createClient } from '@/infra/supabase/server'
import { linesOf, NewRequest, type StartChoices } from '@/features/shipments/new'
import { startChoices } from '@/features/shipments/pages'
import { needed, recordOf } from '@/shared/lib/answers'
import { Sign } from '@/shared/ui/Sign'

type Search = { kind?: string; lines?: string | string[]; return?: string }

export default async function NewShipmentPage(props: { searchParams: Promise<Search> }) {
  const asked = await props.searchParams
  const choices = recordOf<StartChoices>(needed(await startChoices(await createClient())))

  return (
    <div style={{ padding: '28px 32px' }}>
      <div style={{ marginBottom: 24 }}>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 20,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
          }}
        >
          THE TRIGGER
        </div>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 13,
            color: 'var(--byk-dim)',
            marginTop: 4,
            letterSpacing: '0.03em',
          }}
        >
          <Sign name="shipping-request" size={26} /> <span>STEP 1 · NEW SHIPPING REQUEST</span>
        </div>
      </div>
      <div
        style={{
          height: 1,
          background: 'linear-gradient(90deg,#129AF1,#4754E8,#8844F5)',
          marginBottom: 24,
          opacity: 0.4,
        }}
      />
      <NewRequest
        returns={asked.return}
        choices={choices}
        start={{ kind: asked.kind === 'PO' ? 'PO' : 'SO', lines: linesOf(asked.lines) }}
      />
    </div>
  )
}
