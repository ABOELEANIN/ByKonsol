# 0097. The customs file opens with the shipment, and Customs authorizes an import before its booking

- Status: Accepted
- Date: 2027-01-01

## Context

The customs file began only when the transport was done. Customs then found a missing ACID number or a wrong HS code when the goods were at sea. The owner decided on 31 December 2026: the file opens with the shipment, Customs authorizes an import before its booking, the Logistics Director or the Logistics Manager may do it when Customs is absent, and the app reminds while a person does each step.

## Decision

- A trigger on `public.shipments` opens the file of a FIN or FOU in the same transaction. Until somebody works on it, its places follow the shipment. A cancelled shipment closes its file when nothing was declared, and a reopened one opens it again.
- `cst.shipment_authorization` keeps who authorized an import, as Customs or instead of Customs with a reason, and the facts it was given for: vendor, factory or warehouse, goods, HS codes, quantities, values, ACID numbers and permits.
- Nothing ends an authorization by itself in the table. `cst.fn_authorization` compares the kept facts with those of now. A difference makes it CHANGED; taking the change back makes it valid again.
- `public.fn_booking_send` refuses an import without a valid authorization. A booking that was sent before is not called back.
- What is missing stops the authorization: ACID number, place, goods, HS code, a refused approval, a rule that prohibits. A missing value, an open approval or an expired registration only asks the person to look.
- After its release a FIN has a second step: the warehouse unloads it. Its goods come into stock from the declaration, so the unloading moves no stock.
- Open settlements do not keep a customs file open any more. They are followed as obligations of the company.
- Reminders are notices and lines in OPEN STEPS, one of each kind for a shipment. Nothing is filed or started by the app.
- `public.fn_export_chances` shows for an export the trade agreement, the last check of origin and the open temporary admission and drawback goods in it. It decides nothing.

## Consequences

Running shipments get their file with the migration. Their next booking needs an authorization. An organization without the Customs module needs none and has no file.
