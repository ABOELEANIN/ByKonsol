# 0004. Every interface text in 12 languages

- Status: Accepted
- Date: 2026-12-21 (recorded; rule since 13 Dec 2026, 12 languages since 15 Dec 2026)

## Context

Users work in English, Arabic, Turkish, French, Spanish, Chinese, German, Hindi, Portuguese, Japanese,
Russian and Korean.

## Decision

English text in the code is the key. Built-in translations for ar, tr, fr, es and zh-CN live in
`src/lib/i18n/dict/*.json`; de, hi, pt, ja, ru and ko live in `public.name_translations`. A change that
adds a text adds it in all 12 languages in the same change.

## Consequences

`npm run i18n:check` must show 0 missing before a merge; database rows for the other six are added with
the change.
