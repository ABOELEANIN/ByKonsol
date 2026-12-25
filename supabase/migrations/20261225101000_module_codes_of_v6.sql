-- Release 21 (programme V6.0). Codes of the modules that customs gets: home use (FNL), the Industrial Development Authority (IDA) and the
-- Industrial Control Authority (ICA). In a migration of their own: a new code can only be used after it was stored.
alter type public.module_code add value if not exists 'FNL';
alter type public.module_code add value if not exists 'IDA';
alter type public.module_code add value if not exists 'ICA';
