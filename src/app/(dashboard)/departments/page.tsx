import { redirect } from '@/infra/http/open'

// Departments now live on the Organisation page.
export default function DepartmentsPage() {
  redirect('/organisation')
}
