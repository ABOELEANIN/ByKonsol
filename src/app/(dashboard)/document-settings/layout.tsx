import { FeatureGate } from '@/components/settings/Features'

export default function Layout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="DOC">{children}</FeatureGate>
}
