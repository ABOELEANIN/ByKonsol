/** A group of ICON LIBRARY or APP GRAPHICS SETTINGS. `title` and `hint` are interface texts; a class or family
 *  of vehicles has a code before its title. */
export type Group<T> = { title: string; code?: string; hint?: string; items?: T[]; inner?: Group<T>[] }

export const sizeOf = <T>(g: Group<T>): number =>
  (g.items?.length ?? 0) + (g.inner ?? []).reduce((n, i) => n + sizeOf(i), 0)

/** Puts every item in its group, at most two levels deep, in the order in which the groups first occur. */
export function grouped<T>(items: T[], pathOf: (item: T) => string[]): Group<T>[] {
  const groups: Group<T>[] = []
  const at = (list: Group<T>[], title: string) => {
    const found = list.find(g => g.title === title)
    if (found) return found
    const made: Group<T> = { title }
    list.push(made)
    return made
  }
  for (const item of items) {
    const [first, second] = pathOf(item)
    const outer = at(groups, first)
    const group = second ? at((outer.inner ??= []), second) : outer
    ;(group.items ??= []).push(item)
  }
  return groups
}

/** The groups that still hold something after a search; `keep` says which items were found. */
export function onlyFound<T>(groups: Group<T>[], keep: (item: T) => boolean): Group<T>[] {
  return groups
    .map(g => ({ ...g, items: g.items?.filter(keep), inner: g.inner && onlyFound(g.inner, keep) }))
    .filter(g => sizeOf(g) > 0)
}

/** Whether a text holds every word typed, in any order */
export function holds(text: string, typed: string) {
  const all = text.toLowerCase()
  return typed
    .toLowerCase()
    .split(/\s+/)
    .every(w => all.includes(w))
}
