# 0087. Logistics owns the shipment and its papers, Customs owns the declaration

- Status: Accepted
- Date: 2027-01-01

## Context

Work roles (0023) say how far a person goes in an area, but every internal user with work could save a declaration, and nobody could say that a paper of Logistics had been read by Customs. The owner sent a table with 28 data elements: each has
one owner, and the other side sees it, checks it or shares it. The Logistics Manager and the Logistics Director do both sides.

## Decision

- `cst.data_check` keeps what the customs team confirmed or sent back: invoices, the quantities and weights of the packing list, transport documents, ACID and UCRD numbers, and HS codes. It keeps a print of the data. When the data changes, the
  old confirmation does not count and the line says so.
- Sending back needs a reason. The shipment shows it to Logistics, a message goes out, and no declaration goes to customs until it is corrected or confirmed.
- A confirmed ACID or UCRD number, and a confirmed HS code, are changed only by the customs team. Logistics proposes the HS code of the goods, Customs decides it.
- A manager can leave declarations to the customs team (`cst.compliance_setting.customs_only`). It can be switched on only when one person prepares customs work and another one can approve it. From then on Customs does not write invoices, and
  the ACID or UCRD number has to be confirmed before the declaration goes to customs. Before that, everything works as it did.
- The lock is a trigger that asks for the person who writes. What the program does by itself goes on.
- The shipping coordinator sees the landed cost and may enter costs of a shipment.

## Consequences

An organization without Customs has no confirmations: its numbers and codes show as not checked when Customs is switched on later. The lock is off for everybody until a manager switches it on. The HS code of invoices and declarations follows
the decided one with the release that takes data over from the shipment. The check of a paper is about its data, not about the file that was uploaded.
