-- The list Locations is called Locations & Sites (owner, 25 Dec 2026). Undo: the title back to 'LOCATIONS'.
update public.mdx_tables set title = 'LOCATIONS & SITES' where code = 'LOC' and tenant_id is null;
