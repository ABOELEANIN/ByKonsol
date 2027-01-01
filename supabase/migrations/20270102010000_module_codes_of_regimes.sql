-- Codes of the modules for the customs regimes that had none: bonded warehouse, transit, permanent and temporary export, re-export and
-- re-import (docs/adr/0102). In a migration of their own: a new code can only be used after it was stored.
alter type public.module_code add value if not exists 'BWH';
alter type public.module_code add value if not exists 'TRN';
alter type public.module_code add value if not exists 'EXF';
alter type public.module_code add value if not exists 'EXT';
alter type public.module_code add value if not exists 'REX';
alter type public.module_code add value if not exists 'RIM';
