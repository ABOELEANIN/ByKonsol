# 0018. Styles say start and end, not left and right

- Status: Accepted
- Date: 2026-12-25

## Context

The app is used in 12 languages ([ADR 0004](0004-twelve-languages.md)). Arabic is read from right to left. The page got the right
direction, but about 125 files placed things with left and right, so the side menu, windows and buttons stayed where they are in English.

## Decision

A style says start and end: `marginInlineStart`, `paddingInline`, `borderInlineEnd`, `insetInlineStart`, `textAlign: 'start'`. The browser
then turns it with the language, in a browser and in the installed app, on a computer and on a phone. What has no such word (a shift, a
shadow, a gradient) multiplies with `var(--byk-flip, 1)`, which is -1 in Arabic; the class `byk-flip` turns an arrow. "From → to" is
`FromTo` (`src/shared/ui`), arrows in translated texts turn by themselves (`src/infra/i18n/arrows.ts`), and code that follows the
pointer uses `src/shared/lib/direction.ts`.

ESLint (`local/start-and-end`) refuses left and right in styles. Drawings (the workflow, the globe) and printed letterheads keep left and
right: their places are the same in every language.

## Consequences

A new screen is right in Arabic without extra work. A start or end style on an element with its own `dir` follows that `dir`, not the page.
