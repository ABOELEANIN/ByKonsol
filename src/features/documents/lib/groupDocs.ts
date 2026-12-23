type Listed = { group_no: number; group_title: string; title: string }

/** The documents by group, in the order of the list. A search looks in both titles, in English and as the reader sees them. */
export function groupDocs<D extends Listed>(docs: D[], search: string, t: (text: string) => string) {
  const out: { no: number; title: string; docs: D[] }[] = []
  const needle = search.trim().toLowerCase()
  docs
    .filter(
      d =>
        !needle || [d.title, t(d.title), d.group_title, t(d.group_title)].some(x => x.toLowerCase().includes(needle)),
    )
    .forEach(d => {
      let g = out.find(x => x.no === d.group_no)
      if (!g) {
        g = { no: d.group_no, title: d.group_title, docs: [] }
        out.push(g)
      }
      g.docs.push(d)
    })
  return out
}
