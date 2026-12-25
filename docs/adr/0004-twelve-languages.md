# 0004. Every interface text in 12 languages

- Status: Accepted
- Date: 2026-12-21 (recorded; rule since 13 Dec 2026, 12 languages since 15 Dec 2026)

## Context

Users work in English, Arabic, Turkish, French, Spanish, Chinese, German, Hindi, Portuguese, Japanese,
Russian and Korean.

## Decision

English text in the code is the key. The other 11 languages live in `src/infra/i18n/dict/<lang>.json`. A change that adds a text
adds it in all of them in the same change. Names that people type and corrections made in the app live in the database
([ADR 0013](0013-typed-texts-in-12-languages.md)).

Until 25 Dec 2026 de, hi, pt, ja, ru and ko lived only in `public.name_translations`. No check on a pull request could see a
missing text there, and a check of the dictionary files alone could not see a text that was in none of them.

## Consequences

`npm run i18n:check` reads every text a person can see from the source code and fails when a language is missing. The Database
workflow does the same for the messages of the database functions. Texts nobody reads are listed with their reason in
`scripts/i18n/not-shown.json` and `scripts/i18n/not-shown-database.json`.
