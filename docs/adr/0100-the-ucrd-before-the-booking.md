# 0100. The UCRD number before the booking, and the papers after it

- Status: Accepted
- Date: 2027-01-01

## Context

Nafeza gives every export a number of 19 digits, the UCRD. Carriers ask for it together with the tax number of the exporter, and after the booking is sent neither can be changed on that booking. Goods that need an approval wait for it before the number is issued. After the number, the port asks for more papers, so far only where the full new system runs.

## Decision

- `ops.shipment_ucrd` keeps how far the number is: requested, waits for an approval, issued or cancelled. Logistics chooses these; "issued" follows from the number itself. The number stays in `ops.shipment_reference`, in one place.
- A cancelled number leaves the shipment and its drafts. A number on a declaration that customs already has cannot be cancelled before that declaration.
- The booking request needs the 9-digit tax number of the organization. `ops.booking` keeps both numbers as they were sent. When one of them differs later, the page asks for a new booking request. The app does not send one by itself.
- `cst.export_system_port` names the ports where the full export cycle runs, so far Ain Sokhna. Only there the customs file asks for the empty container permit, the stowage list and number 46. The lines come and go with the port of loading; what somebody wrote stays. A further port is one more row.

## Consequences

The app has no connection to Nafeza: a person types the number and its status. No last day is shown for the number, because no source names one.
