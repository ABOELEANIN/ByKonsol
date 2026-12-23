-- The JOURNEY card writes the two ports of a shipment (fn_shipment_journey_save runs with the rights of the person).
-- Who may do it stays with the row rules of public.shipments: people with work in the organization of the shipment.
grant update (port_of_loading, port_of_discharge) on public.shipments to authenticated;
