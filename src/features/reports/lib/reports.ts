// The pages of the Reports section (side menu › REPORTS)
export const REPORT_VIEWS = [
  {
    key: 'overview',
    label: 'OVERVIEW',
    icon: '◈',
    title: 'Shipments overview',
    hint: 'How many shipments, how many are open, how long they take.',
  },
  {
    key: 'shipments',
    label: 'SHIPMENT REGISTER',
    icon: '◧',
    title: 'Shipment register',
    hint: 'Every shipment in the period, with progress and lead time.',
  },
  {
    key: 'steps',
    label: 'STEP PERFORMANCE',
    icon: '⏱',
    title: 'Step performance',
    hint: 'Time taken per step against its SLA, and where work is late.',
  },
  {
    key: 'overdue',
    label: 'OVERDUE NOW',
    icon: '⚠',
    title: 'Overdue now',
    hint: 'Open steps that are past their due time today.',
  },
  {
    key: 'forwarders',
    label: 'FORWARDERS & RATES',
    icon: '⚓',
    title: 'Forwarders and rates',
    hint: 'Quotations received, how often each provider was chosen, and their rates.',
  },
  {
    key: 'tools',
    label: 'TOOL RESULTS',
    icon: '◎',
    title: 'Tool results',
    hint: 'Checks run with the system tools and their verdicts.',
  },
] as const
