-- md.unl.code_src has a third value: airports and courier hubs whose code the UN uses for another place.
comment on column md.unl.code_src is 'UN = in the official list; LOCAL = our own code; CONFLICT = our own code, and the UN uses the same code for another place';
update public.mdx_tables
   set descr = replace(descr, 'CODE_SRC: UN = official code, LOCAL = our own code.',
                       'CODE_SRC: UN = official code, LOCAL = our own code, CONFLICT = our own code that the UN uses for another place.'),
       updated_at = now()
 where code = 'UNL';
