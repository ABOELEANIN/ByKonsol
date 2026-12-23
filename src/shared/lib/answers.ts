// Database functions answer with JSON, whose shape the generated types cannot know. These two are the only place where such an
// answer gets its type. They check the outer shape, so a screen gets an empty list or null instead of something it cannot read.

/** The rows of a list answer; an empty list when the answer is anything but a list. */
export const rowsOf = <T>(data: unknown): T[] => (Array.isArray(data) ? (data as T[]) : [])

/** A single record; null when the answer is empty or not a record. */
export const recordOf = <T extends object>(data: unknown): T | null =>
  data !== null && typeof data === 'object' && !Array.isArray(data) ? (data as T) : null
