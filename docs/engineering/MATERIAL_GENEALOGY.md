# Where material came from and went

Page `/customs/trace`. Forward from a lot (`public.fn_trace_lot`): everything that happened to it. Backward from an export
(`public.fn_trace_export`): the lots that are in it.

```mermaid
flowchart LR
  PO[Order] --> SH[Shipment] --> ICD[Import line]
  ICD --> LOT[Lot]
  LOT --> MO[Order of the factory] --> FG[Product]
  LOT --> SCRAP[Scrap, waste, loss]
  FG --> ECD[Export line]
  LOT --> USE[Use in an export] --> ECD
  ECD --> CL[Claim, support, origin, zone entry]
  LOT --> COST[Landed cost and its adjustments]
```

- Every arrow is a link in the database, not a match of names. Goods without a link are shown as such.
- Material that comes back into work keeps its lot; products of one order can be the material of the next.
- The regime of a lot is shown at each step, so goods of home use never look like goods in custody.
