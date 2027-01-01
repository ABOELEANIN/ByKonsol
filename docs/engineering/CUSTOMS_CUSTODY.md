# Customs custody

Page `/customs/custody`, periods on `/customs/zones`, those of economic zones on `/customs/economic-zones`. A lot in custody (`goods_services.lot`) names its import line, so value, rate and regime are known.

- book = received − used in exports − released − destroyed (test 8: 1,000 + 500 − 800 = 700), from `goods_services.custody_balance`.
- Goods leave custody by an export that customs released, an approved destruction, a return, a release for the local market, or a certificate of a zone.
- Scrap and loss stay in custody until their paper is there.
- A period is counted by one person and closed by another; after that nothing can be dated in it. A difference needs its reason and changes nothing by
  itself.

The whole way with its diagrams is in [CUSTOMS_COMPLIANCE_ENGINE.md](CUSTOMS_COMPLIANCE_ENGINE.md), and where a lot went in
[MATERIAL_GENEALOGY.md](MATERIAL_GENEALOGY.md).
