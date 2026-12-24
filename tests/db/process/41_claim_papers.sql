-- The papers of a claim (programme V5.0): who may add, read and take them out, and that a file in the list stays.
set client_min_messages = warning;
create function t.claim_paper(claim text, name text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_rcv_file_save(%L)', jsonb_build_object('claim_id', t.claim_id(claim), 'kind', 'RECEIPT', 'file_name', name,
  'storage_path', t.id('NILE') || '/claims/' || t.claim_id(claim) || '/' || name) || more) $$;
create function t.send(claim text, name text) returns text language sql stable as $$ select format('insert into storage.objects (bucket_id, name, metadata) values (''documents'', %L, ''{"size": 12, "mimetype": "application/pdf"}'')', t.id('NILE') || '/claims/' || t.claim_id(claim) || '/' || name) $$;
create function t.paper_id(name text) returns bigint language sql stable security definer as $$ select max(id) from cst.claim_file where file_name = name $$;
create function t.unpaper(name text, note text default 'wrong file') returns text language sql stable as $$ select format('select public.fn_rcv_file_remove(%s, %L)', t.paper_id(name), note) $$;

set role authenticated;
select t.as_person('manager');
select t.refused('wrong input', 'a paper whose file never arrived', t.claim_paper('DB-1', 'receipt.pdf'), 'did not arrive');
do $$ begin execute t.send('DB-1', 'receipt.pdf'); execute t.send('DB-1', 'letter.pdf'); execute t.send('DB-1', 'race.pdf'); end $$;
select t.refused('claim papers', 'a kind that does not exist', t.claim_paper('DB-1', 'receipt.pdf', '{"kind": "PHOTO"}'), 'kind of paper');
select t.refused('claim papers', 'a file of another claim', t.claim_paper('DB-1', 'receipt.pdf', jsonb_build_object('claim_id', t.claim_id('DB-5'))), 'folder of this claim');
select t.refused('claim papers', 'a cancelled claim', t.claim_paper('DB-2', 'receipt.pdf'), 'cancelled claim');
reset role;
select t.breaks('add a paper to a claim', 'manager', t.claim_paper('DB-1', 'receipt.pdf'), 'cst.claim_file', '{cst.claim_file}');
set role authenticated;
select t.ok('claim papers', 'the claim shows its paper with the size that the storage knows', (select f ->> 'file_name' = 'receipt.pdf' and (f ->> 'size_bytes')::int = 12 and f ->> 'removed_why' is null from jsonb_array_elements(t.claim('DB-1') -> 'files') f));
select t.refused('again', 'the same file is added twice', t.claim_paper('DB-1', 'receipt.pdf'), 'already with the claim');
select t.changes('claim papers', 'the file of a paper is not deleted', 'delete from storage.objects where name like ''%/receipt.pdf''', 0);
select t.changes('claim papers', 'a file that never became a paper can go', 'delete from storage.objects where name like ''%/letter.pdf''', 1);

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user adds a paper to a claim', t.claim_paper('DB-1', 'race.pdf'), 'Only a manager');
select t.refused('no right', 'an internal user takes a paper out of a claim', t.unpaper('receipt.pdf'), 'Only a manager');
select t.refused('claim papers', 'nor sends a file to its folder', t.send('DB-1', 'x.pdf'), 'row-level security');
select t.ok('claim papers', 'nor reads its files', not exists (select 1 from storage.objects where name like '%/claims/%') and not exists (select 1 from cst.claim_file));
select t.as_person('other_manager');
select t.ok('claim papers', 'another organization sees none', not exists (select 1 from storage.objects where name like '%/claims/%') and not exists (select 1 from cst.claim_file));
select t.refused('claim papers', 'nor sends a file there', t.send('DB-1', 'y.pdf'), 'row-level security');
select t.refused('claim papers', 'nor takes one out', t.unpaper('receipt.pdf'), 'not with the claim|switched off');

-- taken out: the file and the reason stay
select t.as_person('manager');
select t.refused('wrong input', 'take a paper out without a reason', t.unpaper('receipt.pdf', ' '), 'Enter the reason');
reset role;
select t.breaks('take a paper out of a claim', 'manager', t.unpaper('receipt.pdf'), 'cst.claim_file', '{cst.claim_file}');
set role authenticated;
select t.refused('again', 'a paper is taken out twice', t.unpaper('receipt.pdf'), 'not with the claim any more');
select t.ok('claim papers', 'taken out: the reason and the file stay', (select f ->> 'removed_why' = 'wrong file' from jsonb_array_elements(t.claim('DB-1') -> 'files') f) and exists (select 1 from storage.objects where name like '%/receipt.pdf'));
select t.refused('claim papers', 'the list is changed by the page only', 'update cst.claim_file set file_name = ''x''', 'permission denied');
