-- The OpenStreetMap credit under the UN/LOCODE list, in the 6 languages that come from the database (the other 5 are in the app).
-- Safe to run again.
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
values ('Some coordinates © OpenStreetMap contributors', 'dict', 'unl22',
        'Einige Koordinaten © OpenStreetMap-Mitwirkende', 'कुछ निर्देशांक © OpenStreetMap योगदानकर्ता',
        'Algumas coordenadas © contribuidores do OpenStreetMap', '一部の座標 © OpenStreetMap 貢献者',
        'Некоторые координаты © участники OpenStreetMap', '일부 좌표 © OpenStreetMap 기여자')
on conflict do nothing;
