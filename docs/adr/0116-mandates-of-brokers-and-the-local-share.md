# 0116. Mandates of customs brokers, loadings in the trace, and the local share of an export

- Status: Accepted
- Date: 2027-01-01
- Changes: [0109](0109-compliance-and-disputes.md)

## Context

A customs broker may file only with a mandate of the organization, and a mandate has a last day. The app asked for the paper in each customs file and did not know when it ends. The material trace ended at the receipt and the export, so a loading for a local customer was not in it. A support programme can ask for a local share of the goods, and nobody could see whether an export reaches it.

## Decision

- `cst.broker_mandate` holds the number, the first and the last day of each mandate. A broker is an organization with that category, or one that is on a shipment or a declaration. The longest mandate that counts today is the one shown, and only its last day is told, so a renewed mandate reminds nobody.
- A broker that has open work and no mandate stands in the compliance register. It is a warning: no declaration is stopped.
- `cst.fn_trace_steps` adds the lines of the lot book that the warehouse wrote. A line that was taken back is left out together with the line that took it back.
- `cst.support_programme.local_pct` is the local share a programme asks for. `cst.fn_line_local_pct` works it out as the value of the export line less the value of the materials that are not proven local. A material is proven local with a paper of its origin.
- The share is empty when a material is not written off, is short or has no value. An unknown share is shown and stops nobody. A known share that is too low stops the sending of the claim.

## Consequences

The share follows the lots that were written off for the export. Goods with few papers of origin look less local than they are, until the papers are entered.
