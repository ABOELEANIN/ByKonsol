drop policy if exists "functions: read" on public.functions;
create policy "functions read" on public.functions for select to authenticated using (true);
grant select on item.custody_balance to authenticated;
