-- =============================================================================
--  Seed the open purchase register: fourteen orders, no deliveries
--  Depends on 20261219000000_core_inventory.sql and
--             20261219200000_purchase_write_doors.sql, and on
--             20261219180000_seed_demo_catalog.sql having created the suppliers
--             and the SKUs these lines quote.
-- =============================================================================
/**
 * WHAT THIS IS
 *
 * Fourteen purchase orders that are still open, raised through raise_purchase()
 * itself rather than inserted as rows. Every one of them names a supplier on the
 * seeded master and a SKU in the seeded catalog, so the foreign keys decide
 * whether this file works, and the money on each one is what the door computed
 * from its own lines rather than a figure somebody typed here.
 *
 * It is the register's *present*, not its past: six overdue, five still
 * expecting goods, one draft, two cancelled, one raised today. That spread is what
 * lets the page be verified by eye -- the status tabs, the overdue watch, the
 * payment facets and the supplier cards each have something to count.
 *
 * WHAT IS DELIBERATELY NOT SEEDED, AND WHY IT CANNOT BE
 *
 * Deliveries. Nothing here has received a unit, and no receipts array entry,
 * purchase_items.qty_received or stock movement is written by this file. Two
 * reasons, and the second is the binding one:
 *
 * 1. The catalog seed already put 3,146 units on the shelf as opening balances,
 *    with a dated, attributed ledger entry each. The demo history's received
 *    units are that same stock seen from the other side. Booking them a second
 *    time as receipts would put the crates on the shelf twice, which is precisely
 *    the failure the ledger exists to make impossible.
 *
 * 2. A back-dated receipt is not available. post_stock_movement() stamps
 *    occurred_at = now() and nothing else may write that column, so units
 *    received "in November" would land on the shelf today while the document
 *    claimed otherwise. A document and its ledger entries have to agree about
 *    when, so this file books no delivery rather than invent one.
 *
 * The first real receipt is therefore the app's to make, in the browser, against
 * one of these orders. That is the write this stage is meant to prove, and it is
 * the moment on-hand legitimately rises above the seeded figure.
 *
 * IDEMPOTENT, IN ONE DIRECTION
 *
 * It seeds only into an empty register and otherwise reports that it stood down.
 * Running it twice cannot duplicate orders, and running it after the workspace has
 * started buying cannot mix invented history with real ones. If the register needs
 * seeding again, empty purchases and purchase_items deliberately first.
 *
 * The timestamps are re-stamped after each raise because the door dates an order
 * now, and an open register needs its orders spread over the weeks behind today --
 * the date windows, the overdue watch and the supplier delivery figures all read
 * those. Nothing else is rewritten: po, supplier, lines and every money figure
 * stay exactly as the function wrote them.
 *
 * RUN IT
 *
 * Whole file, in one go. It opens and closes its own transaction, so a failure
 * anywhere leaves nothing behind. Read the eight rows at the bottom: row 4 and row
 * 5 are the ones that say this seed moved no stock.
 */

begin;

-- ---- 0. Act as a real session --------------------------------------------
--
-- raise_purchase() is security invoker and reads the workspace from
-- current_business_id(), which wants the same two settings the app's JWT supplies.
-- Taken from the owner's own membership row, so this file works against any
-- project. Same seam the catalog seed proved.

do $$
declare
  v_uid   uuid;
  v_email text;
begin
  select m.user_id, lower(m.email) into v_uid, v_email
    from public.business_members m
   where m.role = 'owner' and m.status = 'active' and m.user_id is not null
   limit 1;

  if v_uid is null then
    raise exception 'No active owner membership with a linked auth user. Seed the workspace first.'
      using errcode = 'P0002';
  end if;

  perform set_config('app.user_id', v_uid::text, true);
  perform set_config('app.member_email', v_email, true);

  if public.current_business_id() is null then
    raise exception 'Session set but no workspace resolved for user %.', v_uid;
  end if;
end $$;


-- ---- 1. The orders, as the buyer would have typed them -------------------
--
-- Ordered by the day they were raised, which is also the order the numbers are
-- drawn in, so the newest order carries the highest PO and the register's own
-- newest-first sort stays coherent.

create temp table seed_purchase_orders on commit drop as
select v.supplier::text                                         as supplier,
       v.reference::text                                        as reference,
       v.note::text                                             as note,
       v.ordered_at::timestamptz                                as ordered_at,
       v.expected_at::timestamptz                               as expected_at,
       v.placed::boolean                                        as placed,
       v.cancelled_at::timestamptz                              as cancelled_at,
       v.cancel_reason::text                                    as cancel_reason,
       v.discount::numeric(14, 2)                               as discount,
       v.freight::numeric(14, 2)                                as freight,
       v.tax_rate::numeric(5, 2)                                as tax_rate,
       v.deposit::numeric(14, 2)                                as deposit,
       v.method::text                                           as method,
       v.lines::jsonb                                           as lines
  from (values
  -- Cancelled first, because it is the oldest. Goods never landed, but the deposit
  -- was real, which is the case the summary keeps separate as owed on a cancelled
  -- order rather than folding it into a headline.
  ('Northwind Supplies', 'NW-4402', 'Split shipment never confirmed by Grace.',
   '2026-10-30 10:00', '2026-11-13 10:00', true, '2026-11-05 14:20',
   'Supplier could not hold the case quantity, re-ordered elsewhere',
   0, 0, 0, 300, 'bank',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1085', 'qty', 10, 'unit_cost', 73),
     jsonb_build_object('sku', 'MRP-1035', 'qty', 12, 'unit_cost', 18.75))),

  -- The inactive supplier's order. validatePurchase refuses a *new* order to
  -- someone stopped, and this row is the reason the rule is written that way: a
  -- live order already sitting with them still has to be bookable and payable.
  ('Sahara Textiles', 'ST-88140', 'Casablanca lead time slipped again.',
   '2026-11-06 10:00', '2026-11-20 10:00', true, null, '',
   0, 0, 0, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1097', 'qty', 240, 'unit_cost', 4.6),
     jsonb_build_object('sku', 'MRP-1094', 'qty', 120, 'unit_cost', 13.9))),

  -- A cancelled order with nothing received and nothing owed, so the page can show
  -- the two cancellation shapes side by side.
  ('Terra Home Goods', 'THG-2216', 'Fridge allocation moved to another buyer.',
   '2026-11-14 10:00', '2026-11-28 10:00', true, '2026-11-19 09:10',
   'Peter confirmed the units went elsewhere, nothing arrived',
   0, 0, 0, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1001', 'qty', 4, 'unit_cost', 200))),

  ('Coastline Footwear Co', 'CFC-1174', 'Sneakers for the December counter push.',
   '2026-11-16 10:00', '2026-11-30 10:00', true, null, '',
   0, 180, 0, 1500, 'bank',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1038', 'qty', 60, 'unit_cost', 41),
     jsonb_build_object('sku', 'MRP-1019', 'qty', 24, 'unit_cost', 38.9))),

  -- Three lines, two of them short: the shape the receive form is built for.
  ('Northwind Supplies', 'NW-4471', 'Reorder after the November count.',
   '2026-11-24 10:00', '2026-12-08 10:00', true, null, '',
   0, 0, 0, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1042', 'qty', 60, 'unit_cost', 34.5),
     jsonb_build_object('sku', 'MRP-1008', 'qty', 40, 'unit_cost', 14.6),
     jsonb_build_object('sku', 'MRP-1035', 'qty', 20, 'unit_cost', 18.75))),

  ('Terra Home Goods', 'THG-2259', 'Microwaves for the estate job.',
   '2026-12-01 10:00', '2026-12-15 10:00', true, null, '',
   0, 0, 0, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1015', 'qty', 40, 'unit_cost', 62))),

  -- The same SKU twice at two costs, which a real supplier quote does and a
  -- receipt has to be able to land against the right line.
  ('Rift Valley Fabrics', 'RVF-660', 'Nairobi mill sent two price bands.',
   '2026-12-03 10:00', '2026-12-22 10:00', true, null, '',
   150, 90, 0, 500, 'cash',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1012', 'qty', 120, 'unit_cost', 3),
     jsonb_build_object('sku', 'MRP-1012', 'qty', 60, 'unit_cost', 3.4),
     jsonb_build_object('sku', 'MRP-1096', 'qty', 36, 'unit_cost', 24))),

  -- A pending supplier ordered against anyway: the master says pending, the
  -- register says the goods are on the road, and both readings are shown.
  ('Vireo Electronics Ltd', 'VIR-30071', 'Headsets cleared for a trial order.',
   '2026-12-07 10:00', '2026-12-21 10:00', true, null, '',
   0, 0, 5, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1024', 'qty', 120, 'unit_cost', 22),
     jsonb_build_object('sku', 'MRP-0991', 'qty', 40, 'unit_cost', 16))),

  ('Northwind Supplies', 'NW-4488', 'Eyewear and jewellery for the gift window.',
   '2026-12-09 10:00', '2026-12-16 10:00', true, null, '',
   0, 0, 0, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1089', 'qty', 80, 'unit_cost', 2.5),
     jsonb_build_object('sku', 'MRP-1086', 'qty', 12, 'unit_cost', 60))),

  -- Settled in full against goods still at sea, which is the case the two clocks
  -- are kept apart for.
  ('Coastline Footwear Co', 'CFC-1193', 'Slippers, paid on delivery terms.',
   '2026-12-10 10:00', '2026-12-29 10:00', true, null, '',
   0, 0, 0, 1272, 'bank',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1092', 'qty', 48, 'unit_cost', 26.5))),

  ('Terra Home Goods', 'THG-2274', 'Blenders and lamps, Dar job second half.',
   '2026-12-11 10:00', '2026-12-18 10:00', true, null, '',
   0, 60, 0, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1027', 'qty', 24, 'unit_cost', 12.4),
     jsonb_build_object('sku', 'MRP-1077', 'qty', 30, 'unit_cost', 14.6))),

  ('Rift Valley Fabrics', 'RVF-671', 'Sports sets, Nakuru express lane.',
   '2026-12-14 10:00', '2026-12-23 10:00', true, null, '',
   0, 120, 0, 800, 'mobile',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1094', 'qty', 150, 'unit_cost', 13.9))),

  -- The draft: raised, not sent, so it appears outside every date window and
  -- contributes nothing to what the suppliers are owed.
  ('Vireo Electronics Ltd', '', 'Quotation only until Canon stock is confirmed.',
   '2026-12-18 10:00', null, false, null, '',
   0, 0, 0, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1083', 'qty', 60, 'unit_cost', 24),
     jsonb_build_object('sku', 'MRP-1082', 'qty', 6, 'unit_cost', 24))),

  ('Vireo Electronics Ltd', 'VIR-30094', 'Smart watches for the January counter.',
   '2026-12-19 10:00', '2026-12-30 10:00', true, null, '',
   0, 0, 0, 0, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1084', 'qty', 48, 'unit_cost', 24)))
       ) as v (supplier, reference, note, ordered_at, expected_at, placed,
              cancelled_at, cancel_reason, discount, freight, tax_rate, deposit,
              method, lines);


-- ---- 2. Raise them through the door --------------------------------------
--
-- No insert appears below. Each order is written by raise_purchase(), which takes
-- the PO from next_po(), computes the money from the lines it was handed and files
-- the lines with their positions -- so what the page reads is what a buyer using
-- the page would have produced.

do $$
declare
  v_business text := public.current_business_id();
  v_held     integer;
  v_po       public.purchases;
  r          record;
begin
  select count(*) into v_held from public.purchases where business_id = v_business;

  if v_held > 0 then
    raise notice 'The register already holds % order%s, so the demo purchase seed stood down.',
      v_held, case when v_held = 1 then '' else 's' end;
    return;
  end if;

  -- Continue from the number the demo register reached rather than restart at one,
  -- so a PO quoted from the old screen is not re-used for different goods. Only
  -- ever raised, never lowered: the sequence belongs to the workspace.
  if (select last_value from public.purchase_po_seq) < 118 then
    perform setval('public.purchase_po_seq', 118, true);
  end if;

  for r in
    select * from seed_purchase_orders order by ordered_at, supplier
  loop
    v_po := public.raise_purchase(
      p_supplier    => r.supplier,
      p_lines       => r.lines,
      p_discount    => r.discount,
      p_freight     => r.freight,
      p_tax_rate    => r.tax_rate,
      p_reference   => r.reference,
      p_note        => r.note,
      p_expected_at => r.expected_at,
      p_place       => r.placed,
      p_deposit     => r.deposit,
      p_method      => case when r.method = '' then 'bank' else r.method end);

    update public.purchases
       set ordered_at    = r.ordered_at,
           placed_at     = case when r.placed then r.ordered_at else null end,
           -- greatest() ignores a null input, so an order with no promised date has to
           -- keep it rather than be handed its own raising day as a delivery date.
           expected_at   = case
             when r.expected_at is null then null
             else greatest(r.expected_at, r.ordered_at)
           end,
           cancelled_at  = r.cancelled_at,
           cancel_reason = r.cancel_reason
     where id = v_po.id;
  end loop;

  raise notice 'Raised % open purchase orders through raise_purchase().',
    (select count(*) from public.purchases where business_id = v_business);
end $$;


-- ---- 3. Read it back ------------------------------------------------------
--
-- Rows 1 to 3 describe the register. Rows 4 and 5 are the point of the whole file:
-- nothing here moved a quantity, so the catalog's audited totals still read exactly
-- as the catalog seed left them. Rows 6 and 7 check the money against the lines it
-- was computed from, and must read 0.

select * from (values
  ('1 orders on the register',
   (select count(*)::text from public.purchases
     where business_id = public.current_business_id()), '14'),
  ('2 order lines',
   (select count(*)::text from public.purchase_items pi
     where exists (select 1 from public.purchases p
                    where p.id = pi.purchase_id
                      and p.business_id = public.current_business_id())), '25'),
  ('3 drafts / overdue / cancelled',
   (select (select count(*) from public.purchases
             where business_id = public.current_business_id() and placed_at is null)::text
           || ' / ' ||
           (select count(*) from public.purchases p
             where p.business_id = public.current_business_id()
               and p.placed_at is not null and p.cancelled_at is null
               and p.expected_at < date_trunc('day', now())
               and coalesce((select sum(pi.qty_ordered - pi.qty_received)
                               from public.purchase_items pi
                              where pi.purchase_id = p.id), 0) > 0)::text
           || ' / ' ||
           (select count(*) from public.purchases
             where business_id = public.current_business_id()
               and cancelled_at is not null)::text), '1 / 6 / 2'),
  ('4 units booked into stock here',
   (select count(*)::text from public.stock_movements
     where business_id = public.current_business_id()
       and reference like 'PO-%'), '0'),
  ('5 units on hand, unchanged',
   (select coalesce(sum(quantity), 0)::text from public.products
     where business_id = public.current_business_id()), '3146'),
  ('6 stock value at cost, unchanged',
   (select coalesce(sum(quantity * cost_price), 0)::text from public.products
     where business_id = public.current_business_id()), '85312.40'),
  ('7 subtotals match their lines',
   (select count(*)::text from public.purchases p
     where p.business_id = public.current_business_id()
       and p.subtotal <> coalesce((select sum(pi.qty_ordered * pi.unit_cost)
                                     from public.purchase_items pi
                                    where pi.purchase_id = p.id), 0)), '0'),
  ('8 totals add up',
   (select count(*)::text from public.purchases p
     where p.business_id = public.current_business_id()
       and p.total <> round(p.subtotal - p.discount + p.freight + p.tax, 2)), '0')
) as v (what, found, expected);

commit;
