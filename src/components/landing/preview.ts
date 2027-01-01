// The words, colours and sample figures of the V6 preview on the start page, and the texts they took the place of.
export const preview = {
  label: 'V6 · Expected features',
  title: 'From customs filing to landed cost',
  sub: 'Explore 12 planned modules for customs, industrial approvals, origin, export support and landed cost. Open a module to see an example.',
  link: 'Explore the V6 preview',
  topic: 'V6 customs and finance preview',
  platform:
    'V6 is expected to connect customs declarations, industrial approvals, origin evidence and export claims with item-level landed cost.',
  finder: 'Find a module',
  placeholder: 'Try FNL, ICA or drawback',
  empty: 'No matches. Try another name or clear the search.',
  items: [
    {
      id: 'v6-fnl',
      code: 'FNL',
      name: 'Permanent Import / Final Release',
      color: '#2DD4BF',
      example:
        'Follow permanent imports through duty payment and release. In this example, only a formal quality rejection followed by re-export opens a recovery review. Ordinary drawback is separate.',
    },
    {
      id: 'z2',
      code: 'DRW',
      name: 'Drawback Management',
      color: '#60A5FA',
      example:
        'Trace duty paid on drawback imports to the inputs used in exported goods. Keep the claim separate from final importation.',
    },
    {
      id: 'z1',
      code: 'TAD',
      name: 'Temporary Admission Management',
      color: '#FBBF24',
      example:
        'Match admitted materials to production and re-export records. Flag unmatched quantities for review before settlement.',
    },
    {
      id: 'z3',
      code: 'FZN',
      name: 'Free Zone Management',
      color: '#34D399',
      example:
        'Track free zone receipts, transfers and releases. Compare physical stock with the customs custody balance.',
    },
    {
      id: 'z4',
      code: 'EZN',
      name: 'Economic Zone Management',
      color: '#C084FC',
      example:
        'Reconcile foreign inputs, production and local releases in the economic zone. Trace settlement differences back to each declaration line.',
    },
    {
      id: 'z9',
      code: 'TMP',
      name: 'Temporary Release Management',
      color: '#A3E635',
      example: 'Follow temporarily imported equipment by entry date, return deadline and re-export evidence.',
    },
    {
      id: 'v6-ida',
      code: 'IDA',
      name: 'Industrial Development Authority',
      color: '#7DD3FC',
      example:
        'Connect factory licences, industrial registration and production capacity to input approvals and local content certificates.',
    },
    {
      id: 'v6-ica',
      code: 'ICA',
      name: 'Industrial Control Authority',
      color: '#C4B5FD',
      example:
        'Compare approved bills of materials with actual consumption, yield, waste and scrap. Keep the inspection record with the reconciliation.',
    },
    {
      id: 'z6',
      code: 'QIZ',
      name: 'Qualifying Industrial Zone Management',
      color: '#2DD4BF',
      example: 'Compare supplier evidence and qualifying inputs with exports for each reporting period.',
    },
    {
      id: 'z8',
      code: 'COO',
      name: 'Certificate of Origin Management',
      color: '#F472B6',
      example: 'Organize supplier declarations and product origin evidence by trade agreement and shipment.',
    },
    {
      id: 'z5',
      code: 'EDF',
      name: 'Export Development Fund Management',
      color: '#FB7185',
      example:
        'Track an export support claim from application through collection and reconcile the balance with Finance.',
    },
    {
      id: 'z7',
      code: 'LCM',
      name: 'Landed Cost Management',
      color: '#F59E0B',
      example:
        'Trace freight, duty and adjustments to each item on the original import declaration. Compare landed cost before and after settlement.',
    },
  ],
  demo: {
    kicker: 'V6 preview · Sample data',
    title: 'Which ports belong on the declaration?',
    intro: 'Switch direction to see the two required fields in the proposed filing workflow.',
    flows: [
      { name: 'Import', code: 'POD', label: 'Port of discharge', place: 'Alexandria' },
      { name: 'Export', code: 'POL', label: 'Port of loading', place: 'Port Said' },
    ],
    filing: ['POF', 'Port of filing', 'Cairo Dry Port'],
    report: 'What changes when a settlement is due?',
    doc: 'EZN · Import Customs Declaration ICD-2841 · 01 Jan 2026',
    period: 'Months from the original ICD date',
    months: [1, 3, 6],
    dates: ['01 Feb 2026', '01 Apr 2026', '01 Jul 2026'],
    asof: 'Settlement date',
    total: 'Additional amount',
    finance: 'Finance · Landed cost by item line',
    columns: ['Item', 'Before', 'Duty due', 'Charge', 'VAT on charge', 'After'],
    rows: [
      { id: 'A-01', before: 120000, duty: 10000 },
      { id: 'B-02', before: 80000, duty: 5000 },
    ],
    currency: 'EGP',
    rate: 0.015,
    vat: 0.14,
    note: 'Illustrative policy only. Each month adds 1.5% of duty due. The example applies 14% VAT to that charge and shows it separately. The starting amount excludes the duty due. All amounts are in EGP.',
    sum: 'Total',
    heading: 'Explore the planned modules',
  },
  previous: {
    label: 'Special Zones',
    title: 'Customs and trade programs',
    sub: 'Search by program name or code. Open a program to see an example of the records your team can track.',
    items: [
      { code: 'LCM', example: 'Compare goods value, freight, duty and handling charges across shipments.' },
      {
        code: 'EDF',
        example: 'Follow an export subsidy claim from submission to payment and flag outstanding balances.',
      },
      { code: 'QIZ', example: 'Group supplier documents and export records by reporting period for a QIZ review.' },
      {
        code: 'COO',
        example: 'Connect origin evidence and supplier declarations to the relevant product and shipment.',
      },
      { code: 'DRW', example: 'Match import duty payments to exported quantities and follow the refund balance.' },
      {
        code: 'TAD',
        example: 'Compare admitted materials with consumption and re-export records to identify open quantities.',
      },
      { code: 'FZN', example: 'Reconcile goods entering and leaving the free zone against the custody balance.' },
      { code: 'EZN', example: 'Track receipts, production inputs and releases by economic zone declaration.' },
      { code: 'TMP', example: 'Track each item’s entry reference, return date and re-export evidence.' },
    ],
    feature:
      'Automated HS code lookup, duty calculation, ACID and declarations, landed cost. Customs is the base: switch on LCM, EDF, QIZ, COO, DRW, TAD, FZN, EZN and TMP on top of it.',
  },
}
