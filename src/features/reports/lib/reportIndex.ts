// Every report of the app in one list: its page, the database function it reads, the rule it is checked by, the file it gives,
// the process tests that prove it (tests/db/process), and who answers for it. tests/unit/reportIndex.test.ts checks that each of
// them exists.

type Rule = 'APART' | 'LINE' | 'LEDGER' | 'COVER' | 'CLAIM' | 'CUSTODY' | 'MASS' | 'COST' | 'BOOKS' | 'RECORD'
type File = 'LIST' | 'BOTH' | 'NONE'
export type Owner = 'CUSTOMS' | 'FINANCE' | 'PRODUCTION' | 'LOGISTICS' | 'ADMIN'
type Line = [
  ...[nr: number, name: string, page: string, tab: string, reads: string],
  ...[rule: Rule, file: File, tests: string, owner: Owner],
]
export type ReportEntry = {
  nr: number
  name: string
  page: string
  tab: string
  reads: string
  rule: Rule
  file: File
  tests: string[]
  owner: Owner
}

export const RULES: Record<Rule, string> = {
  APART: 'Paid, guaranteed, claimed, estimated and open amounts stand apart, one line for each currency',
  LINE: 'Each amount stands on the declaration line it was paid for',
  LEDGER: 'At first, plus what was added, less what was used or paid, is what is left',
  COVER: 'What a guarantee covers is never more than its amount, and each part names its declaration',
  CLAIM: 'Each amount names the declaration line it is asked for, and no line is asked for twice',
  CUSTODY: 'What came in is what was used, moved out, lost or is still there, for each lot',
  MASS: 'Material that went in is what came out as goods, by-products and losses',
  COST: 'The first cost plus every approved change is the cost now, for each lot',
  BOOKS: 'Each amount stands beside the paper of the other side, and what differs is named',
  RECORD: 'Each line opens the record it comes from',
}
export const FILES: Record<File, string> = {
  LIST: 'List as a file',
  BOTH: 'List, and a report to print',
  NONE: 'On the screen only',
}
export const OWNERS: Record<Owner, string> = {
  CUSTOMS: 'Customs',
  FINANCE: 'Finance',
  PRODUCTION: 'Production',
  LOGISTICS: 'Logistics',
  ADMIN: 'Admin',
}

// prettier-ignore
const LINES: Line[] = [
  [1, 'Customs exposure, all regimes', '/customs/control-tower', 'OPEN AMOUNTS', 'fn_tower_home', 'APART', 'BOTH', '53', 'CUSTOMS'],
  [2, 'Duty paid', '/customs/claims', 'PAID DUTY', 'fn_rcv_lines', 'LINE', 'LIST', '29', 'CUSTOMS'],
  [3, 'VAT paid', '/customs/obligations', 'WHAT IS OWED', 'fn_obl_home', 'LEDGER', 'LIST', '50', 'CUSTOMS'],
  [4, 'Duty under guarantee', '/customs/obligations', 'GUARANTEE COVER', 'fn_obl_home', 'COVER', 'LIST', '50 57', 'CUSTOMS'],
  [5, 'VAT under guarantee', '/customs/obligations', 'WHAT IS OWED', 'fn_obl_home', 'COVER', 'LIST', '50 57', 'CUSTOMS'],
  [6, 'Guarantees: what is free and when they end', '/customs/claims', 'GUARANTEES', 'fn_rcv_home', 'COVER', 'LIST', '29 57', 'FINANCE'],
  [7, 'Open customs obligations', '/customs/obligations', 'WHAT IS OWED', 'fn_obl_home', 'LEDGER', 'LIST', '50', 'CUSTOMS'],
  [8, 'Drawback that can be claimed', '/customs/claims', 'PAID DUTY', 'fn_rcv_lines', 'LINE', 'LIST', '29 34', 'CUSTOMS'],
  [9, 'Drawback sent, approved and received', '/customs/claims', 'REPORTS', 'fn_rcv_home', 'CLAIM', 'BOTH', '29 38_reports', 'FINANCE'],
  [10, 'Temporary admission by age', '/customs/claims', 'REPORTS', 'fn_tad_report', 'CUSTODY', 'BOTH', '38_reports', 'CUSTOMS'],
  [11, 'Temporary release by age', '/customs/claims', 'MACHINERY', 'fn_tad_machines', 'CUSTODY', 'LIST', '42 75', 'CUSTOMS'],
  [12, 'Free zone: goods in custody', '/customs/zones', 'PERIODS', 'fn_zone_period_lines', 'CUSTODY', 'LIST', '30', 'CUSTOMS'],
  [13, 'Economic zone: goods in custody', '/customs/economic-zones', 'PERIODS', 'fn_ez_period_lines', 'CUSTODY', 'LIST', '30', 'CUSTOMS'],
  [14, 'Yearly difference between used and accepted', '/customs/yearly', 'YEARLY REPORT', 'fn_fyr_report', 'MASS', 'BOTH', '51 58 59', 'PRODUCTION'],
  [15, 'Our consumption against that of the authority', '/customs/ica', 'COMPARISON', 'fn_ica_compare', 'MASS', 'BOTH', '48_industrial', 'PRODUCTION'],
  [16, 'Yield and losses of production', '/customs/ica', 'MASS BALANCE', 'fn_ica_balance', 'MASS', 'BOTH', '48_industrial', 'PRODUCTION'],
  [17, 'Import approvals in use', '/customs/ida', 'APPROVALS IN USE', 'fn_ida_home', 'LEDGER', 'LIST', '49_industrial', 'PRODUCTION'],
  [18, 'Industrial licences and their last days', '/customs/ida', 'LICENCES AND REGISTERS', 'fn_ida_home', 'RECORD', 'LIST', '49_industrial', 'PRODUCTION'],
  [19, 'Local content of products', '/customs/ida', 'LOCAL CONTENT', 'fn_ida_home', 'RECORD', 'LIST', '49_industrial', 'PRODUCTION'],
  [20, 'Qualified industrial zones', '/customs/qiz', 'PERIODS', 'fn_qiz_home', 'RECORD', 'LIST', '33', 'CUSTOMS'],
  [21, 'Proofs of origin and their last days', '/customs/origin', 'PROOFS', 'fn_coo_home', 'RECORD', 'LIST', '31', 'CUSTOMS'],
  [22, 'Export support that can be claimed', '/customs/claims', 'EXPORT MONEY & EXPECTED SUPPORT', 'fn_edf_forecast', 'CLAIM', 'LIST', '29 57', 'FINANCE'],
  [23, 'Export support still to receive, by age', '/customs/claims', 'REPORTS', 'fn_rcv_home', 'CLAIM', 'BOTH', '57', 'FINANCE'],
  [24, 'Landed cost at first and after changes', '/customs/cost-adjustments', 'ADJUSTMENTS', 'fn_lca_home', 'COST', 'BOTH', '52 60', 'FINANCE'],
  [25, 'Additional monthly charge', '/customs/settlements', 'SETTLEMENTS', 'fn_stl_home', 'LEDGER', 'LIST', '51 55', 'CUSTOMS'],
  [26, 'VAT on the monthly charge', '/customs/settlements', 'SETTLEMENTS', 'fn_stl_home', 'LEDGER', 'LIST', '51 55', 'FINANCE'],
  [27, 'Finance adjustments beside the books', '/customs/books', 'AMOUNTS AND THE BOOKS', 'fn_books_home', 'BOOKS', 'LIST', '57 76', 'FINANCE'],
  [28, 'Settlements by age', '/customs/settlements', 'SETTLEMENTS', 'fn_stl_home', 'LEDGER', 'LIST', '51', 'CUSTOMS'],
  [29, 'What keeps a fiscal year open', '/customs/yearly', 'YEARLY REPORT', 'fn_fyr_home', 'RECORD', 'BOTH', '51 58', 'FINANCE'],
  [30, 'Proof behind the legal rules', '/customs/claims', 'LEGAL SOURCES', 'fn_rcv_home', 'RECORD', 'BOTH', '71 79', 'ADMIN'],
  [31, 'Gaps and mistakes in the data', '/customs', 'DIFFERENCES', 'fn_declaration_differences', 'RECORD', 'LIST', '73 78', 'CUSTOMS'],
  [32, 'Approvals that wait', '/approvals', 'WAITS FOR A SECOND PERSON', 'fn_approvals', 'RECORD', 'LIST', '61_contracts 67', 'LOGISTICS'],
  [33, 'Late shipments and shipments with a problem', '/reports/overdue', 'OVERDUE NOW', 'fn_reports', 'RECORD', 'LIST', '22', 'LOGISTICS'],
  [34, 'Bills against contracts and tariffs', '/customs/landed-cost', 'BILLS', 'fn_bills', 'BOOKS', 'LIST', '61_contracts', 'FINANCE'],
  [35, 'Health and speed of the app', '/admin/engineering-health', 'ENGINEERING HEALTH', 'fn_engineering_health', 'RECORD', 'NONE', '18_engineering', 'ADMIN'],
  [36, 'Key figures of customs', '/customs/control-tower', 'KEY FIGURES', 'fn_key_figures', 'APART', 'NONE', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [37, 'Daily import report', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [38, 'Daily export report', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [39, 'Open shipments by age', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'LOGISTICS'],
  [40, 'Clearance time by customs office', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [41, 'Clearance time by customs broker', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [42, 'Open inspections by age', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [43, 'Missing documents', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'LOGISTICS'],
  [44, 'ACID and UCR numbers', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'LOGISTICS'],
  [45, 'Duties by item', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'LINE', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'FINANCE'],
  [46, 'Duties by HS code', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'LINE', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'FINANCE'],
  [47, 'Open duties by regime', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'APART', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [48, 'Foreign components in economic zones', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'CUSTODY', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [49, 'Use of trade agreements', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'LINE', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [50, 'Open disputes with customs', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
  [51, 'Findings of checks after clearance', '/customs/reports', 'CUSTOMS REPORTS', 'fn_customs_report', 'RECORD', 'BOTH', '89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard', 'CUSTOMS'],
]
export const REPORTS: ReportEntry[] = LINES.map(([nr, name, page, tab, reads, rule, file, tests, owner]) => ({
  ...{ nr, name, page, tab, reads, rule, file, tests: tests.split(' '), owner },
}))
