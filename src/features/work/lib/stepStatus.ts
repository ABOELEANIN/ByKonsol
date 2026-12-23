/** What is said after the status of a step was changed, or its question answered. */
export function statusText(status: string, outcome: 'YES' | 'NO' | undefined, isApproval: boolean): string {
  if (!outcome) return status === 'COMPLETED' ? 'Step marked completed' : 'Status updated'
  const answer = isApproval ? (outcome === 'YES' ? 'Approved' : 'Rejected') : `Answered ${outcome}`
  return `${answer}; the workflow moves on`
}
