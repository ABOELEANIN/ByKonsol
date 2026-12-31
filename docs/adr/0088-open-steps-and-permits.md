# 0088. Open steps are read from the data, and every permit has its holder, paper and days

- Status: Accepted
- Date: 2027-01-01

## Context

What a team has to do stood on many pages: goods to unload, data sent back, tasks of a customs file, last days. The approvals of control authorities were one tick in the file (step PERMIT), without the authority, the number, the days or the
quantity. The app serves every industry, so food, medicines, chemicals, telecom goods and machines need different authorities.

## Decision

- `public.fn_open_steps` works out the open steps each time from the data. Nothing is ticked off on the page OPEN STEPS: a step goes when its own page shows that it is done. It then stands under FINISHED for 90 days with its day and person.
  A person sees the steps of the own work only, and a module that is switched off adds none.
- `cst.permit` keeps a permit or an approval of an authority: the holder (the own organization when none is named), the number, the paper, the first and the last day, the goods and, if there is one, the quantity it allows.
  `cst.permit_authority` lists the authorities for all industries. The permit of a zone for one transaction stays in `cst.zone_permit` (0084) and is shown in the same list.
- `cst.permit_use` gives an approval to exact units of a goods line. One authority never approves more of a line than the shipment has, and a permit never covers more than it allows. `cst.fn_approved_qty` answers how much is approved; the
  inspection flows of the GOEIC and the NTRA will ask it before goods are released.
- Nothing is deleted. A permit is ended and an approval is taken back, each with a reason. An ended permit covers nothing any more.
- The last day of a permit is a last day like the others: it is in the control tower, in the messages and in the open steps, until a newer permit of the same authority and kind for the same goods is there.

## Consequences

The tick PERMIT of a customs file stays a tick. An approval does not set it, because the file does not know yet which authorities the goods need. The rules engine (release 13) and the flows of the authorities decide that.
