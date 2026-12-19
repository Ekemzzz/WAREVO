-- =============================================================================
--  SCRATCH FILE, NOT A MIGRATION. Paste it into the Supabase SQL editor, read the
--  one grid it returns, then delete it. It opens its own transaction and rolls it
--  back, so nothing it does survives -- except a few burned PO numbers, which
--  nextval() does not give back. Gaps in the numbering are honest; a re-used one is
--  not. Run .check-rollback.sql afterwards to confirm the register is untouched.
-- =============================================================================
/**
 * WHY THIS EXISTS
 *
 * PL/pgSQL parses the inside of a function the first time a statement in it runs,
 * not when the function is created. So applying the door files without error
 * proves the definitions are legal and nothing else: a typo three hundred lines
 * into a body waits until a real buyer hits it. The catalog census at the bottom
 * of each migration cannot see that. This file drives every one of the six purchase
 * doors through the path it exists for, plus the refusals each one promises, in one
 * transaction that is undone at the end.
 *
 * It also runs receive_purchase() for the first time against real rows. That door
 * shipped with the first purchase migration and nothing has executed it since.
 *
 * HOW TO READ IT
 *
 * Every step writes one row: what the door was asked, what it was promised to do,
 * what it actually did, and whether that matches. The editor shows only the LAST
 * result set of a batch, so the census, the step count, the stand-downs, the
 * mid-transaction figures and the verdict are all folded into that one grid, failures
 * first. A clean run shows four rows; a c8 row reading less than 36 means a block
 * stopped early rather than that a door misbehaved, and a c9 row naming a step means
 * that step never got to test anything. A FAIL row is not necessarily a broken door --
 * it can be a bad expectation here -- so the got column quotes the door's own words
 * wherever it spoke.
 *
 * WHAT IT CANNOT PROVE
 *
 * The editor connects as the table owner, and PostgreSQL exempts the owner from row
 * level security. So every policy these doors lean on -- purchases_update,
 * purchase_items_delete's placed_at is null, the tenancy checks -- is being walked
 * around here, not tested. The browser is the only place that proves them, because
 * the browser carries a real JWT. A clean grid means the doors compute the right
 * answers; it does not mean a signed-in member is allowed to ask for them.
 */

begin;

-- ---- 0. Act as a real session --------------------------------------------
--
-- Every door reads the workspace from current_business_id(), which wants the two
-- settings an app JWT carries. Taken from the owner's own membership row, so this
-- works against any project. Same seam the seeds proved.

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

-- ---- 1. The doors, in the order a buyer would use them -------------------

create temp table s5b_log (step text, expected text, got text, ok boolean) on commit drop;

do $$
declare
  v_business   text := public.current_business_id();
  v_product    record;
  v_second     record;
  v_draft      public.purchases;
  v_row        public.purchases;
  v_seeded     public.purchases;
  v_lines      jsonb;
  v_asis       jsonb;
  v_asis_open  jsonb;
  v_rest       jsonb;
  v_expect     numeric(14, 2);
  v_before     integer;
  v_after      integer;
  v_mark       integer;   -- one SKU's on-hand, held across the receipt steps
  v_units      integer;
  v_open       bigint;   -- a seeded order, placed and never delivered
  v_gone       bigint;   -- a seeded cancellation, deposit paid, nothing landed
  v_fresh      bigint;   -- an order raised and thrown away within one step
  v_ref        text;     -- a reference some other order already carries
begin

  -- ---- Fixtures ----------------------------------------------------------

  select p.id, p.sku, p.name, p.cost_price, p.quantity, p.warehouse
    into v_product
    from public.products p
   where p.business_id = v_business
   order by p.id
   limit 1;

  if v_product.id is null then
    raise exception 'The catalog is empty, so there is nothing to order. Run the catalog seed first.';
  end if;

  select p.id, p.sku, p.cost_price
    into v_second
    from public.products p
   where p.business_id = v_business and p.id <> v_product.id
   order by p.id
   limit 1;

  if v_second.id is null then
    raise exception 'The catalog holds one product; two lines are needed to test a re-cut.';
  end if;

  select pu.id into v_open
    from public.purchases pu
   where pu.business_id = v_business
     and pu.placed_at is not null
     and pu.cancelled_at is null
     and pu.total > 0
   order by pu.ordered_at
   limit 1;

  if v_open is null then
    raise exception 'No open order to test against. Run the purchase seed first.';
  end if;

  select pu.id into v_gone
    from public.purchases pu
   where pu.business_id = v_business and pu.cancelled_at is not null
   order by pu.ordered_at
   limit 1;

  select p.* into v_seeded from public.purchases p where p.id = v_open;

  select pu.reference into v_ref
    from public.purchases pu
   where pu.business_id = v_business
     and pu.id <> v_open
     and coalesce(pu.reference, '') <> ''
   order by pu.ordered_at desc
   limit 1;

  insert into s5b_log values ('S01 fixtures', 'a catalog SKU, an open order, a cancellation',
    format('%s on-hand %s, open order %s (%s, %s), cancelled %s, borrowed reference %s',
      v_product.sku, v_product.quantity, v_seeded.po,
      case when v_seeded.expected_at < now() then 'overdue' else 'due ahead' end,
      v_seeded.total, coalesce(v_gone::text, 'none'), coalesce(v_ref, 'none')), true);

  -- ---- S01 raise a draft -------------------------------------------------
  --
  -- Two lines, one with a typed cost and one left to the catalog's, so both halves
  -- of the door's cost rule are covered by the subtotal check below.

  v_lines := jsonb_build_array(
    jsonb_build_object('product_id', v_product.id, 'sku', v_product.sku,
                       'qty', 4, 'unit_cost', 12.50),
    jsonb_build_object('product_id', v_second.id, 'sku', v_second.sku, 'qty', 2)
  );

  begin
    v_draft := public.raise_purchase(
      p_supplier => (select s.name from public.suppliers s
                      where s.business_id = v_business order by s.name limit 1),
      p_lines    => v_lines,
      p_discount => 5,
      p_freight  => 10,
      p_tax_rate => 10,
      p_place    => false
    );

    -- Asserted as the identities the door promises rather than as one hard-coded
    -- figure: the header has to agree with the rows it owns, and the rows have to be
    -- what was sent.
    v_expect := round(v_draft.subtotal - v_draft.discount + v_draft.freight, 2);

    insert into s5b_log values (
      'S01 raise a draft', 'draft, money computed from the lines, nothing moved',
      format('%s: goods %s less %s plus %s freight at %s%% = tax %s, total %s, %s line(s), placed_at %s, on-hand %s',
        v_draft.po, v_draft.subtotal, v_draft.discount, v_draft.freight, v_draft.tax_rate,
        v_draft.tax, v_draft.total,
        (select count(*) from public.purchase_items i where i.purchase_id = v_draft.id),
        case when v_draft.placed_at is null then 'null as asked' else 'SET WRONG' end,
        (select p.quantity from public.products p where p.id = v_product.id)),
      v_draft.placed_at is null
      and v_draft.cancelled_at is null
      and v_draft.received_at is null
      and jsonb_array_length(v_draft.payments) = 0
      and jsonb_array_length(v_draft.receipts) = 0
      -- goods = 4 x 12.50 + 2 x the catalog cost of the second SKU
      and v_draft.subtotal = round(4 * 12.50 + 2 * v_second.cost_price, 2)
      and v_draft.subtotal = (select sum(i.qty_ordered * i.unit_cost)
                                from public.purchase_items i
                               where i.purchase_id = v_draft.id)
      and v_draft.discount = 5
      and v_draft.tax = round(v_expect * v_draft.tax_rate / 100, 2)
      and v_draft.total = v_expect + v_draft.tax
      and (select count(*) from public.purchase_items i
            where i.purchase_id = v_draft.id and i.qty_received > 0) = 0
      and not exists (select 1 from public.stock_movements m
                       where m.business_id = v_business and m.reference = v_draft.po)
      and v_product.quantity = (select p.quantity from public.products p where p.id = v_product.id)
    );
  exception when others then
    insert into s5b_log values ('S01 raise a draft', 'succeeded', sqlerrm, false);
  end;

  -- ---- S02 the door draws its own PO -------------------------------------

  begin
    v_row := public.raise_purchase(
      p_supplier => v_draft.supplier,
      p_lines    => jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'qty', 1)),
      p_place    => false
    );
    insert into s5b_log values ('S02 PO numbers are drawn, not typed', 'a different po',
      format('%s then %s', v_draft.po, v_row.po), v_row.po <> v_draft.po);
    -- Thrown away through the table's own rule: a draft is a note to yourself.
    delete from public.purchases where id = v_row.id;
  exception when others then
    insert into s5b_log values ('S02 PO numbers are drawn, not typed', 'succeeded', sqlerrm, false);
  end;

  -- ---- S03 edit the draft, and watch the money follow the lines ----------

  begin
    v_row := public.update_purchase(
      v_draft.id,
      p_supplier  => v_draft.supplier,
      p_lines     => jsonb_build_array(
        jsonb_build_object('product_id', v_product.id, 'sku', v_product.sku,
                           'qty', 10, 'unit_cost', 12.50)),
      p_discount  => 0,
      p_freight   => 0,
      p_tax_rate  => 0,
      p_reference => 'SMOKE-' || v_draft.id,
      p_note      => 're-lined while it was still a draft',
      p_expected_at => (current_date + 7)::timestamptz
    );
    insert into s5b_log values (
      'S03 re-line a draft', 'one line of 10, total 125.00, no tax',
      format('total %s, %s line(s), the lines sum to %s, %s payment(s) still',
        v_row.total,
        (select count(*) from public.purchase_items i where i.purchase_id = v_row.id),
        (select sum(i.qty_ordered * i.unit_cost) from public.purchase_items i
          where i.purchase_id = v_row.id),
        jsonb_array_length(v_row.payments)),
      v_row.total = 125.00
      and v_row.subtotal = 125.00
      and v_row.tax = 0
      and (select count(*) from public.purchase_items i where i.purchase_id = v_row.id) = 1
      and v_row.total = (select sum(i.qty_ordered * i.unit_cost) from public.purchase_items i
                          where i.purchase_id = v_row.id)
      -- The old two lines are gone rather than orphaned beside the new one.
      and not exists (select 1 from public.purchase_items i
                       where i.purchase_id = v_row.id and i.sku = v_second.sku)
      and v_row.placed_at is null
      and v_row.reference = 'SMOKE-' || v_draft.id
    );
  exception when others then
    insert into s5b_log values ('S03 re-line a draft', 'succeeded', sqlerrm, false);
  end;

  -- ---- S04 place it ------------------------------------------------------

  begin
    v_row := public.place_purchase(v_draft.id);
    insert into s5b_log values (
      'S04 place the draft', 'placed_at and a re-dated ordered_at, still no stock, no money',
      format('ordered %s, expected %s, %s payment(s), placed_by "%s", total %s kept',
        to_char(v_row.ordered_at, 'YYYY-MM-DD'), to_char(v_row.expected_at, 'YYYY-MM-DD'),
        jsonb_array_length(v_row.payments), coalesce(nullif(v_row.placed_by, ''), '(blank)'),
        v_row.total),
      v_row.placed_at is not null
      and v_row.ordered_at is not null
      and v_row.expected_at >= v_row.ordered_at
      and jsonb_array_length(v_row.payments) = 0
      and v_row.total = 125.00
      and coalesce(nullif(v_row.placed_by, ''), '') <> ''
      and not exists (select 1 from public.stock_movements m
                       where m.business_id = v_business and m.reference = v_row.po)
    );
  exception when others then
    insert into s5b_log values ('S04 place the draft', 'succeeded', sqlerrm, false);
  end;

  -- The row has moved twice since it was raised, so read it back before it is used
  -- as the thing a placed order's edit has to agree with.
  select p.* into v_draft from public.purchases p where p.id = v_draft.id;

  select jsonb_agg(jsonb_build_object('item_id', i.id, 'sku', i.sku,
                                      'qty', i.qty_ordered, 'unit_cost', i.unit_cost)
                    order by i.position)
    into v_asis
    from public.purchase_items i where i.purchase_id = v_draft.id;

  select jsonb_agg(jsonb_build_object('item_id', i.id, 'sku', i.sku,
                                      'qty', i.qty_ordered, 'unit_cost', i.unit_cost)
                    order by i.position)
    into v_asis_open
    from public.purchase_items i where i.purchase_id = v_open;

  -- ---- S05 the head-only edit a placed order is allowed ------------------

  begin
    v_row := public.update_purchase(
      v_draft.id,
      p_supplier  => v_draft.supplier,
      p_lines     => v_asis,
      p_discount  => v_draft.discount,
      p_freight   => v_draft.freight,
      p_tax_rate  => v_draft.tax_rate,
      p_reference => v_draft.reference,
      p_note      => 'the supplier phoned a later date',
      p_expected_at => (current_date + 14)::timestamptz
    );
    insert into s5b_log values ('S05 head-only edit on a placed order',
      'accepted, money and lines untouched',
      format('note "%s", total %s, %s line(s), %s received still',
        left(v_row.note, 26), v_row.total,
        (select count(*) from public.purchase_items i where i.purchase_id = v_row.id),
        (select coalesce(sum(i.qty_received), 0) from public.purchase_items i
          where i.purchase_id = v_row.id)),
      v_row.total = 125.00
      and v_row.note = 'the supplier phoned a later date'
      and v_row.expected_at >= v_row.ordered_at
      and (select count(*) from public.purchase_items i where i.purchase_id = v_row.id) = 1
    );
  exception when others then
    insert into s5b_log values ('S05 head-only edit on a placed order', 'accepted', sqlerrm, false);
  end;

  -- ---- S06 the rule this migration exists for ----------------------------

  begin
    v_row := public.update_purchase(
      v_draft.id,
      p_supplier  => v_draft.supplier,
      p_lines     => jsonb_build_array(
        jsonb_build_object('item_id',
          (select i.id from public.purchase_items i where i.purchase_id = v_draft.id limit 1),
          'sku', v_product.sku, 'qty', 999, 'unit_cost', 12.50)),
      p_discount => v_draft.discount, p_freight => v_draft.freight,
      p_tax_rate => v_draft.tax_rate, p_reference => v_draft.reference,
      p_note => v_draft.note, p_expected_at => v_draft.expected_at
    );
    insert into s5b_log values ('S06 re-line a placed order', 'refused',
      'ALLOWED, which is exactly the hole this migration closes', false);
  exception when others then
    insert into s5b_log values ('S06 re-line a placed order', 'refused for the lines',
      left(sqlerrm, 84), position('its lines are what' in sqlerrm) > 0);
  end;

  -- The same order, the same lines, one different number in the terms.
  begin
    v_row := public.update_purchase(
      v_draft.id,
      p_supplier  => v_draft.supplier,
      p_lines     => v_asis,
      p_discount  => 99,
      p_freight   => v_draft.freight,
      p_tax_rate  => v_draft.tax_rate,
      p_reference => v_draft.reference,
      p_note      => v_draft.note,
      p_expected_at => v_draft.expected_at
    );
    insert into s5b_log values ('S07 change a placed order''s discount', 'refused',
      'ALLOWED, so the bill the supplier holds and the one on file diverge', false);
  exception when others then
    insert into s5b_log values ('S07 change a placed order''s discount', 'refused for the terms',
      left(sqlerrm, 84), position('was quoted' in sqlerrm) > 0);
  end;

  -- And a supplier the order never went to, on the seeded order nobody has touched.
  begin
    v_row := public.update_purchase(
      v_open,
      p_supplier  => 'A supplier this order never went to',
      p_lines     => v_asis_open,
      p_discount  => v_seeded.discount,
      p_freight   => v_seeded.freight,
      p_tax_rate  => v_seeded.tax_rate,
      p_reference => v_seeded.reference,
      p_note      => v_seeded.note,
      p_expected_at => v_seeded.expected_at
    );
    insert into s5b_log values ('S08 switch a placed order''s supplier', 'refused', 'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S08 switch a placed order''s supplier', 'refused for the supplier',
      left(sqlerrm, 84), position('it stays with' in sqlerrm) > 0);
  end;

  -- ---- S09 pay it, up to what it owes ------------------------------------

  begin
    v_row := public.record_purchase_payment(
      v_draft.id, p_amount => 25, p_method => 'bank', p_note => 'part payment'
    );
    insert into s5b_log values (
      'S09 record a payment', 'one event of 25 on 125, 100 left, no stock moved',
      format('%s payment(s), %s on it, %s left, %s movement(s) naming it, by "%s"',
        jsonb_array_length(v_row.payments),
        (select sum((e ->> 'amount')::numeric) from jsonb_array_elements(v_row.payments) e),
        v_row.total - (select sum((e ->> 'amount')::numeric) from jsonb_array_elements(v_row.payments) e),
        (select count(*) from public.stock_movements m
          where m.business_id = v_business and m.reference = v_row.po),
        coalesce(v_row.payments -> 0 ->> 'user', '(none)')),
      jsonb_array_length(v_row.payments) = 1
      and v_row.total = 125.00
      and (select sum((e ->> 'amount')::numeric) from jsonb_array_elements(v_row.payments) e) = 25
      and (v_row.payments -> 0 ->> 'method') = 'bank'
      and coalesce(v_row.payments -> 0 ->> 'note', '') = 'part payment'
      and coalesce(v_row.payments -> 0 ->> 'user', '') <> ''
      and (v_row.payments -> 0 ->> 'id')::int = 1
      and v_product.quantity = (select p.quantity from public.products p where p.id = v_product.id)
    );
  exception when others then
    insert into s5b_log values ('S09 record a payment', 'succeeded', sqlerrm, false);
  end;

  begin
    v_row := public.record_purchase_payment(v_draft.id, p_amount => 5000, p_method => 'bank');
    insert into s5b_log values ('S10 pay more than is owed', 'refused, naming 100.00',
      'ALLOWED, so a row can show more paid than it owes', false);
  exception when others then
    insert into s5b_log values ('S10 pay more than is owed', 'refused, naming 100.00',
      left(sqlerrm, 84), position('is still owed on' in sqlerrm) > 0
                           and position('100.00' in sqlerrm) > 0);
  end;

  begin
    v_row := public.record_purchase_payment(v_draft.id, p_amount => 10, p_method => 'carrier-pigeon');
    insert into s5b_log values ('S11 an unknown payment method', 'refused', 'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S11 an unknown payment method', 'refused',
      left(sqlerrm, 84), position('not a payment method' in sqlerrm) > 0);
  end;

  -- ---- S12 receive, which has never run against a row before -------------

  v_before := (select p.quantity from public.products p where p.id = v_product.id);
  v_mark := v_before;

  begin
    v_row := public.receive_purchase(
      v_draft.id,
      p_lines    => jsonb_build_array(jsonb_build_object(
        'item_id',
                      (select i.id from public.purchase_items i
                        where i.purchase_id = v_draft.id limit 1),
                      'qty', 3)),
      p_note     => 'three of ten, one pallet short',
      p_location => v_product.warehouse,
      p_grn      => 'SMK-GRN-1'
    );
    v_after := (select p.quantity from public.products p where p.id = v_product.id);

    insert into s5b_log values (
      'S12 receive three units', 'shelf +3, line raised, one receipt filed, one movement',
      format('on-hand %s->%s, %s of 10 received, %s receipt(s), %s movement ref(s), %s still owed',
        v_before, v_after,
        (select i.qty_received from public.purchase_items i
          where i.purchase_id = v_draft.id limit 1),
        jsonb_array_length(v_row.receipts),
        coalesce(array_length(v_row.movement_refs, 1), 0),
        v_row.total - (select sum((e ->> 'amount')::numeric) from jsonb_array_elements(v_row.payments) e)),
      v_after = v_before + 3
      and (select i.qty_received from public.purchase_items i
            where i.purchase_id = v_draft.id limit 1) = 3
      and jsonb_array_length(v_row.receipts) = 1
      and (v_row.receipts -> 0 ->> 'grn') = 'SMK-GRN-1'
      and (v_row.receipts -> 0 ->> 'note') = 'three of ten, one pallet short'
      and (v_row.receipts -> 0 ->> 'units')::int = 3
      and coalesce(v_row.receipts -> 0 ->> 'user', '') <> ''
      and jsonb_array_length(coalesce((v_row.receipts -> 0 -> 'lines'), '[]'::jsonb)) = 1
      and coalesce(array_length(v_row.movement_refs, 1), 0) = 1
      -- The reference the receipt carries is a real ledger row, saying the same thing.
      and (select count(*) from public.stock_movements m
            where m.business_id = v_business and m.ref = any (v_row.movement_refs)) = 1
      and v_row.received_at is not null
      and v_row.total = 125.00
      and exists (select 1 from public.stock_movements m
                   where m.business_id = v_business
                     and m.reference = v_row.po
                     and m.type = 'in'
                     and m.delta = 3
                     and m.new_quantity = v_after
                     and m.sku = v_product.sku
                     and m.reason like '%SMK-GRN-1%')
      -- A document and its ledger entries agree about when: both are today.
      and (v_row.receipts -> 0 ->> 'at')::timestamptz::date = current_date
    );
  exception when others then
    insert into s5b_log values ('S12 receive three units', 'succeeded', sqlerrm, false);
  end;

  -- ---- S13 the receipt door's own refusals --------------------------------

  begin
    v_row := public.receive_purchase(
      v_draft.id,
      p_lines => jsonb_build_array(jsonb_build_object(
        'item_id', (select i.id from public.purchase_items i
                     where i.purchase_id = v_draft.id limit 1), 'qty', 3)),
      p_grn => 'SMK-GRN-1'
    );
    insert into s5b_log values ('S13 book the same delivery note twice', 'refused',
      'ALLOWED, so one pallet was counted twice', false);
  exception when others then
    v_after := (select p.quantity from public.products p where p.id = v_product.id);
    insert into s5b_log values ('S13 book the same delivery note twice',
      'refused, and the shelf did not move again',
      format('%s (on-hand still %s, %s receipt(s))', left(sqlerrm, 44), v_after,
        (select jsonb_array_length(p.receipts) from public.purchases p where p.id = v_draft.id)),
      position('already booked' in sqlerrm) > 0 and v_after = v_mark + 3);
  end;

  begin
    v_row := public.receive_purchase(
      v_draft.id,
      p_lines => jsonb_build_array(jsonb_build_object(
        'item_id', (select i.id from public.purchase_items i
                     where i.purchase_id = v_draft.id limit 1), 'qty', 900)),
      p_grn => 'SMK-GRN-2'
    );
    insert into s5b_log values ('S14 receive more than was ordered', 'refused naming the 7 left',
      'ALLOWED, so the shelf holds crates nobody bought', false);
  exception when others then
    v_after := (select p.quantity from public.products p where p.id = v_product.id);
    insert into s5b_log values ('S14 receive more than was ordered', 'refused naming the 7 left',
      format('%s (on-hand still %s)', left(sqlerrm, 58), v_after),
      position('still outstanding on' in sqlerrm) > 0
      and position('7 of' in sqlerrm) > 0
      and v_after = v_mark + 3);
  end;

  begin
    v_row := public.receive_purchase(
      v_draft.id,
      p_lines => jsonb_build_array(jsonb_build_object('sku', v_second.sku, 'qty', 1)),
      p_grn => 'SMK-GRN-3'
    );
    insert into s5b_log values ('S15 deliver a line that was never ordered', 'refused',
      'ALLOWED, so stock arrived for a product the order never quoted', false);
  exception when others then
    insert into s5b_log values ('S15 deliver a line that was never ordered', 'refused',
      left(sqlerrm, 84), position('was never ordered on' in sqlerrm) > 0);
  end;

  -- ---- S16 the payload guards ---------------------------------------------

  begin
    v_row := public.update_purchase(
      v_open, p_supplier => v_seeded.supplier,
      p_lines => jsonb_build_object('not', 'a list'),
      p_discount => v_seeded.discount, p_freight => v_seeded.freight,
      p_tax_rate => v_seeded.tax_rate, p_reference => v_seeded.reference,
      p_note => v_seeded.note, p_expected_at => v_seeded.expected_at
    );
    insert into s5b_log values ('S16 lines that are not a list', 'refused', 'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S16 lines that are not a list', 'refused before it looked',
      left(sqlerrm, 84), position('list of objects' in sqlerrm) > 0);
  end;

  begin
    v_row := public.update_purchase(
      v_open, p_supplier => '', p_lines => v_asis_open,
      p_discount => v_seeded.discount, p_freight => v_seeded.freight,
      p_tax_rate => v_seeded.tax_rate, p_reference => v_seeded.reference,
      p_note => v_seeded.note, p_expected_at => v_seeded.expected_at
    );
    insert into s5b_log values ('S17 an order with no supplier', 'refused', 'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S17 an order with no supplier', 'refused',
      left(sqlerrm, 84), position('name the supplier' in sqlerrm) > 0);
  end;

  begin
    v_row := public.update_purchase(
      v_open, p_supplier => 'A Name Not On The Master', p_lines => v_asis_open,
      p_discount => v_seeded.discount, p_freight => v_seeded.freight,
      p_tax_rate => v_seeded.tax_rate, p_reference => v_seeded.reference,
      p_note => v_seeded.note, p_expected_at => v_seeded.expected_at
    );
    insert into s5b_log values ('S18 a supplier nobody is on file for', 'refused', 'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S18 a supplier nobody is on file for',
      'refused as a placed order, before the master is even consulted',
      left(sqlerrm, 84), position('it stays with' in sqlerrm) > 0);
  end;

  -- ---- S19 what a date may and may not be --------------------------------
  --
  -- An overdue order is not a broken one: a promised day that has simply passed
  -- stays exactly as typed, because that is what the overdue watch counts. Nudging
  -- it to today would quietly un-overdue it.

  begin
    if v_seeded.expected_at is not null and v_seeded.expected_at < now() then
      v_row := public.update_purchase(
        v_open, p_supplier => v_seeded.supplier, p_lines => v_asis_open,
        p_discount => v_seeded.discount, p_freight => v_seeded.freight,
        p_tax_rate => v_seeded.tax_rate, p_reference => v_seeded.reference,
        p_note => 'left overdue on purpose', p_expected_at => v_seeded.expected_at
      );
      insert into s5b_log values ('S19 keep a date that has already passed',
        'stored unchanged, not nudged to today',
        format('%s still promises %s (%s)', v_row.po,
          to_char(v_row.expected_at, 'YYYY-MM-DD'),
          case when v_row.expected_at = v_seeded.expected_at then 'identical' else 'MOVED WRONG' end),
        v_row.expected_at = v_seeded.expected_at and v_row.note = 'left overdue on purpose');
    else
      insert into s5b_log values ('S19 keep a date that has already passed', 'skipped',
        format('%s is not overdue, so there was nothing to hold still', v_seeded.po), true);
    end if;
  exception when others then
    insert into s5b_log values ('S19 keep a date that has already passed', 'accepted', sqlerrm, false);
  end;

  begin
    v_row := public.update_purchase(
      v_open, p_supplier => v_seeded.supplier, p_lines => v_asis_open,
      p_discount => v_seeded.discount, p_freight => v_seeded.freight,
      p_tax_rate => v_seeded.tax_rate, p_reference => v_seeded.reference,
      p_note => v_seeded.note,
      p_expected_at => (v_seeded.ordered_at - interval '10 days')
    );
    insert into s5b_log values ('S20 promise a delivery before the order', 'refused in words',
      'ALLOWED, so the buyer would have met a constraint name instead of a sentence', false);
  exception when others then
    insert into s5b_log values ('S20 promise a delivery before the order', 'refused in words',
      left(sqlerrm, 84), position('cannot be promised before it' in sqlerrm) > 0);
  end;

  -- ---- S21 a reference two orders would share ----------------------------

  if v_ref is not null then
    begin
      v_row := public.update_purchase(
        v_open, p_supplier => v_seeded.supplier, p_lines => v_asis_open,
        p_discount => v_seeded.discount, p_freight => v_seeded.freight,
        p_tax_rate => v_seeded.tax_rate, p_reference => v_ref,
        p_note => v_seeded.note, p_expected_at => v_seeded.expected_at
      );
      insert into s5b_log values ('S21 a reference another order carries', 'refused',
        format('ALLOWED, so %s is now on two orders', v_ref), false);
    exception when others then
      insert into s5b_log values ('S21 a reference another order carries', 'refused',
        left(sqlerrm, 84), position('already on another purchase order' in sqlerrm) > 0);
    end;
  else
    insert into s5b_log values ('S21 a reference another order carries', 'skipped',
      'no second reference on the register to collide with', true);
  end if;

  -- ---- S22 receive the rest of the seeded order, line by line ------------
  --
  -- The one multi-line delivery in this file, because a receipt that lands three
  -- crates on three products is three ledger entries and the door has to keep all
  -- three honest.

  begin
    select coalesce(sum(i.qty_ordered - i.qty_received), 0),
           coalesce(jsonb_agg(jsonb_build_object('item_id', i.id,
                                                 'qty', i.qty_ordered - i.qty_received)
                              order by i.position)
                    filter (where i.qty_ordered > i.qty_received), '[]'::jsonb)
      into v_units, v_rest
      from public.purchase_items i
     where i.purchase_id = v_open;

    v_before := (select coalesce(sum(p.quantity), 0) from public.products p
                  where p.business_id = v_business
                    and p.id in (select i.product_id from public.purchase_items i
                                  where i.purchase_id = v_open));

    if v_units = 0 then
      insert into s5b_log values ('S22 receive every unit still outstanding', 'skipped',
        format('%s has nothing left to receive', v_seeded.po), true);
    else
      v_row := public.receive_purchase(v_open, v_rest, p_note => 'the balance, all at once',
                                       p_grn => 'SMK-FULL');
      v_after := (select coalesce(sum(p.quantity), 0) from public.products p
                   where p.business_id = v_business
                     and p.id in (select i.product_id from public.purchase_items i
                                   where i.purchase_id = v_open));

      insert into s5b_log values (
        'S22 receive every unit still outstanding', 'shelf up by exactly that, every line closed',
        format('%s unit(s) across %s line(s): on-hand %s->%s, %s receipt(s), %s movement ref(s)',
          v_units, jsonb_array_length(v_rest), v_before, v_after,
          jsonb_array_length(v_row.receipts), coalesce(array_length(v_row.movement_refs, 1), 0)),
        v_after = v_before + v_units
        and jsonb_array_length(v_row.receipts) = 1
        and coalesce(array_length(v_row.movement_refs, 1), 0) = jsonb_array_length(v_rest)
        and (select count(*) from public.stock_movements m
              where m.business_id = v_business and m.ref = any (v_row.movement_refs))
            = jsonb_array_length(v_rest)
        and (select count(*) from public.purchase_items i
              where i.purchase_id = v_open and i.qty_received < i.qty_ordered) = 0
        and (select coalesce(sum(i.qty_received), 0) from public.purchase_items i
              where i.purchase_id = v_open)
          = (select coalesce(sum(i.qty_ordered), 0) from public.purchase_items i
              where i.purchase_id = v_open)
      );
    end if;
  exception when others then
    insert into s5b_log values ('S22 receive every unit still outstanding', 'succeeded',
      sqlerrm, false);
  end;

  -- ---- S23 cancel an order that has fully landed -------------------------

  begin
    v_row := public.cancel_purchase(v_open, p_reason => 'too late, it is all here');
    insert into s5b_log values ('S23 cancel an order that has fully landed', 'refused',
      'ALLOWED, so the register would stop owing for goods it says arrived', false);
  exception when others then
    insert into s5b_log values ('S23 cancel an order that has fully landed',
      'refused, pointing at a stock return',
      left(sqlerrm, 84), position('fully received' in sqlerrm) > 0
                         and position('stock return' in sqlerrm) > 0);
  end;

  -- ---- S24 cancel the partial order, goods and money already on it -------

  begin
    v_row := public.cancel_purchase(v_draft.id, p_reason => 'supplier could not deliver the rest');
    v_after := (select p.quantity from public.products p where p.id = v_product.id);
    insert into s5b_log values (
      'S24 cancel it', 'cancelled_at set, the three units still on the shelf',
      format('reason "%s", on-hand %s, %s line(s) kept, %s payment(s) kept, %s receipt(s) kept',
        left(v_row.cancel_reason, 22), v_after,
        (select count(*) from public.purchase_items i where i.purchase_id = v_row.id),
        jsonb_array_length(v_row.payments), jsonb_array_length(v_row.receipts)),
      v_row.cancelled_at is not null
      and v_row.cancel_reason = 'supplier could not deliver the rest'
      and v_after = v_mark + 3
      and jsonb_array_length(v_row.receipts) = 1
      and jsonb_array_length(v_row.payments) = 1
      and v_row.total = 125.00
      and (select count(*) from public.purchase_items i where i.purchase_id = v_row.id) = 1
      -- Cancelling writes no ledger entry of its own: the goods stay, and a stock
      -- return is the honest way to send them back.
      and not exists (select 1 from public.stock_movements m
                       where m.business_id = v_business and m.type = 'out'
                         and m.reference = v_row.po)
    );
  exception when others then
    insert into s5b_log values ('S24 cancel it', 'succeeded', sqlerrm, false);
  end;

  -- An order stopped after it landed still owes for what landed: paying it is
  -- correct, and refusing it would lose the debt for three crates on the shelf.
  begin
    v_row := public.record_purchase_payment(v_draft.id, p_amount => 5, p_method => 'cash');
    insert into s5b_log values ('S25 pay a cancelled order that took delivery', 'accepted',
      format('%s payment(s) now, %s on it against %s owed',
        jsonb_array_length(v_row.payments),
        (select sum((e ->> 'amount')::numeric) from jsonb_array_elements(v_row.payments) e),
        v_row.total),
      jsonb_array_length(v_row.payments) = 2
      and (v_row.payments -> 1 ->> 'id')::int = 2);
  exception when others then
    insert into s5b_log values ('S25 pay a cancelled order that took delivery', 'accepted',
      sqlerrm, false);
  end;

  begin
    v_row := public.update_purchase(v_draft.id, p_supplier => v_draft.supplier,
      p_lines => v_asis, p_discount => v_draft.discount, p_freight => v_draft.freight,
      p_tax_rate => v_draft.tax_rate, p_reference => v_draft.reference,
      p_note => 'x', p_expected_at => v_draft.expected_at);
    insert into s5b_log values ('S26 edit a cancelled order', 'refused', 'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S26 edit a cancelled order', 'refused',
      left(sqlerrm, 84), position('is cancelled' in sqlerrm) > 0);
  end;

  -- ---- S27 the guards a browser cannot reach by clicking ------------------

  begin
    v_fresh := (public.raise_purchase(
      p_supplier => v_draft.supplier,
      p_lines    => jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'qty', 2)),
      p_place    => true,
      p_deposit  => 4)).id;
    v_row := public.place_purchase(v_fresh);
    insert into s5b_log values ('S27 place an order that is already out', 'refused',
      'ALLOWED, which would move the day it went out', false);
  exception when others then
    insert into s5b_log values ('S27 place an order that is already out', 'refused',
      left(sqlerrm, 84), position('already placed' in sqlerrm) > 0);
  end;

  begin
    v_fresh := (public.raise_purchase(
      p_supplier => v_draft.supplier,
      p_lines    => jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'qty', 2)),
      p_place    => true)).id;
    v_row := public.cancel_purchase(v_fresh, p_reason => 'stopped once');
    v_row := public.cancel_purchase(v_fresh, p_reason => 'stopped twice');
    insert into s5b_log values ('S28 cancel the same order twice', 'second one refused',
      'ALLOWED, so the reason on file is whichever was typed last', false);
  exception when others then
    insert into s5b_log values ('S28 cancel the same order twice', 'second one refused',
      left(sqlerrm, 84), position('already cancelled' in sqlerrm) > 0);
  end;

  begin
    v_fresh := (public.raise_purchase(
      p_supplier => v_draft.supplier,
      p_lines    => jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'qty', 2)),
      p_place    => true)).id;
    v_row := public.cancel_purchase(v_fresh, p_reason => '   ');
    insert into s5b_log values ('S29 cancel without a reason', 'refused',
      'ALLOWED, which leaves a cancellation nobody can explain', false);
  exception when others then
    insert into s5b_log values ('S29 cancel without a reason', 'refused',
      left(sqlerrm, 84), position('needs a reason' in sqlerrm) > 0);
  end;

  -- A draft cannot be cancelled at all: purchases_lifecycle_is_coherent says a
  -- cancellation cannot un-send an order that was never placed. The register never
  -- offers the action, so this is the door refusing it in words instead.
  begin
    v_fresh := (public.raise_purchase(
      p_supplier => v_draft.supplier,
      p_lines    => jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'qty', 1)),
      p_place    => false)).id;
    v_row := public.cancel_purchase(v_fresh, p_reason => 'thrown away');
    insert into s5b_log values ('S30 cancel a draft', 'refused in words, not by a constraint',
      'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S30 cancel a draft', 'refused in words, not by a constraint',
      left(sqlerrm, 84), position('still a draft' in sqlerrm) > 0);
  end;

  begin
    v_fresh := (public.raise_purchase(
      p_supplier => v_draft.supplier,
      p_lines    => jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'qty', 1)),
      p_place    => false)).id;
    v_row := public.record_purchase_payment(v_fresh, p_amount => 5, p_method => 'cash');
    insert into s5b_log values ('S31 pay a draft', 'refused',
      'ALLOWED, so a draft owed money it never promised', false);
  exception when others then
    insert into s5b_log values ('S31 pay a draft', 'refused',
      left(sqlerrm, 84), position('still a draft' in sqlerrm) > 0);
  end;

  begin
    v_row := public.receive_purchase(v_draft.id,
      p_lines => jsonb_build_array(jsonb_build_object('sku', v_product.sku, 'qty', 1)),
      p_grn => 'SMK-GRN-9');
    insert into s5b_log values ('S32 receive against a cancelled order', 'refused', 'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S32 receive against a cancelled order', 'refused',
      left(sqlerrm, 84), position('was cancelled, so it cannot take a delivery' in sqlerrm) > 0);
  end;

  begin
    v_row := public.place_purchase(999999999);
    insert into s5b_log values ('S33 place an order that is not here', 'refused by id',
      'ALLOWED', false);
  exception when others then
    insert into s5b_log values ('S33 place an order that is not here', 'refused by id',
      left(sqlerrm, 84), position('no purchase order' in sqlerrm) > 0);
  end;

  -- ---- S34 the seeded cancellation, which took a deposit and no goods -----

  if v_gone is not null then
    begin
      v_row := public.record_purchase_payment(v_gone, p_amount => 1, p_method => 'bank');
      insert into s5b_log values ('S34 pay a cancelled order that landed nothing', 'refused',
        format('ALLOWED, so %s owes for crates that never came', v_row.po), false);
    exception when others then
      insert into s5b_log values ('S34 pay a cancelled order that landed nothing',
        'refused in words', left(sqlerrm, 84),
        position('cancelled before anything arrived' in sqlerrm) > 0);
    end;

    begin
      v_row := public.receive_purchase(v_gone,
        p_lines => jsonb_build_array(jsonb_build_object('sku', v_product.sku, 'qty', 1)));
      insert into s5b_log values ('S35 deliver against the seeded cancellation', 'refused',
        'ALLOWED', false);
    exception when others then
      insert into s5b_log values ('S35 deliver against the seeded cancellation', 'refused',
        left(sqlerrm, 84), position('was cancelled' in sqlerrm) > 0);
    end;
  else
    insert into s5b_log values ('S34 pay a cancelled order that landed nothing', 'skipped',
      'no cancelled order on the register', true);
  end if;

  -- ---- S36 placing an order whose promise is already past -----------------
  --
  -- Set up the way a real abandoned draft looks: raised days ago, promised for a
  -- day that has since gone. Placing it re-dates the order, which would strand the
  -- promise behind it and break purchases_lifecycle_is_coherent, so the door nudges
  -- the promise to now. That nudge is the one place this migration moves a date the
  -- buyer did not type, and it is the only case it can reach.

  begin
    v_fresh := (public.raise_purchase(
      p_supplier => v_draft.supplier,
      p_lines    => jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'qty', 5)),
      p_place    => false)).id;

    update public.purchases
       set ordered_at = now() - interval '5 days',
           expected_at = now() - interval '3 days'
     where id = v_fresh;

    v_row := public.place_purchase(v_fresh);
    insert into s5b_log values ('S36 place a draft whose promise has passed',
      'placed, promise nudged to today rather than refused',
      format('ordered %s, expected %s (%s)', to_char(v_row.ordered_at, 'YYYY-MM-DD'),
        to_char(v_row.expected_at, 'YYYY-MM-DD'),
        case when v_row.expected_at >= v_row.ordered_at then 'coherent' else 'BEHIND WRONG' end),
      v_row.placed_at is not null
      and v_row.expected_at >= v_row.ordered_at
      and v_row.expected_at::date = current_date);
  exception when others then
    insert into s5b_log values ('S36 place a draft whose promise has passed', 'succeeded',
      sqlerrm, false);
  end;

end;
$$;

-- ---- 2. What it proved, folded into ONE grid ------------------------------
--
-- The Supabase SQL editor shows only the *last* result set of a run, so a file that
-- ends with three selects gets two of them thrown away and the user sees only the
-- figures row. Everything worth reading is therefore inserted into s5b_log and
-- emitted once, failures first, so a single screenshot answers both files.

-- 2a. The migration's catalog census, re-read here so the same grid proves the doors
--     exist and that they actually run. Pl/pgSQL parses a function body lazily,
--     statement by statement, so a clean apply proves nothing on its own.
insert into s5b_log (step, expected, got, ok)
  select v.what, v.want,
         case when v.got = v.want then 'ok'
              else 'found ' || coalesce(v.got, 'nothing') end,
         v.got = v.want
    from (values
      ('c1 place_purchase exists',
       (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'place_purchase'), '1'),
      ('c2 update_purchase takes the whole form (9 args)',
       (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'update_purchase' and p.pronargs = 9), '1'),
      ('c3 record_purchase_payment exists',
       (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'record_purchase_payment'), '1'),
      ('c4 cancel_purchase exists',
       (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'cancel_purchase'), '1'),
      ('c5 all four granted to authenticated',
       (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.proname in ('place_purchase', 'update_purchase', 'record_purchase_payment', 'cancel_purchase')
           and has_function_privilege('authenticated', p.oid, 'execute')), '4'),
      ('c6 the register has six doors in all',
       (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.proname in ('raise_purchase', 'receive_purchase', 'place_purchase', 'update_purchase',
                             'record_purchase_payment', 'cancel_purchase')), '6'),
      ('c7 each returns the whole order row',
       (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.proname in ('raise_purchase', 'receive_purchase', 'place_purchase', 'update_purchase',
                             'record_purchase_payment', 'cancel_purchase')
           -- prorettype, not pg_get_function_result(): that function drops the schema
           -- qualifier whenever the type resolves through the current search_path, so
           -- against schema=public it answers 'purchases' and the comparison came back 0.
           and p.prorettype = 'public.purchases'::regtype), '6')
    ) as v (what, got, want);

-- 2b. How many steps actually reported in. Every block writes at least one row, so a
--     count short of 36 means the do block stopped early rather than that a door is
--     broken -- the two look identical from the outside and only differ here. Counted
--     by step number, not by rows: S01 files a fixture row alongside its verdict.
insert into s5b_log (step, expected, got, ok)
  select 'c8 all thirty-six steps reported', '36',
         (select count(distinct left(step, 3))::text from s5b_log where step like 'S%'),
         (select count(distinct left(step, 3)) from s5b_log where step like 'S%') = 36;

-- 2c. Four steps stand down when their fixture is not on the register: S19 (no order
--     promised in the past), S21 (no second order to collide with), S22 (no placed
--     order still outstanding) and S34 (no cancelled order that landed nothing). A
--     stand-down writes no wrong and is honest about itself, but it is not a test -- so
--     it is counted here and its rows are shown in the grid. A run that skipped S22 has
--     never booked a multi-line delivery, which is the difference between proving the
--     receipt door and admiring it.
insert into s5b_log (step, expected, got, ok)
  select 'c9 steps that stood down', 'none',
         coalesce((select string_agg(l.step, '  +  ' order by l.step) from s5b_log l
                    where l.expected = 'skipped'), 'none, every step ran'),
         (select count(*) from s5b_log where expected = 'skipped') = 0;

-- 2d. Where the register stands *inside* the transaction, before the rollback: more
--     orders than the seed wrote, more ledger entries than the catalog opened with,
--     and the first SKU holding crates it did not have. A row of passes that leaves
--     these figures at the seed's values would mean nothing was actually written.
insert into s5b_log (step, expected, got, ok)
  select 'f1 register inside the transaction',
         'above the seed: 14 orders / 25 lines / 2 cancelled',
         format('orders %s, lines %s, first sku on hand %s, ledger %s, cancelled %s',
                (select count(*) from public.purchases),
                (select count(*) from public.purchase_items),
                (select quantity from public.products order by id limit 1),
                (select count(*) from public.stock_movements),
                (select count(*) from public.purchases where cancelled_at is not null)),
         (select count(*) from public.purchases) > 14
         and (select count(*) from public.stock_movements) > 0;

-- 2e. The verdict, as the last row so it sits at the bottom of whichever group it is
--     in. "rows" counts those logged before it: 37 step rows across 36 numbered steps,
--     7 census, the step count, the stand-downs, the figures.
insert into s5b_log (step, expected, got, ok)
  select 'Z VERDICT', 'zero failures',
         format('%s failures, %s passes, %s rows', count(*) filter (where not ok),
                count(*) filter (where ok), count(*)),
         count(*) filter (where not ok) = 0
    from s5b_log;

-- Only the rows that need reading are listed: every failure, every stand-down, plus the
-- step count, the stand-down tally, the figures and the verdict. A run where nothing is
-- wrong and nothing was skipped therefore shows four rows.
select case when l.ok then 'pass' else 'FAIL' end as verdict,
       l.step                                     as door,
       l.expected                                 as expected,
       l.got                                      as what_happened
  from s5b_log l
 where not l.ok or l.expected = 'skipped'
    or l.step like 'c8%' or l.step like 'c9%' or l.step like 'f1%' or l.step like 'Z%'
 order by l.ok, l.ctid;

rollback;

-- 2f. Run .check-rollback.sql on its own afterwards, as a second check: nothing here
--     was kept. Expect 14 / 25 / 3146 / 2, exactly the seed's figures. Paste it as its
--     own run, because it is the last result set of its own batch.
--
-- select (select count(*) from public.purchases)                                as orders,
--        (select count(*) from public.purchase_items)                           as lines,
--        (select coalesce(sum(quantity), 0) from public.products)                as units_on_hand,
--        (select count(*) from public.purchases where cancelled_at is not null)  as cancelled;
