-- Fills blanks of md.unl: coordinates, then province and time zone. Run after 02_load.sql, in the DB lane.
-- <ID> = net.http_get of unl_fill.tsv (made by build2.py; kept with the project files). Safe to run again.
-- Lines: P = place (position, source, time zone, province), Q = province of an airport, N = name of a province code.
-- Sources: OpenStreetMap (ODbL, (c) OpenStreetMap contributors) through improved-un-locodes, Wikidata (CC0), GeoNames (CC BY 4.0),
-- Natural Earth (public domain). extra.coord_src says which one gave the position. Undo: old values are in audit.change_log.
set local lock_timeout = '5s';
create temp table l on commit drop as
  select string_to_array(x, E'\t') as a from net._http_response r, string_to_table(r.content, E'\n') x where r.id = <ID> and x <> '';
create temp table p on commit drop as
  select a[2] code, nullif(a[3],'')::float8 lat, nullif(a[4],'')::float8 lon, nullif(a[5],'') src, nullif(a[6],'') tz,
         nullif(a[7],'') sub, nullif(a[8],'') subname from l where a[1] = 'P';
create temp table q on commit drop as select a[2] cc, a[3] iata, a[4] sub, a[5] subname from l where a[1] = 'Q';
create temp table s on commit drop as select a[2] sub, a[3] subname from l where a[1] = 'N';
create unique index on p (code); create unique index on q (cc, iata); create unique index on s (sub); analyze p; analyze q;
do $$ begin if (select count(*) from p) < 38000 then raise exception 'The file is not complete'; end if; end $$;

-- Places whose UN position lies outside their own province or country (more than 30 km, checked with Natural Earth).
create temp table o on commit drop as select unnest(string_to_array('AERFA AFRKH ARNCL ATFG7 ATKAT ATLKN ATWIS AUCUN AUFEL AUFLD AURLL AUWAU AZKMZ BAJAJ CACCC CAKKR CAPTM CASKL CASYT CHGIK CHSOE CHTTK CKPZK CNCNT CNHXG CNKGT CNQGP CNTPW CNWAA CNYUE COAYG CODZI COLGT COMHF COPBO COSSL CRBAV CRGUA CUBWW CVBVC CVBVR CZBLV CZBRV CZBYT CZDBE CZDDD CZHLC CZHNI CZHRB CZJBU CZJDK CZKKL CZKOQ CZLBS CZMHC CZOLV CZOVV CZSEM CZSHC CZSKJ CZSTK CZUKK CZVIN DEADL DEAUD DEBCT DEBIX DEBJL DEBYA DECHS DEDLE DEDSA DEEAE DEEH3 DEERY DEFBR DEFKN DEGJ9 DEGMY DEHBA DEHYR DEIWR DEKED DELHB DELSH DEMAO DEMRC DERPW DERPZ DEWBM DEWNC DEWVD DEWXR DEXRN DEZHH DEZOE DEZVE DJDCT DKAAI DKABA DKGTS DKKLH DZGBB DZNED ECCHM ECPUY ECVIC ECWGL EGSCN ESBNV ESCO9 ESELV ESGCV ESLCI ESLUZ ESSPQ ESZCN FIFAG FIKAN FOTOR FR7ET FRA84 FRCD5 FRCR3 FRDBD FRDDL FRDRB FRDYB FRFAF FRFFM FRGCP FRHOT FRHPP FRHUY FRIHR FRIIN FRME5 FRNMA FRNND FRNWO FROMC FRS29 FRTTO FRVGV FRXAZ FRXD3 FRYGL FRYZC GBACA GBBHJ GBBWG GBCGT GBCII GBCLZ GBCPR GBCUR GBDKH GBDTF GBDUO GBGYL GBHUX GBHXM GBIRE GBKZO GBMCE GBNAR GBNTB GBOFT GBPAL GBPAY GBREE GBTEZ GBUCN GBUGH GBURY GBWDD GBXCH GBXCR GBXXQ GNKTG GREFP GYBAR HUBAI HUGSA HUKMJ HUNGB IDMUW IDSSN IDSUK IEBYY IEGOW ILMEN IRNUJ IRSHS ISLAN JPIWJ LKWLP LUABW MHEBO MWDWA MXSFH MXZML MYABU MYBAH MYGTB MYKSS MYLAC MYTRB NGABA NISFL NOEAR NOGVA NOHEY NOSAY NOVLL NZSEA NZTWZ PAMNP PASFW PEPMC PGDAO PGKUX PGOKV PHAEL PHNAV PLMNN PLOZE PLWGA PLWIU PLZGO PLZOR PTPIH PYHHU ROPSE RUKUB RUTAL SERLO SIDBO SIKOM SKTRK SKVBC SKVIN TRPLP TRYAK UAVDM USCJU USCU3 USDXU USEAF USED9 USEPF USFDE USGFP USGX9 USHD2 USHQJ USHS7 USNC3 USNK3 USONR USPRJ USQTE USRF4 USRNB USRWX USSD5 USSP8 USTKB USUHY USVCQ USVIX USWH5 USWMP USWPE USWVH USWVK USXSD USZAC USZAV USZHN USZKL USZWB UYCPP VNLMP VNOTW VNSON VNTGA VNTHU ZAZCD ZAZFM', ' ')) code;

-- moved: no position yet; or no airport confirms ours, it is more than 100 km from the checked one, and it is plainly wrong:
-- outside the province or country, or only one of the two numbers differs (a typing error). Other places keep theirs: a name can exist twice.
create temp table n on commit drop as
with d as (
  select m.*, p.lat p_lat, p.lon p_lon, p.src, p.tz p_tz, p.sub p_sub, p.subname p_subname, q.sub q_sub, q.subname q_subname, s.subname s_subname,
         p.lat is not null and (m.lat is null or (m.icao is null
           and 111.2 * sqrt((m.lat - p.lat) ^ 2 + ((m.lon - p.lon) * cos(radians(p.lat))) ^ 2) > 100
           and (o.code is not null or abs(m.lat - p.lat) < 0.1 or abs(m.lon - p.lon) < 0.1))) moved
    from md.unl m
    left join p on p.code = m.unl_code and (m.code_src = 'UN' or m.unl_code = 'AEJAE') and m.unl_type is distinct from 'Express hub'
    left join q on q.cc = m.cnt_code and q.iata = m.iata and m.icao is not null
    left join s on s.sub = m.sub_code
    left join o on o.code = m.unl_code
), e as (
  select d.*, case when moved then p_lat else lat end n_lat, case when moved then p_lon else lon end n_lon from d
)
select e.tenant_id, e.row_key, n_lat, n_lon, moved, src,
       case when moved then coalesce(p_tz, time_zone) else coalesce(time_zone, p_tz) end n_tz,
       coalesce(sub_code, p_sub, q_sub) n_sub,
       case when sub_code is not null then coalesce(sub_name, s_subname) when p_sub is not null then p_subname else q_subname end n_subname,
       coalesce(e.icao, a.icao_code) n_icao,
       coalesce(e.airport_size, initcap(replace(replace(a.airport_type, '_airport', ''), '_', ' '))) n_size
  from e left join lateral (
    select i.icao_code, i.airport_type from intel.airports i
     where e.icao is null and e.airport_size is null and i.iata_code = e.iata and i.country_code = e.cnt_code
       and 111.2 * sqrt((n_lat - i.latitude) ^ 2 + ((n_lon - i.longitude) * cos(radians(n_lat))) ^ 2) < 60
     order by i.ident limit 1) a on true;

update md.unl m
   set lat = n.n_lat, lon = n.n_lon, time_zone = n.n_tz, sub_code = n.n_sub, sub_name = n.n_subname, icao = n.n_icao, airport_size = n.n_size,
       extra = case when n.moved then coalesce(m.extra, '{}') || jsonb_build_object('coord_src', n.src) else m.extra end,
       updated_at = now()
  from n where n.tenant_id = m.tenant_id and n.row_key = m.row_key
   and (m.lat, m.lon, m.time_zone, m.sub_code, m.sub_name, m.icao, m.airport_size)
       is distinct from (n.n_lat, n.n_lon, n.n_tz, n.n_sub, n.n_subname, n.n_icao, n.n_size);
