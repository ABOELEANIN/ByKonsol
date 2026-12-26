# 0024. A legal source has a status and a history, and missing papers are a list of their own

- Status: Accepted
- Date: 2026-12-26

## Context

A source of law was confirmed or not. That mixed three things: somebody read a translation, somebody compared the official text, and a professional signed.
A changed source lost what it said before. And what an authority still had to answer stood in documents, not in the program.

## Decision

**The status is worked out, not chosen** (`cst.fn_source_status`): unverified without a link, located with one, under review, verified when a person
confirmed the official text, approved when a professional signed with name, day and paper, expired after its last day. A person can only say that a source
is under review, superseded or disputed. A disputed or superseded source confirms no rule today, but a superseded one still covers its own days.

**Every earlier version stays** in `cst.reg_source_version`, which nobody can change. A confirmed source changes only with a reason.

**A missing paper is a record** (`cst.evidence_gap`): what, which authority, what it holds back, when it was asked and with which paper it was answered.
So the state of the evidence is apart from the state of the program: a function can be finished while its law is not confirmed.

**A signature is never filled in by the program.** It needs a source that was compared with the official text. The
[review packs](../engineering/REGULATORY_REVIEW_PACKS.md) hold the texts, the questions and the empty fields to sign.

## Consequences

- A rule on a source that is not confirmed goes to an authority only with an approved exception ([ADR 0022](0022-exceptions-and-exchange-rates.md)).
- The program cannot find out by itself that a law changed. Somebody has to read the Gazette and enter the new version.
