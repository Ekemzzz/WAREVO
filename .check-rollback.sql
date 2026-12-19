-- =============================================================================
--  SCRATCH FILE. Run it on its own, after a smoke test, and read its one row.
--  It commits nothing and writes nothing, so it is safe to run repeatedly.
-- =============================================================================
--
--  Two things are checked here, and they are not equally durable.
--
--  THE DURABLE CHECK — nothing was left behind. Both smoke files mark every row
--  they create: .smoke-stage5b.sql drafts orders with a reference beginning
--  SMOKE-, and .smoke-stage6.sql files its six invoices as SMOKE-A through SMOKE-F.
--  Those markers being absent is proof that no smoke row survived, and it stays true
--  however much the app is used afterwards, because the app never writes a SMOKE-
--  reference. It is NOT proof that the smoke ran: a file nobody executed reads the
--  same zero. The two are told apart by running this file once before the smoke and
--  once after, and comparing the DEMO columns, which must not move.
--
--  THE TIME-BOUNDED CHECK — the seeded band is intact. The sales seed stamps every
--  invoice it files with the reference DEMO, so that band can be counted exactly:
--  7 invoices, 15 lines, 1 refunded (Aisha Bello's two units back to the shelf),
--  6669.59 billed, and 17 ledger entries naming those invoices — 15 issues plus the
--  2 returns. It is only a valid comparison while nobody has refunded a DEMO
--  invoice from the app, since collecting an outstanding balance does not change any
--  of these counts but a second refund would.
--
--  What is deliberately NOT a verdict: units on hand, and the purchase register's
--  row counts. The rollback file used to insist that on-hand was 3146 — the figure
--  the catalog seed leaves. That number stopped being true the first time anyone
--  recorded a movement, received a delivery or filed a sale in a browser, which is
--  the point of the migration. An absolute there reports a false failure on a
--  database that has been used and hides a real one on a reset one, so both
--  figures are printed as information instead. The seed and smoke files measure the
--  shelf in deltas against their own before-state, which is the only comparison
--  that survives a person actually using the app.

select (select count(*) from public.purchases where reference like 'SMOKE%')     as smoke_orders,
       (select count(*) from public.sales where reference like 'SMOKE%')         as smoke_invoices,
       (select count(*) from public.sales where reference = 'DEMO')             as demo_invoices,
       (select count(*) from public.sale_items
         where sale_id in (select id from public.sales where reference = 'DEMO'))  as demo_lines,
       (select count(*) from public.sales
         where reference = 'DEMO' and refunded_at is not null)                  as demo_refunded,
       (select to_char(coalesce(sum(total), 0), 'FM9999990.00') from public.sales
         where reference = 'DEMO')                                             as demo_billed,
       (select count(*) from public.stock_movements
         where reference in (select invoice from public.sales where reference = 'DEMO'))
                                                                              as demo_movements,
       (select count(*) from public.purchases)                                 as orders_now,
       (select count(*) from public.purchase_items)                            as order_lines_now,
       (select coalesce(sum(quantity), 0) from public.products)                as units_on_hand_now,
       case
         when (select count(*) from public.sales where reference like 'SMOKE%') <> 0
           or (select count(*) from public.purchases where reference like 'SMOKE%') <> 0
         then 'a SMOKE- row survived the rollback — the smoke test committed'
         when (select count(*) from public.sales where reference = 'DEMO') <> 7
           or (select count(*) from public.sale_items
                 where sale_id in (select id from public.sales where reference = 'DEMO')) <> 15
           or (select count(*) from public.sales
                 where reference = 'DEMO' and refunded_at is not null) <> 1
         then 'the DEMO band is not the 7 invoices the sales seed filed'
         when (select to_char(coalesce(sum(total), 0), 'FM9999990.00') from public.sales
                 where reference = 'DEMO') <> '6669.59'
         then 'the DEMO band does not add up to what the seed says it billed'
         when (select count(*) from public.stock_movements
                 where reference in (select invoice from public.sales where reference = 'DEMO')) <> 17
         then 'the ledger holds a different number of entries than the DEMO band filed'
         else 'clean — no SMOKE- row survived, and the seeded sales band is intact'
       end as verdict;
