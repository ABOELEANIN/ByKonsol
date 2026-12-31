# 0013. Texts people type are kept in 12 languages

Status: accepted, 2026-12-23

## Context

People type names, descriptions and notes in their own language. Until now only interface words, goods & services and the
Master Data lists had 12 languages; forms asked for an English and an Arabic text, and everything else stayed as it was typed.

## Decision

- `public.text_fields()` lists the columns that hold typed texts. A trigger on each of them writes the text to
  `public.record_texts`: one row for each record and column, with 12 language columns. Names of people and organizations,
  codes, addresses and messages are not in the list.
- The language comes from the letters where they are certain, then from the screen language (request header `x-byk-lang`), then
  from the profile. The translation service confirms it. The typed text stays exactly as typed in its own language.
- The job `record-texts` (every 15 seconds) translates what waits. `*_en` and `*_ar` columns and the Master Data columns get
  their language back; other columns keep the typed text.
- Screens send the texts they show to `public.fn_shown_texts` and get them in the language of the viewer
  (`src/infra/i18n/shown.ts`). It answers only for a text the caller already has.
- A form has one field for a text, in the language of the person. Saved unchanged, nothing changes. Saved with a new text, the
  other 11 languages are translated again.

## Consequences

A new column for typed text needs one line in `public.text_fields()` and its trigger (a migration). A text shows as typed until
the job has translated it, normally within a minute. Typed notes go to the translation service. Do not add a second input for
another language to a form.

On a page, a typed text stands in `Typed` (`src/shared/ui/register.tsx`), codes and names in `Value`: `Value` tells the page
translator to keep off. `npm run i18n:check` refuses a text of the code without its 12 languages, also inside a piece of a page
that is handed over as a setting, in short notes such as "SO-12 saved", and in the messages of the database functions.
