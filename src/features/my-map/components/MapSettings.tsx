'use client'
// Settings > MY MAP SETTINGS: how My MAP opens in this browser. The buttons on the map change the same two choices.
import type { CSSProperties } from 'react'
import { useT } from '@/infra/i18n/client'
import { Switch } from '@/shared/ui/kit'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { FLOW_KEY, NIGHT_KEY, useRemembered } from '../lib/remembered'

const text: CSSProperties = { fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-text)' }

function Choice({ storedAs, label, help }: { storedAs: string; label: string; help: string }) {
  const t = useT()
  const [on, toggle] = useRemembered(storedAs)
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 20px' }}>
      <Switch on={on} onClick={toggle} label={t(label)} />
      <span style={text}>
        {t(label)}
        <span style={{ display: 'block', fontSize: 12, color: 'var(--byk-dim)' }}>{t(help)}</span>
      </span>
    </div>
  )
}

export default function MapSettings() {
  return (
    <SettingsCard id="my-map" icon="my-map" title="MY MAP SETTINGS">
      <Choice
        storedAs={NIGHT_KEY}
        label="DAY AND NIGHT"
        help="Shows on the globe where it is day and where it is night."
      />
      <Choice storedAs={FLOW_KEY} label="ROUTES" help="Shows the routes of the ships, planes and trucks." />
    </SettingsCard>
  )
}
