# Customs regimes

A declaration has one regime. The regime of each lot follows from its import line and never from what happens to the goods later.

```mermaid
flowchart TB
  IMP[Import] --> PAID[Paid for good]
  IMP --> HELD[Duty suspended]
  PAID --> FNL[HOME_USE: final importation]
  PAID --> DRW[DRAWBACK]
  HELD --> TAD[TEMP_ADMISSION]
  HELD --> TMP[TEMP_IMPORT]
  HELD --> FZN[FREE_ZONE]
  HELD --> EZN[ECONOMIC_ZONE]
  HELD --> TRANSIT[TRANSIT]
  EXP[Export] --> E1[EXPORT]
  EXP --> E2[RE_EXPORT, names its import]
```

| Regime                   | Duty at the import                    | What an export does                                | What stays impossible                             |
| ------------------------ | ------------------------------------- | -------------------------------------------------- | ------------------------------------------------- |
| HOME_USE                 | paid                                  | nothing; refused goods that left can bring it back | ordinary drawback                                 |
| DRAWBACK                 | paid                                  | proves a claim for the part that was used          | a claim above what was paid                       |
| TEMP_ADMISSION           | suspended, guaranteed                 | discharges the part that was used                  | money back                                        |
| TEMP_IMPORT              | suspended; a share is paid each month | ends the stay                                      | going into stock as material                      |
| FREE_ZONE, ECONOMIC_ZONE | suspended                             | leaves the zone                                    | a sale to the country without its own declaration |

One order of the factory can use material of several regimes; each lot answers for itself (acceptance test 11). Changing from one regime to another:
[CUSTOMS_REGIME_TRANSITIONS.md](CUSTOMS_REGIME_TRANSITIONS.md). Which regimes may use the same export:
[CROSS_MODULE_COMPATIBILITY.md](CROSS_MODULE_COMPATIBILITY.md).

## Final importation

```mermaid
flowchart LR
  D[Declaration] --> V[Duty = value × rate] --> T[VAT = value + duty × rate] --> P[Paid, with the receipt]
  P --> S[Free stock] --> C[In the landed cost]
```

## Temporary admission

An export discharges duty and VAT only as far as accepted figures of the Industrial Control Authority cover what it used (`cst.fn_tad_use`), and the
guarantee is released for no more than that ([ADR 0033](../adr/0033-a-letter-decides-what-temporary-admission-discharges.md)).
An import line is discharged in parts, an export declaration only as a whole ([ADR 0035](../adr/0035-an-export-is-settled-as-a-whole.md)).

```mermaid
flowchart LR
  I[Import line] --> G[Guarantee in use] --> L[Lot in custody] --> M[Production] --> X[Released export]
  X --> D[Duty discharged for that part]
  L --> W[Approved waste] --> D
  L --> R[Released for the local market] --> N[New declaration, duty paid]
  D --> F[Customs frees the guarantee, with its paper]
```

## Free and economic zone

```mermaid
flowchart LR
  I[Import line] --> S[In store] --> W[In work] --> P[In products]
  W --> C[Scrap and loss]
  P --> X[Export]
  P --> K[Component certificate] --> L[Sale to the country: duty on the foreign parts by the rule of the zone]
  S & W & P & C --> B[Together always the book of customs]
```

An economic zone has the same way. Its rule adds a limit: never more than the duty on the finished product.

## Temporary import

```mermaid
flowchart LR
  I[Machine, serial number, permit] --> M[Charge for each started month, limit per year]
  M --> E{End of the stay}
  E -- leaves --> X[Export, stay ended]
  E -- longer --> L[New last day with its paper] --> M
  E -- stays for good --> F[New declaration; what customs accepts as credit is taken off]
```
