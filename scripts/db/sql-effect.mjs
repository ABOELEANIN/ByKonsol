// What a piece of SQL does to data. Used by apply-live.mjs and run-sql.mjs.
// It goes by the words in the SQL: a function that deletes when it is called is not noticed.

// What runs when the file is applied: without comments and without the bodies of functions, with or without DO blocks.
function runsNow(sql, withDo) {
  const parts = /'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\/|\$(\w*)\$[\s\S]*?\$\1\$/g
  return sql.replace(parts, (part, _tag, at) => {
    if (part[0] === "'") return withDo ? part : "''"
    const block = part[0] === '$' && /\bdo(\s+language\s+\w+)?\s*$/i.test(sql.slice(0, at))
    return withDo && block ? part.replace(/--[^\n]*/g, ' ') : ' '
  })
}
// "drop" of these takes no data with it
const NO_DATA =
  'function|procedure|routine|aggregate|trigger|event\\s+trigger|policy|index|view|constraint|rule|operator|not\\s+null|default|expression|identity|statistics'
const DELETES = [
  new RegExp(`\\bdrop\\s+(?!(${NO_DATA})\\b)`, 'i'),
  /\bdelete\s+from\b/i,
  /\btruncate\b(?!\s*(,|on\b|or\b|to\b))/i,
  /\bthen\s+delete\b/i,
]
const REWRITES = [
  /\bupdate\s+(only\s+)?[\w."]+(\s+(as\s+)?\w+)?\s+set\b/i,
  /\bmerge\s+into\b/i,
  /\balter\s+(column\s+)?[\w"]+\s+(set\s+data\s+)?type\b/i,
]
export function effect(sql) {
  const now = runsNow(sql, true)
  if (DELETES.some(r => r.test(now))) return 'deletes data'
  return REWRITES.some(r => r.test(now)) ? 'rewrites data' : 'adds only'
}

export const endsTransaction = sql =>
  /(^|;)\s*(begin|commit|rollback|abort|end|start\s+transaction)\b(?!\s+to\b)/i.test(runsNow(sql, false))
