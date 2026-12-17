-- ============================================================================
-- 00032  Spiegel: Verlauf grosser Adressen schnell
-- ============================================================================
--
-- Gemessen am 17.12.2026 gegen die Live-Datenbank: Die erste Verlaufsseite
-- der Adresse ysr1fum8n0t0vx8007vsjq7u9t6xc62jj6vhh0ua2s (88.660 Eingaenge,
-- 1.400 Pool-Bloecke) brauchte in chain2.verlauf_suche 31,2 s. Die App
-- bricht nach 20 s ab ("Keine Verbindung"), eine wiederhergestellte Wallet
-- mit vielen Zahlungen liess sich gar nicht laden. Die Website ebenso.
--
-- Ursache: verlauf_suche legte ALLE Zeilen einer Adresse zusammen,
-- sortierte sie und schnitt erst dann die Seite ab. Fuer die Sortierung
-- nach (Hoehe, Stelle) gab es keinen Index je Adresse.
--
-- Jetzt:
--   * zwei Indizes (Adresse, Hoehe, Stelle) fuer Eingaenge und Ausgaenge;
--   * jeder Teil (Eingaenge, Ausgaenge, Anteile) wird fuer sich gefiltert,
--     sortiert und begrenzt, erst dann zusammengelegt.
--   * Cursor und Zeitraum stehen so in den Teilen, dass der Index dort
--     einsteigt (Zeilenvergleich ohne "oder"; Zeitraum vorab als Hoehen).
--
-- Gemessen gegen eine Kopie der Live-Tabelle mit diesen Indizes, alte und
-- neue Funktion auf demselben Stand (die grosse Adresse oben):
--   erste Seite        28.575 ms -> 412 ms (erster Aufruf mit Planung;
--                                           wiederholt ~19 ms)
--   Folgeseite (200)    1.237 ms ->  30 ms
--   Zeitraum           11.907 ms -> 258 ms
--
-- Ergebnis unveraendert: alte gegen neue Funktion auf demselben Stand
-- verglichen (EXCEPT ALL in beide Richtungen und die Reihenfolge) fuer 21
-- Faelle -- alle Richtungen, Cursor (auch nur Stelle ohne Hoehe), Grenzen
-- 5/40/200, Zeitraum (auch nur von / nur bis / ohne Treffer), Block,
-- TxID-Anfang, Gegenadresse (auch Sammelzahlungen, Typ 3), Notiz, leere
-- Adresse und die grosse Adresse oben. Alle gleich.
--
-- Was langsam bleibt: eine Suche ohne Treffer (Notiz, Gegenadresse) muss
-- alle Zeilen der Adresse lesen -- bei der grossen Adresse etwa 4 s statt
-- vorher mehr als 30 s. Die App benutzt die Suche nicht.
--
-- tx_to_idx (to_addr) faellt weg: Der neue Index beginnt mit derselben
-- Spalte und deckt dieselben Abfragen ab; jede Zeile wuerde sonst zweimal
-- einsortiert (vgl. 00031).
--
-- Einspielen am laufenden Spiegel: die beiden Indizes vorher einzeln mit
-- CREATE INDEX CONCURRENTLY anlegen (sperrt das Schreiben nicht); die
-- Befehle unten ueberspringen sie dann (if not exists).
--
-- Zuruecknehmen: verlauf_suche und verlauf aus 00028 wieder einspielen,
--   create index tx_to_idx on chain2.transactions (to_addr);
--   drop index chain2.tx_to_hoehe_idx, chain2.tx_from_hoehe_idx;
-- ============================================================================

create index if not exists tx_to_hoehe_idx
  on chain2.transactions (to_addr, block_height, idx);
create index if not exists tx_from_hoehe_idx
  on chain2.transactions (from_addr, block_height, idx) where from_addr is not null;
drop index if exists chain2.tx_to_idx;
create or replace function chain2.verlauf_suche(
  p_addr      bytea,
  p_richtung  text    default 'alle',
  p_vor_hoehe integer default null,
  p_vor_idx   integer default null,
  p_limit     integer default 40,
  p_von_zeit  bigint  default null,
  p_bis_zeit  bigint  default null,
  p_hoehe     integer default null,
  p_tx_lo     bytea   default null,
  p_tx_hi     bytea   default null,
  p_gegen_lo  bytea   default null,
  p_gegen_hi  bytea   default null,
  p_memo      text    default null,
  p_gegen2_lo bytea   default null,
  p_gegen2_hi bytea   default null
)
returns table (
  txid bytea, block_height integer, idx integer, type smallint,
  from_addr bytea, to_addr bytea, amount bigint, fee bigint, memo bytea,
  pool boolean, empfaenger integer, block_time bigint
)
language sql
stable
set search_path = chain2, pg_temp
as $$
  /*
    Jeder der drei Teile (Eingaenge, Ausgaenge, Anteile an einer Coinbase
    oder Sammelzahlung) wird FUER SICH sortiert, gefiltert und auf die
    Seitengroesse begrenzt. Erst danach werden sie zusammengelegt.

    Vorher wurden alle Zeilen einer Adresse zusammengelegt, sortiert und
    dann begrenzt. Bei einer Adresse mit 88.660 Eingaengen dauerte die
    erste Seite 31 s -- die App bricht nach 20 s ab.

    Eingaenge und Ausgaenge lesen den Index (Adresse, Hoehe, Stelle)
    rueckwaerts und hoeren nach p_limit passenden Zeilen auf. Die Anteile
    kommen ueber den GIN-Index auf coinbase_outputs; es gibt hoechstens eine
    Coinbase je Block, die Menge bleibt klein.

    Die Filter stehen in jedem Teil VOR der Begrenzung (dreimal derselbe
    Text), sonst fielen Treffer heraus, die hinter den ersten p_limit Zeilen
    eines Teils liegen.

    Ergebnis wie 00022/00028: dieselben Zeilen in derselben Reihenfolge.
  */
  with
  /*
    Seitengroesse und der Blockbereich, in dem Treffer liegen koennen.
    Der Cursor steht als Zeilenvergleich OHNE "oder" in den Teilen, damit
    der Index dort einsteigt statt von oben jede Zeile zu pruefen; ohne
    Cursor ist die Grenze (2147483647, 2147483647), also keine.
    Ein Zeitraum wird vorab in Hoehen uebersetzt: Ein Block mit
    block_time >= p_von_zeit liegt nicht unter der kleinsten solchen Hoehe,
    einer mit block_time < p_bis_zeit nicht ueber der groessten. Das ist
    nur eine Vorauswahl -- die genaue Pruefung auf block_time bleibt.
  */
  grenze as (
    select least(greatest(coalesce(p_limit, 40), 1), 200) as n,
           case when p_von_zeit is null then 0
                else coalesce((select min(b.height) from chain2.blocks b where b.block_time >= p_von_zeit), 2147483647)
           end as h_min,
           case when p_bis_zeit is null then 2147483647
                else coalesce((select max(b.height) from chain2.blocks b where b.block_time < p_bis_zeit), -1)
           end as h_max
  ),
  ein as (
    select t.txid, t.block_height, t.idx, t.type, t.from_addr, t.to_addr,
           t.amount, t.fee, t.memo, false as pool, 1 as empfaenger, b.block_time
      from chain2.transactions t
      join chain2.blocks b on b.height = t.block_height
      cross join lateral (select case when t.to_addr = p_addr then t.from_addr else t.to_addr end as gegen) g
     where p_richtung in ('alle', 'ein')
       and t.to_addr = p_addr
       and (t.block_height, t.idx) < (coalesce(p_vor_hoehe, 2147483647), coalesce(p_vor_idx, 2147483647))
       and t.block_height between (select h_min from grenze) and (select h_max from grenze)
       and (p_von_zeit is null or b.block_time >= p_von_zeit)
       and (p_bis_zeit is null or b.block_time <  p_bis_zeit)
       and (
             (p_hoehe is null and p_tx_lo is null and p_gegen_lo is null and p_gegen2_lo is null and p_memo is null)
          or (p_hoehe is not null and t.block_height = p_hoehe)
          or (p_tx_lo is not null and t.txid between p_tx_lo and p_tx_hi)
          or (p_gegen_lo is not null and octet_length(g.gegen) = octet_length(p_gegen_lo)
              and g.gegen between p_gegen_lo and p_gegen_hi)
          or (p_gegen2_lo is not null and octet_length(g.gegen) = octet_length(p_gegen2_lo)
              and g.gegen between p_gegen2_lo and p_gegen2_hi)
          or (t.type = 3 and t.from_addr = p_addr and (p_gegen_lo is not null or p_gegen2_lo is not null)
              and exists (
                select 1 from chain2.transactions t3
                 cross join lateral jsonb_array_elements(t3.coinbase_outputs) o3
                 cross join lateral (select decode(o3->>'to', 'hex') as an) e
                 where t3.txid = t.txid
                   and ((p_gegen_lo is not null and octet_length(e.an) = octet_length(p_gegen_lo)
                         and e.an between p_gegen_lo and p_gegen_hi)
                     or (p_gegen2_lo is not null and octet_length(e.an) = octet_length(p_gegen2_lo)
                         and e.an between p_gegen2_lo and p_gegen2_hi))))
          or (p_memo is not null and t.type <> 0
              and strpos(lower(chain2.memo_text(t.memo)), lower(p_memo)) > 0)
       )
     order by t.block_height desc, t.idx desc
     limit (select n from grenze)
  ),
  aus as (
    select t.txid, t.block_height, t.idx, t.type, t.from_addr, t.to_addr,
           t.amount, t.fee, t.memo, false as pool, 1 as empfaenger, b.block_time
      from chain2.transactions t
      join chain2.blocks b on b.height = t.block_height
      cross join lateral (select case when t.to_addr = p_addr then t.from_addr else t.to_addr end as gegen) g
     where p_richtung in ('alle', 'aus')
       and t.from_addr = p_addr
       -- Bei 'alle' steht eine Zahlung an sich selbst schon unter den Eingaengen.
       and (p_richtung = 'aus' or t.to_addr is distinct from p_addr)
       and (t.block_height, t.idx) < (coalesce(p_vor_hoehe, 2147483647), coalesce(p_vor_idx, 2147483647))
       and t.block_height between (select h_min from grenze) and (select h_max from grenze)
       and (p_von_zeit is null or b.block_time >= p_von_zeit)
       and (p_bis_zeit is null or b.block_time <  p_bis_zeit)
       and (
             (p_hoehe is null and p_tx_lo is null and p_gegen_lo is null and p_gegen2_lo is null and p_memo is null)
          or (p_hoehe is not null and t.block_height = p_hoehe)
          or (p_tx_lo is not null and t.txid between p_tx_lo and p_tx_hi)
          or (p_gegen_lo is not null and octet_length(g.gegen) = octet_length(p_gegen_lo)
              and g.gegen between p_gegen_lo and p_gegen_hi)
          or (p_gegen2_lo is not null and octet_length(g.gegen) = octet_length(p_gegen2_lo)
              and g.gegen between p_gegen2_lo and p_gegen2_hi)
          or (t.type = 3 and t.from_addr = p_addr and (p_gegen_lo is not null or p_gegen2_lo is not null)
              and exists (
                select 1 from chain2.transactions t3
                 cross join lateral jsonb_array_elements(t3.coinbase_outputs) o3
                 cross join lateral (select decode(o3->>'to', 'hex') as an) e
                 where t3.txid = t.txid
                   and ((p_gegen_lo is not null and octet_length(e.an) = octet_length(p_gegen_lo)
                         and e.an between p_gegen_lo and p_gegen_hi)
                     or (p_gegen2_lo is not null and octet_length(e.an) = octet_length(p_gegen2_lo)
                         and e.an between p_gegen2_lo and p_gegen2_hi))))
          or (p_memo is not null and t.type <> 0
              and strpos(lower(chain2.memo_text(t.memo)), lower(p_memo)) > 0)
       )
     order by t.block_height desc, t.idx desc
     limit (select n from grenze)
  ),
  -- Alle Coinbases und Sammelzahlungen mit einem Ausgang an diese Adresse.
  -- materialized: sonst laeuft der Planer den Hoehen-Index rueckwaerts ab
  -- und prueft jede Zeile der Kette einzeln.
  treffer as materialized (
    select t.txid, t.block_height, t.idx, t.type, t.from_addr, t.memo, t.coinbase_outputs
      from chain2.transactions t
     where p_richtung in ('alle', 'ein')
       and t.coinbase_outputs is not null
       and t.coinbase_outputs @> jsonb_build_array(jsonb_build_object('to', encode(p_addr, 'hex')))
       and (t.block_height, t.idx) < (coalesce(p_vor_hoehe, 2147483647), coalesce(p_vor_idx, 2147483647))
       and t.block_height between (select h_min from grenze) and (select h_max from grenze)
  ),
  cb as (
    select t.*, b.block_time
      from treffer t
      join chain2.blocks b on b.height = t.block_height
      cross join lateral (select case when t.type = 3 then t.from_addr end as gegen) g
     where (p_von_zeit is null or b.block_time >= p_von_zeit)
       and (p_bis_zeit is null or b.block_time <  p_bis_zeit)
       and (
             (p_hoehe is null and p_tx_lo is null and p_gegen_lo is null and p_gegen2_lo is null and p_memo is null)
          or (p_hoehe is not null and t.block_height = p_hoehe)
          or (p_tx_lo is not null and t.txid between p_tx_lo and p_tx_hi)
          or (p_gegen_lo is not null and octet_length(g.gegen) = octet_length(p_gegen_lo)
              and g.gegen between p_gegen_lo and p_gegen_hi)
          or (p_gegen2_lo is not null and octet_length(g.gegen) = octet_length(p_gegen2_lo)
              and g.gegen between p_gegen2_lo and p_gegen2_hi)
          or (t.type = 3 and t.from_addr = p_addr and (p_gegen_lo is not null or p_gegen2_lo is not null)
              and exists (
                select 1 from chain2.transactions t3
                 cross join lateral jsonb_array_elements(t3.coinbase_outputs) o3
                 cross join lateral (select decode(o3->>'to', 'hex') as an) e
                 where t3.txid = t.txid
                   and ((p_gegen_lo is not null and octet_length(e.an) = octet_length(p_gegen_lo)
                         and e.an between p_gegen_lo and p_gegen_hi)
                     or (p_gegen2_lo is not null and octet_length(e.an) = octet_length(p_gegen2_lo)
                         and e.an between p_gegen2_lo and p_gegen2_hi))))
          or (p_memo is not null and t.type <> 0
              and strpos(lower(chain2.memo_text(t.memo)), lower(p_memo)) > 0)
       )
     order by t.block_height desc, t.idx desc
     limit (select n from grenze)
  ),
  -- Jede Coinbase traegt mindestens einen Ausgang an die Adresse; p_limit
  -- Coinbases reichen also fuer p_limit Zeilen.
  anteile as (
    select cb.txid, cb.block_height, cb.idx, cb.type,
           case when cb.type = 3 then cb.from_addr end as from_addr,
           null::bytea as to_addr,
           (o->>'amount')::bigint as amount, 0::bigint as fee, cb.memo,
           cb.type = 0 as pool,
           jsonb_array_length(cb.coinbase_outputs) as empfaenger,
           cb.block_time
      from cb
      cross join lateral jsonb_array_elements(cb.coinbase_outputs) o
     where o->>'to' = encode(p_addr, 'hex')
  ),
  zusammen as (
    select * from ein
    union all
    select * from aus
    union all
    select * from anteile
  )
  select z.txid, z.block_height, z.idx, z.type, z.from_addr, z.to_addr,
         z.amount, z.fee, z.memo, z.pool, z.empfaenger, z.block_time
    from zusammen z
   order by z.block_height desc, z.idx desc
   limit (select n from grenze)
$$;

/*
  chain2.verlauf (00021/00028) ist dieselbe Abfrage ohne Filter. Der Code
  ruft sie nicht mehr auf; damit sie nicht ebenso langsam bleibt, leitet
  sie jetzt weiter.
*/
create or replace function chain2.verlauf(
  p_addr      bytea,
  p_richtung  text    default 'alle',
  p_vor_hoehe integer default null,
  p_vor_idx   integer default null,
  p_limit     integer default 40
)
returns table (
  txid bytea, block_height integer, idx integer, type smallint,
  from_addr bytea, to_addr bytea, amount bigint, fee bigint, memo bytea,
  pool boolean, empfaenger integer, block_time bigint
)
language sql
stable
set search_path = chain2, pg_temp
as $$
  select * from chain2.verlauf_suche(p_addr, p_richtung, p_vor_hoehe, p_vor_idx, p_limit)
$$;

revoke all on function chain2.verlauf(bytea, text, integer, integer, integer) from public, anon, authenticated;
revoke all on function chain2.verlauf_suche(bytea, text, integer, integer, integer,
  bigint, bigint, integer, bytea, bytea, bytea, bytea, text, bytea, bytea) from public, anon, authenticated;
grant execute on function chain2.verlauf(bytea, text, integer, integer, integer) to service_role;
grant execute on function chain2.verlauf_suche(bytea, text, integer, integer, integer,
  bigint, bigint, integer, bytea, bytea, bytea, bytea, text, bytea, bytea) to service_role;

analyze chain2.transactions;

notify pgrst, 'reload schema';