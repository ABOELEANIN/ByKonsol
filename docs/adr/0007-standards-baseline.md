# 0007. Follow six software standards, self-assessed

- Status: Accepted
- Date: 2026-12-21

## Context

The owner wants ByKonsol to follow, and be able to show it follows, ISO/IEC 25010:2023 (product quality),
ISO/IEC/IEEE 12207 (lifecycle processes), ISO/IEC 5055:2021 (code quality measures), ISO/IEC 27034
(application security), NIST SP 800-218 (SSDF) and OWASP ASVS 5.0. None of these is certified by the
product itself, and an external audit is not planned now.

## Decision

- ByKonsol claims **self-assessed conformance** only, with evidence in the compliance pages (kept outside
  this public repository since 2026-12-22) and in the in-app documentation.
- The targeted level of trust is **OWASP ASVS 5.0 Level 2**.
- The security controls are catalogued in the security framework (kept in the same place); a new
  table, function, API route or kind of data updates that catalogue with the same change.
- Code weaknesses are measured with free static analysis mapped to the ISO/IEC 5055 CWE list.

## Consequences

Every change can move a compliance row, so the pull request template asks for it. Gaps stay listed with a
plan step or an owner decision rather than being hidden. A later external audit can start from these pages.
