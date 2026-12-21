# Database types

`src/infra/supabase/database.types.ts` gives the Supabase clients (`src/infra/supabase/{client,server,admin}.ts`)
the shape of every public table, view and function the app uses. A wrong table, column or function
name, or a wrong argument, then fails the type check (`npx tsc`) instead of failing quietly in the app.

The file is generated. Do not edit it by hand: change the lists here and run `npm run db:types`.
The CI check fails if the generated file and the lists differ.

| File            | One line per                               | Format                                                                                                                                                                         |
| --------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `enums.txt`     | enum                                       | `name=A\|B\|C`                                                                                                                                                                 |
| `relations.txt` | table or view the app reads with `.from()` | `T\|V\|VW name col:type[?][=],...` (T table, V view, VW view with INSTEAD OF triggers the app writes to; `?` can be null, `=` has a default; spaces in a type are written `_`) |
| `functions.txt` | function the app calls with `.rpc()`       | `name(arguments)>result`, exactly as Postgres prints them                                                                                                                      |

Only the public schema is listed: the app reaches other schemas through public functions and views.

## When you add a table, view or function to the app

Add its line, run `npm run db:types`, and commit both files. Get the line from the database
(Supabase SQL editor, read-only):

```sql
-- functions.txt line(s)
select p.proname || '(' || pg_get_function_arguments(p.oid) || ')>' || pg_get_function_result(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('fn_example');

-- relations.txt line(s): use T for a table, V for a view, VW for a view with INSTEAD OF triggers
select case c.relkind when 'v' then 'V' else 'T' end || ' ' || c.relname || ' ' ||
  string_agg(a.attname || ':' || replace(format_type(a.atttypid, a.atttypmod), ' ', '_')
    || case when not a.attnotnull then '?' else '' end
    || case when a.atthasdef or a.attidentity <> '' then '=' else '' end, ',' order by a.attnum)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
where n.nspname = 'public' and c.relname in ('example_table')
group by c.relkind, c.relname;

-- enums.txt line(s)
select t.typname || '=' || string_agg(e.enumlabel, '|' order by e.enumsortorder)
from pg_type t join pg_namespace n on n.oid = t.typnamespace join pg_enum e on e.enumtypid = t.oid
where n.nspname = 'public' group by t.typname;
```

Strip a `(n)` size from types such as `character(2)` if you like: the generator ignores it either way.

## Choices made

- A function that returns `jsonb` returns `JsonResult` (open): its shape is defined in SQL.
- What the app sends to a `jsonb` column or argument may be any object (`JsonInput`).
- Every function argument also accepts `null`, as SQL does. Arguments with a `DEFAULT` are optional.
- View columns can always be `null` (Postgres does not record NOT NULL for views).
