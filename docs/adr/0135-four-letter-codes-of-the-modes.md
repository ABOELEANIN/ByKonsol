# 0135. The modes of transport have codes of four letters

- Status: Accepted
- Date: 2027-01-01

## Context

The modes had codes of three letters (FCL, AFR, DOM) and stood in four groups (OFR, AFR, IRF, DRF, [ADR 0060](0060-master-categories-of-the-modes-of-transport.md)). AFR was the name of a mode and of its group, and it
covered goods by weight on passenger aircraft as well as ULDs, which need a cargo aircraft. The owner gave new codes on 1 January 2027.

## Decision

| Group | Modes            | Before        |
| ----- | ---------------- | ------------- |
| OFRT  | OFCL, OLCL, OCNS | FCL, LCL, CNS |
| AFRT  | APAX, ACAO, FEXP | AFR, AFR, FEX |
| IRFT  | IFTL, IGRP, ILTL | FTL, GRP, LTL |
| DRFT  | DOMT, DEXP       | DOM, DEX      |

- **APAX is airfreight on passenger aircraft**, with the weight steps 45, 100, 300, 500, 999 kg and above. **ACAO is airfreight on cargo aircraft only**, with the 41 ULDs.
- **The records move.** A shipment by AFR with a ULD becomes ACAO, every other one APAX. Organizations, prices and rules that said AFR now count for both.
- **The numbers say the new codes.** At first the existing numbers stayed. On 2 January 2027 the owner had them renamed in every table: MNL-FIN-FCL-0012 is MNLD-FIN-OFCL-0012.
- **A number starts with the operating regime when the trade name does** (MNLD, PUFZ, SCZN ...), otherwise with the first three letters of the trade name: `ops.fn_ref_prefix`.
- **The functions of the database are renamed by the migration itself**, from their text at that moment. It stops when an old code of air freight is left.

## Consequences

- The database refuses the old codes, also when another system sends them. A paper that is read may still say FCL or LTL: `ops.fn_mot_said` knows what is meant.
- Older decision records keep the codes of their day.
- The pictures keep their file names; APAX and ACAO share one picture until each has its own.

## Alternatives considered

- **Showing new codes on the pages and keeping the old ones in the tables.** Exports, reports and the lists of Master Data would still show the old ones.
