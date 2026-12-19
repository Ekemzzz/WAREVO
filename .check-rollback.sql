-- =============================================================================
--  SCRATCH FILE. Run this on its own, after .smoke-stage5b.sql, and read its one
--  row. It commits nothing, so it is safe to run as many times as you like.
-- =============================================================================


select (select count(*) from public.purchases)                                 as orders,
       (select count(*) from public.purchase_items)                            as lines,
       (select coalesce(sum(quantity), 0) from public.products)                 as units_on_hand,
       (select count(*) from public.stock_movements)                           as movements_now,
       (select count(*) from public.purchases where cancelled_at is not null)   as cancelled,
       case
         when (select count(*) from public.purchases) <> 14
           or (select count(*) from public.purchase_items) <> 25
           or (select coalesce(sum(quantity), 0) from public.products) <> 3146
           or (select count(*) from public.purchases where cancelled_at is not null) <> 2
         then 'the smoke test left something behind, or the register moved since the seed'
         else 'clean, the rollback held'
       end as verdict;
