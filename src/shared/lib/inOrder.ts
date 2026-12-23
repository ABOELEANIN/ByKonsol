const last = new Map<string, Promise<unknown>>()

/**
 * Changes of the same thing are sent one after the other. Two sent at once can arrive the other way round, and then the
 * older one is what stays saved.
 */
export function inOrder<T>(thing: string, change: () => PromiseLike<T>): Promise<T> {
  const before = last.get(thing) ?? Promise.resolve()
  const now = before.catch(() => {}).then(change)
  last.set(thing, now)
  const forget = () => {
    if (last.get(thing) === now) last.delete(thing)
  }
  now.then(forget, forget)
  return now
}
