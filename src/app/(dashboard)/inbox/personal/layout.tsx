import { FeatureGate } from '@/features/company/features'

export default function Layout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="MAIL_P">{children}</FeatureGate>
}
