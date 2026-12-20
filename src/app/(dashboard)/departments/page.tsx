import { redirect } from 'next/navigation'

// Departments now live on the Organisation page.
export default function DepartmentsPage() {
  redirect('/organisation')
}
