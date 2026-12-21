import { ToolsClient } from '@/features/admin/tools'

// Portal Super Admin only (see layout.tsx): full control over the system tools catalogue.
export default function AdminToolsPage() {
  return <ToolsClient />
}
