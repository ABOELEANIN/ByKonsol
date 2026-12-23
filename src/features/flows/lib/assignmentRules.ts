// Rules of STEP ASSIGNMENT: which departments and functions a step can go to, and how they are shown.

export interface Dept {
  id: string
  name: string
  organization_id: string
}
export interface Assign {
  id: string
  step_id: string
  department_id: string
  function_id: string | null
}
export interface Fn {
  id: string
  name: string
  department_id: string
}
type Member = {
  department_id: string
  users: { function_ids: string[] | null; removed_at: string | null } | null
}
type Names = Record<string, string>

/** Functions offered per department: those that its people hold, each once, by name. */
export function offeredFunctions(names: Names, members: Member[]): Fn[] {
  const offered = new Map<string, Fn>()
  for (const { department_id, users } of members) {
    if (!users || users.removed_at) continue
    for (const id of users.function_ids || [])
      if (names[id]) offered.set(`${department_id}|${id}`, { id, name: names[id], department_id })
  }
  return [...offered.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** A step goes to a whole department, or to one function inside it ("Logistics › Foreign Inbound"); own departments first. */
export function assignmentChoices(owner: string, depts: Dept[], fns: Fn[], companies: Names) {
  const group = (d: Dept) =>
    d.organization_id === owner
      ? `INTERNAL — ${companies[d.organization_id] || ''}`
      : `EXTERNAL — ${companies[d.organization_id] || 'External organization'}`
  const inside = (d: Dept) => (d.organization_id === owner ? 0 : 1)
  return [...depts]
    .sort((a, b) => inside(a) - inside(b) || group(a).localeCompare(group(b)))
    .flatMap(d => {
      const own = fns.filter(f => f.department_id === d.id)
      return [
        { value: d.id, label: own.length ? `${d.name} — whole department` : d.name, group: group(d) },
        ...own.map(f => ({ value: `${d.id}|${f.id}`, label: `${d.name} › ${f.name}`, group: group(d) })),
      ]
    })
}

/** The same key as the value of a choice, to leave out what the step already has. */
export const choiceOf = (a: Assign) => (a.function_id ? `${a.department_id}|${a.function_id}` : a.department_id)

/** What stands on the label of an assignment. */
export function assignmentLabel(a: Assign, d: Dept | undefined, owner: string, companies: Names, functions: Names) {
  if (!d) return 'Department'
  const company = d.organization_id === owner ? '' : `${companies[d.organization_id] || ''} · `
  return `${company}${d.name}${a.function_id ? ` › ${functions[a.function_id] || ''}` : ''}`
}
