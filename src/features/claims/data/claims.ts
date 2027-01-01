// Database calls for customs guarantees, duty paid, drawback and export support claims, and the legal sources (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_rcv_home: guarantees, claims, deadlines, money per currency and legal sources of the organization. */
export const claimsHome = (db: Db) => db.rpc('fn_rcv_home')

/** public.fn_rcv_lines: declaration lines to choose from. PAY = duty paid, DRW = duty back, FNL = refused goods of home use, EDF = exports. */
export const claimLines = (db: Db, kind: 'PAY' | 'DRW' | 'FNL' | 'EDF') => db.rpc('fn_rcv_lines', { p_kind: kind })

export const saveGuarantee = (db: Db, p: Json) => db.rpc('fn_rcv_guarantee_save', { p })
export const saveGuaranteeMove = (db: Db, p: Json) => db.rpc('fn_rcv_guarantee_move_save', { p })
export const guaranteeStep = (db: Db, p: Json) => db.rpc('fn_rcv_guarantee_step', { p })
export const saveClaim = (db: Db, p: Json) => db.rpc('fn_rcv_claim_save', { p })
export const saveClaimStep = (db: Db, p: Json) => db.rpc('fn_rcv_claim_event_save', { p })
export const savePayment = (db: Db, p: Json) => db.rpc('fn_rcv_payment_save', { p })
export const saveTwoPeople = (db: Db, on: boolean) => db.rpc('fn_rcv_setting_save', { p_two_people: on })
export const saveNoticeDays = (db: Db, days: number[]) => db.rpc('fn_last_day_setting_save', { p_days: days })
export const saveProgramme = (db: Db, p: Json) => db.rpc('fn_programme_save', { p })
/** public.fn_trademark_save: a registered trademark of the organization (table cst.trademark) */
export const saveTrademark = (db: Db, p: Json) => db.rpc('fn_trademark_save', { p })
/** public.fn_trademark_rates_save: what a trademark adds, by the day of the export (table cst.trademark_rate) */
export const saveTrademarkRates = (db: Db, p: Json) => db.rpc('fn_trademark_rates_save', { p })
export const saveGap = (db: Db, p: Json) => db.rpc('fn_evidence_gap_save', { p })
/** public.fn_reg_check_save: a source was opened again, and what it says now (table cst.reg_check) */
export const saveReading = (db: Db, p: Json) => db.rpc('fn_reg_check_save', { p })
export const saveSource = (db: Db, p: Json) => db.rpc('fn_reg_source_save', { p })

/** public.fn_edf_forecast: the exports with the money that came in, and what the programmes of the list could bring */
export const exportMoney = (db: Db) => db.rpc('fn_edf_forecast')
export const saveReceipt = (db: Db, p: Json) => db.rpc('fn_export_receipt_save', { p })

/** public.fn_rcv_returns: goods that were exported again unchanged, and the lots and export lines to choose from */
export const returnsHome = (db: Db) => db.rpc('fn_rcv_returns')
export const saveReturn = (db: Db, p: Json) => db.rpc('fn_rcv_return_save', { p })
export const undoReturn = (db: Db, id: number, note: string) => db.rpc('fn_rcv_return_undo', { p_id: id, p_note: note })

/** The proof that goods which were exported again left the country */
export const saveDeparture = (db: Db, id: number, day: string, ref: string) =>
  db.rpc('fn_rcv_departure_save', { p_id: id, p_day: day, p_ref: ref })

/** public.fn_rcv_rejections: goods refused for their quality, and the lots that can still be refused */
export const rejectionsHome = (db: Db) => db.rpc('fn_rcv_rejections')
export const saveRejection = (db: Db, p: Json) => db.rpc('fn_rcv_rejection_save', { p })
/** public.fn_fnl_rules: how much of the duty comes back for refused goods, and how soon they have to leave */
export const refundRules = (db: Db) => db.rpc('fn_fnl_rules')
export const saveRefundRule = (db: Db, p: Json) => db.rpc('fn_fnl_rule_save', { p })
/** What the supplier gave back and the like; with reverses_id it takes one back */
export const saveSettlement = (db: Db, p: Json) => db.rpc('fn_rcv_settlement_save', { p })

/** public.fn_rcv_extensions: extra months that were approved for a lot, and the lots whose period can be longer */
export const extensionsHome = (db: Db) => db.rpc('fn_rcv_extensions')
export const saveExtension = (db: Db, p: Json) => db.rpc('fn_rcv_extension_save', { p })
export const undoExtension = (db: Db, id: number, note: string) =>
  db.rpc('fn_rcv_extension_undo', { p_id: id, p_note: note })

/** public.fn_tad_machines: machinery released temporarily, its charge, its payments, and the import lines to choose from */
export const machinesHome = (db: Db) => db.rpc('fn_tad_machines')
export const saveMachine = (db: Db, p: Json) => db.rpc('fn_tad_machine_save', { p })
export const saveLongerStay = (db: Db, p: Json) => db.rpc('fn_tad_extension_save', { p })
export const undoLongerStay = (db: Db, id: number, note: string) =>
  db.rpc('fn_tad_extension_undo', { p_id: id, p_note: note })
/** public.fn_tad_machine_move: moved, counted, missing or found again; what is written down stays. */
export const saveMachineMove = (db: Db, p: Json) => db.rpc('fn_tad_machine_move', { p })
export const removeMachine = (db: Db, id: string, note: string) =>
  db.rpc('fn_tad_machine_remove', { p_id: id, p_note: note })
export const saveCharge = (db: Db, p: Json) => db.rpc('fn_tad_payment_save', { p })
export const undoCharge = (db: Db, id: number, note: string) =>
  db.rpc('fn_tad_payment_undo', { p_id: id, p_note: note })

// The files of the papers: storage bucket documents, <organization>/claims/<claim>/...
const bucket = (db: Db) => db.storage.from('documents')
export const sendPaper = (db: Db, path: string, file: File) =>
  bucket(db).upload(path, file, { contentType: file.type || undefined })
/** A link to the file that works for 5 minutes */
export const paperUrl = (db: Db, path: string) => bucket(db).createSignedUrl(path, 300)
export const deletePaperFile = (db: Db, path: string) => bucket(db).remove([path])
export const savePaper = (db: Db, p: Json) => db.rpc('fn_rcv_file_save', { p })
export const removePaper = (db: Db, id: number, note: string) =>
  db.rpc('fn_rcv_file_remove', { p_id: id, p_note: note })

/** public.fn_tad_report: temporary admission between two days, with its duty and guarantees */
export const tadReport = (db: Db, from: string, to: string) => db.rpc('fn_tad_report', { p_from: from, p_to: to })

/** public.fn_pair_home: which regimes and claims go together, and every export that is used more than once. */
export const pairHome = (db: Db) => db.rpc('fn_pair_home')
export const savePair = (db: Db, p: Json) => db.rpc('fn_pair_save', { p })

/** public.fn_drawback_rights: paid drawback lines with what is proven, claimed, received and left (table cst.drawback_entitlement) */
export const drawbackRights = (db: Db) => db.rpc('fn_drawback_rights')
export const saveDrawbackRight = (db: Db, p: Json) => db.rpc('fn_drawback_right_save', { p })

/** public.fn_tad_home: import lines under temporary admission, settlement applications (cst.tad_application) and goods with a subcontractor (cst.subcontract_move) */
export const settlementHome = (db: Db) => db.rpc('fn_tad_home')
export const saveApplication = (db: Db, p: Json) => db.rpc('fn_tad_apply', { p })
export const applicationStep = (db: Db, p: Json) => db.rpc('fn_tad_step', { p })
export const saveSubcontract = (db: Db, p: Json) => db.rpc('fn_tad_subcontract', { p })
