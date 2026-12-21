// Row changes on the partner tables (sites, contacts, contact points, identifiers, roles, review queue).
// Components call these instead of .from() (docs/adr/0006-data-access.md). Each returns the query unchanged,
// so a caller may add .select().single().
import type { Database, TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

// sites, org_identifiers and relationship_roles are updatable views over the core.* partner tables.
type View = Database['public']['Views']
type ViewInsert<V extends keyof View> = View[V] extends { Insert: infer I } ? I : never
type ViewUpdate<V extends keyof View> = View[V] extends { Update: infer U } ? U : never

// public.sites
export const insertSite = (db: Db, row: ViewInsert<'sites'>) => db.from('sites').insert(row)
export const updateSite = (db: Db, id: string, patch: ViewUpdate<'sites'>) =>
  db.from('sites').update(patch).eq('id', id)
export const deleteSite = (db: Db, id: string) => db.from('sites').delete().eq('id', id)

// public.partner_contacts
export const insertContact = (db: Db, row: TablesInsert<'partner_contacts'>) => db.from('partner_contacts').insert(row)
export const updateContact = (db: Db, id: string, patch: TablesUpdate<'partner_contacts'>) =>
  db.from('partner_contacts').update(patch).eq('id', id)
export const deleteContact = (db: Db, id: string) => db.from('partner_contacts').delete().eq('id', id)

// public.contact_points
export const insertContactPoints = (db: Db, rows: TablesInsert<'contact_points'>[]) =>
  db.from('contact_points').insert(rows)

// public.org_identifiers
export const insertIdentifier = (db: Db, row: ViewInsert<'org_identifiers'>) => db.from('org_identifiers').insert(row)

// public.relationship_roles
export const insertRole = (db: Db, row: ViewInsert<'relationship_roles'>) => db.from('relationship_roles').insert(row)
export const updateRole = (db: Db, id: string, patch: ViewUpdate<'relationship_roles'>) =>
  db.from('relationship_roles').update(patch).eq('id', id)

// public.partner_review_queue
export const setReviewStatus = (db: Db, id: string, status: string) =>
  db.from('partner_review_queue').update({ status }).eq('id', id)
