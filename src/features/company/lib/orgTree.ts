// The organisation as a list and as a tree: which functions and people stand where.

type Named = { id: string }
type InDepartment = Named & { department_id: string | null }
type Managed = Named & { full_name: string; manager_id: string | null }

export type OrgGroup<D, F> = { dept: D | null; key: string; items: F[] }
export type ReportNode<P> = { person: P; reports: ReportNode<P>[] }

/** One group for each department, and one more for functions and people without a department, when there are any. */
export function orgGroups<D extends Named, F extends InDepartment>(
  depts: D[],
  fns: F[],
  peopleWithoutPlace: number,
  noDept: string,
): OrgGroup<D, F>[] {
  const orphans = fns.filter(f => !f.department_id || !depts.find(d => d.id === f.department_id))
  return [
    ...depts.map(d => ({ dept: d, key: d.id, items: fns.filter(f => f.department_id === d.id) })),
    ...(orphans.length || peopleWithoutPlace ? [{ dept: null, key: noDept, items: orphans }] : []),
  ]
}

/** Who reports to whom, by name. A manager who is not in the list counts as none; nobody stands in it twice. */
export function reportingTree<P extends Managed>(people: P[]): ReportNode<P>[] {
  const ids = new Set(people.map(p => p.id))
  const byName = (list: P[]) => list.sort((a, b) => a.full_name.localeCompare(b.full_name))
  const seen = new Set<string>()
  const node = (person: P): ReportNode<P>[] => {
    if (seen.has(person.id)) return []
    seen.add(person.id)
    return [{ person, reports: byName(people.filter(p => p.manager_id === person.id)).flatMap(node) }]
  }
  return byName(people.filter(p => !p.manager_id || !ids.has(p.manager_id))).flatMap(node)
}
