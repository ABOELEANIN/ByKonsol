// How the functional scorecard counts. Kept apart from the pages, so that tests/unit/functionalScorecard.test.ts can prove it.
// Every criterion stays in the denominator, whatever its status: what is open, blocked or only looked at earns nothing.
export const POINTS = {
  pass: 1,
  partial: 0.5,
  fail: 0,
  unverified: 0,
  inspected: 0,
  notRun: 0,
  blocked: 0,
  notApplicable: 0,
}
export const NAMES = {
  pass: 'VERIFIED PASS',
  partial: 'PARTIALLY IMPLEMENTED',
  fail: 'VERIFIED FAIL',
  unverified: 'EXTERNAL VERIFICATION REQUIRED',
  inspected: 'STATICALLY INSPECTED',
  notRun: 'IMPLEMENTED BUT NOT EXECUTED',
  blocked: 'BLOCKED',
  notApplicable: 'NOT APPLICABLE WITH DOCUMENTED JUSTIFICATION',
}
export const SCENARIOS = 33
export const ACCEPTANCE = 100

export const sum = (list, f) => list.reduce((n, x) => n + f(x), 0)

/** Current formula: of a list of criteria, the part that is earned, 0 to 1. Every criterion counts equally. */
export const weighted = list => (list.length ? sum(list, c => POINTS[c.status]) / list.length : 0)

/** Formula of the programmes V6.0 to V7.1, kept to compare: a criterion that came later (since) can only lower a share */
export const capped = list => {
  const first = list.filter(c => !c.since)
  return first.length ? Math.min(weighted(first), weighted(list)) : weighted(list)
}

/** Points of all areas or dimensions together, by the formula that is given */
export const pointsOf = (areas, formula, wanted = () => true) =>
  sum(areas, a => a.weight * formula(a.criteria.filter(wanted)))

/** Checks that are named as a proof and are not in their file */
export const missingProofs = (name, proofs, wordsOf) =>
  proofs.length
    ? proofs.filter(p => !wordsOf(p.file).includes(p.check)).map(p => `${name}: "${p.check}" is not in ${p.file}`)
    : [`${name}: no check`]

/** Ready only when no gate is open and nothing is left that did not pass; an average never opens a gate */
export const isReady = (gates, criteria) =>
  gates.length > 0 && gates.every(g => g.state === 'met' && g.evidence) && criteria.every(c => c.status === 'pass')

/** How many criteria have which status */
export const countsOf = list =>
  Object.fromEntries(Object.keys(NAMES).map(status => [status, list.filter(c => c.status === status).length]))
