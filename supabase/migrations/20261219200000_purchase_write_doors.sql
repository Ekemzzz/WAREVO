-- =============================================================================
--  The purchase write doors: raise_purchase(), and receive_purchase() filing
--  the delivery it books
--  Depends on 20261219000000_core_inventory.sql.
-- =============================================================================
/**
 * WHY THIS FILE EXISTS
 *
 * The core schema defined the tables, the ledger and one purchase-side door.
 * Wiring the register in the app found two gaps in it, and both are the same
 * kind of gap: a fact that has to land with the units, and had no way to.
 *
 * 1. THERE WAS NO WAY TO RAISE AN ORDER.
 *
 *    purchases and purchase_items are writable under row level security, so a
 *    client could insert both. It would take two statements, and a failure
 *    between them leaves an order with no lines or lines with no order. A
 *    placed order cannot even be cleaned up afterwards: purchases_delete only
 *    allows a row with placed_at is null, which is right (a sent order is a
 *    record) and makes the half-written order permanent. record_sale() solved
 *    the identical problem for invoices by taking the lines as jsonb and writing
 *    the document and its lines in one transaction. raise_purchase() is the same
 *    door for the buying side, and it takes the PO from next_po() rather than
 *    from the browser, so two buyers raising an order at the same moment cannot
 *    both be handed PO-133.
 *
 * 2. NOTHING WROTE purchases.receipts.
 *
 *    The column is commented as "goods receipt events, each naming its lines",
 *    and the register renders exactly that: a list of deliveries, each with its
 *    note number, its date, who booked it and which ledger entries it raised.
 *    receive_purchase() raised the line balances, posted the movements and
 *    stamped received_at, and appended nothing to receipts. So an order received
 *    against the real database would count the units correctly and then show no
 *    delivery behind them, which is the one thing the detail sheet exists to
 *    answer. p_note was accepted and never used.
 *
 *    The event is written inside this function rather than by the app after it,
 *    for the reason the whole schema gives: the purchase row is locked FOR UPDATE
 *    here, so the append happens in the same transaction as the movement that
 *    justifies it. An UPDATE from the client afterwards could be lost between two
 *    clerks receiving at once, and would leave the shelf raised by a delivery
 *    nobody filed.
 *
 * THE FIFTH PARAMETER, AND WHY THE DATE IS NOT ONE
 *
 *    p_grn lets the buyer's own goods-receipt number in, because the delivery
 *    note on the desk is the authority and the register's GRN-nnn is only the
 *    fallback when nobody typed one.
 *
 *    There is deliberately no p_received_at. The register's receive form offers a
 *    date, and the honest answer is that the database cannot honour it:
 *    post_stock_movement() stamps occurred_at = now() and nothing else can write
 *    that column, so a back-dated receipt would put units on the shelf today and
 *    claim they arrived last Tuesday. A document and its ledger entries must
 *    agree about when, so the whole receipt is booked on the day it is entered.
 *    The app refuses a dated delivery while this is true rather than ignoring the
 *    date, which is a change of behaviour on that form, not a secret.
 *
 * RUN IT
 *
 * Whole file, in one go. Idempotent: create or replace, one drop of the old
 * four-argument signature, grants restated. Nothing here touches a row.
 */

-- ---- 1. Raising an order --------------------------------------------------

/**
 * Files a purchase order and its lines as one document. No quantity moves: an
 * order is a promise about stock that has not arrived, and receive_purchase()
 * remains the only writer of the shelf.
 *
 * SECURITY INVOKER, like every door here. The buyer needs purchases.manage
 * through the policies on purchases and purchase_items, and a line naming a SKU
 * this workspace does not carry is refused before anything is written.
 */
create or replace function public.raise_purchase(
  p_supplier    text,
  p_lines       jsonb,
  p_discount    numeric default 0,
  p_freight     numeric default 0,
  p_tax_rate    numeric default 0,
  p_reference   text    default '',
  p_note        text    default '',
  p_expected_at timestamptz default null,
  p_place       boolean default true,
  p_deposit     numeric default 0,
  p_method      text    default 'bank'
)
returns public.purchases
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_po       text;
  v_supplier text;
  v_actor    text;
  v_subtotal numeric(14, 2) := 0;
  v_discount numeric(14, 2);
  v_freight  numeric(14, 2);
  v_taxable  numeric(14, 2);
  v_tax      numeric(14, 2);
  v_total    numeric(14, 2);
  v_deposit  numeric(14, 2);
  v_rate     numeric(5, 2) := coalesce(p_tax_rate, 0);
  v_expected timestamptz;
  v_line     record;
  v_product  public.products;
  v_row      public.purchases;
  v_position integer := 0;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no order can be raised.'
      using errcode = '25006';
  end if;

  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'The order lines must arrive as a list of objects.'
      using errcode = '22P02';
  end if;

  if not exists (select 1 from jsonb_array_elements(p_lines) limit 1) then
    raise exception 'An order with no lines is not a purchase.'
      using errcode = '22023';
  end if;

  v_supplier := trim(coalesce(p_supplier, ''));
  if v_supplier = '' then
    raise exception 'An order has to name the supplier it goes to.'
      using errcode = '22023';
  end if;

  -- The foreign key would refuse this too, but only after the arithmetic, and a
  -- total computed over an order nobody will receive is a number that invites a
  -- second look. Checked here so the refusal says which name.
  if not exists (
    select 1 from public.suppliers s
     where s.business_id = v_business and s.name = v_supplier
  ) then
    raise exception '"%" is not on this workspace''s supplier master.', v_supplier
      using errcode = 'P0002';
  end if;

  -- Every line has to name something this workspace carries, and the unit count
  -- has to be a whole number above zero: qty_ordered carries the same check as a
  -- constraint, and saying so here names the SKU instead of the constraint.
  if exists (
    select 1 from jsonb_to_recordset(p_lines) as l (product_id bigint, sku text, qty integer)
     where coalesce(l.qty, 0) <= 0
        or not exists (
          select 1 from public.products pp
           where pp.business_id = v_business
             and (pp.id = l.product_id or upper(pp.sku) = upper(coalesce(l.sku, '')))
        )
  ) then
    raise exception 'Every line needs a positive quantity and a SKU this workspace carries.'
      using errcode = '22023';
  end if;

  -- ---- The money, from the lines rather than from the browser --------------
  --
  -- Mirrors poTotals() in src/utils/purchases.js exactly: the discount comes off
  -- the goods, freight is part of what the goods cost so it is taxed with them,
  -- and the rounding happens once. Storing figures the client typed would let a
  -- row disagree with its own lines, which is the demo history's failure that
  -- purchasesService spends an unreconciled column confessing to.
  select coalesce(sum(greatest(coalesce(l.qty, 0), 0) * coalesce(l.unit_cost, pp.cost_price)), 0)
    into v_subtotal
    from jsonb_to_recordset(p_lines)
           as l (product_id bigint, sku text, qty integer, unit_cost numeric)
    cross join lateral (
      select p.cost_price
        from public.products p
       where p.business_id = v_business
         and (p.id = l.product_id
              or (l.product_id is null and upper(p.sku) = upper(coalesce(l.sku, ''))))
       order by p.id
       limit 1
    ) pp;

  v_subtotal := round(v_subtotal, 2);
  v_discount := greatest(0, least(coalesce(p_discount, 0), v_subtotal));
  v_freight  := greatest(0, coalesce(p_freight, 0));
  v_taxable  := round(v_subtotal - v_discount + v_freight, 2);
  v_tax      := round(v_taxable * greatest(v_rate, 0) / 100, 2);
  v_total    := round(v_taxable + v_tax, 2);
  v_deposit  := greatest(0, least(coalesce(p_deposit, 0), v_total));

  if v_deposit > 0 and not p_place then
    raise exception 'A draft owes nothing, so it cannot carry a deposit. Place the order first.'
      using errcode = '22023';
  end if;

  if v_deposit > 0
     and coalesce(p_method, '') not in ('cash', 'card', 'mobile', 'bank', 'account') then
    raise exception '"%" is not a payment method this system records.', coalesce(p_method, '')
      using errcode = '22023';
  end if;

  -- A promise has to be worth something to send. The form refuses it too; the
  -- door refuses it for whatever else calls it.
  if p_place and v_total <= 0 then
    raise exception 'An order that is being placed needs a value.'
      using errcode = '22023';
  end if;

  -- The form records an expected delivery as a day, so the instant that arrives is
  -- the start of it, which for an order expected today is already behind the order
  -- date being stamped now. purchases_lifecycle_is_coherent refuses that, and it is
  -- right to: a delivery cannot be promised before the order exists. Nudging to now
  -- keeps the day the buyer typed and keeps the promise possible, and it is the only
  -- case the shift can reach -- an expected date before today is refused by the form.
  v_expected := case
    when p_expected_at is null then null
    when p_expected_at < now() then now()
    else p_expected_at
  end;

  select coalesce(m.full_name, 'Unknown user')
    into v_actor
    from public.business_members m
   where m.business_id = v_business
     and m.status = 'active'
     and (m.user_id = public.current_user_id()
          or (m.user_id is null and lower(m.email) = public.current_member_email()))
   limit 1;

  -- Drawn before the insert, so a failure costs a gap in the sequence rather than
  -- a re-used number. Gaps are honest: a PO that names two orders is not.
  v_po := public.next_po();

  insert into public.purchases (
    business_id, po, supplier,
    subtotal, discount, freight, tax_rate, tax, total,
    reference, note, ordered_at, placed_at, expected_at,
    payments, recorded_by, placed_by, actor_user_id
  ) values (
    v_business, v_po, v_supplier,
    v_subtotal, v_discount, v_freight, v_rate, v_tax, v_total,
    upper(coalesce(p_reference, '')), coalesce(p_note, ''),
    now(),
    case when p_place then now() else null end,
    v_expected,
    -- The same shape purchasesService writes: an id, an amount, a method, a who.
    -- The register reads these back rather than summing a column, because a
    -- deposit is an event and events keep their own date.
    case
      when v_deposit > 0 then jsonb_build_array(jsonb_build_object(
        'id', 1,
        'amount', v_deposit,
        'method', p_method,
        'at', now(),
        'user', coalesce(v_actor, 'Unknown user'),
        'note', 'Deposit with the supplier'
      ))
      else '[]'::jsonb
    end,
    coalesce(v_actor, ''),
    case when p_place then coalesce(v_actor, '') else '' end,
    public.current_user_id()
  )
  returning * into v_row;

  -- jsonb_array_elements with ordinality rather than jsonb_to_recordset: the line
  -- order has to survive, because purchase_items carries a position and the
  -- printed order is read in it. See record_sale() for the same note.
  for v_line in
    select (t.elem ->> 'product_id')::bigint as product_id,
           t.elem ->> 'sku'                  as sku,
           t.elem ->> 'name'                 as name,
           (t.elem ->> 'qty')::integer       as qty,
           (t.elem ->> 'unit_cost')::numeric as unit_cost
      from jsonb_array_elements(p_lines) with ordinality as t (elem, ord)
     where coalesce((t.elem ->> 'qty')::integer, 0) > 0
     order by t.ord
  loop
    select p.*
      into v_product
      from public.products p
     where p.business_id = v_business
       and (p.id = v_line.product_id
            or (v_line.product_id is null and upper(p.sku) = upper(coalesce(v_line.sku, ''))))
     order by p.id
     limit 1;

    if v_product.id is null then
      raise exception 'The line "%" does not resolve to a product in this workspace.',
        coalesce(v_line.sku, v_line.product_id::text, '(blank)')
        using errcode = 'P0002';
    end if;

    -- The name and the category are the catalog's, copied at the moment of the
    -- order, which is what lets a later rename leave this document alone. The
    -- cost is the buyer's quote, not the catalog's cost price, unless the line
    -- left it blank.
    -- Ordered by the caller's hand, so the printed document lists them as typed.
    v_position := v_position + 1;

    insert into public.purchase_items (
      purchase_id, product_id, sku, product_name, category,
      qty_ordered, qty_received, unit_cost, position
    ) values (
      v_row.id, v_product.id, v_product.sku, v_product.name, v_product.category,
      v_line.qty, 0,
      round(coalesce(v_line.unit_cost, v_product.cost_price), 2),
      v_position
    );
  end loop;

  if v_position = 0 then
    raise exception 'None of the lines carried a quantity, so nothing was ordered.'
      using errcode = '22023';
  end if;

  return v_row;
end;
$$;

comment on function public.raise_purchase(text, jsonb, numeric, numeric, numeric, text, text, timestamptz, boolean, numeric, text) is
  'Files a purchase order and its lines in one transaction, with the money computed from the lines and the PO drawn from next_po(). Writes no stock and no movement.';

-- ---- 2. Receiving an order, and filing the delivery -----------------------

drop function if exists public.receive_purchase(bigint, jsonb, text, text);

/**
 * Books a delivery: ledger entries first, then the line balances, then the order
 * and the receipt event that describes it. Refuses a draft, a cancellation, a line
 * that was never ordered and any quantity that would receive more than was asked
 * for. Same signature as the door it replaces plus the goods-receipt note, so the
 * app's number survives instead of being quietly re-minted.
 */
create or replace function public.receive_purchase(
  p_purchase_id bigint,
  p_lines       jsonb,
  p_note        text default '',
  p_location    text default '',
  p_grn         text default ''
)
returns public.purchases
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_po       public.purchases;
  v_item     public.purchase_items;
  v_product  public.products;
  v_movement public.stock_movements;
  v_line     record;
  v_units    integer := 0;
  v_refs     text[] := '{}'::text[];
  v_lines    jsonb := '[]'::jsonb;
  v_grn      text;
  v_event    jsonb;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so nothing can be received.'
      using errcode = '25006';
  end if;

  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'The receipt must arrive as a list of lines.'
      using errcode = '22P02';
  end if;

  -- Locked so that two people receiving against one order at the same moment
  -- cannot each be told they finished it. The lock is also what makes the
  -- receipts append below safe: nobody can be inside the same order twice.
  select *
    into v_po
    from public.purchases
   where id = p_purchase_id
     and business_id = v_business
   for update;

  if not found then
    raise exception 'There is no purchase order % in this workspace.', p_purchase_id
      using errcode = 'P0002';
  end if;

  if v_po.cancelled_at is not null then
    raise exception '% was cancelled, so it cannot take a delivery.', v_po.po
      using errcode = '23514';
  end if;

  if v_po.placed_at is null then
    raise exception '% is still a draft. Place it before receiving against it.', v_po.po
      using errcode = '23514';
  end if;

  -- The buyer's note number if they brought one, the register's if they did not.
  v_grn := coalesce(
    nullif(trim(p_grn), ''),
    'GRN-' || coalesce(nullif(regexp_replace(v_po.po, '\D', '', 'g'), ''), v_po.id::text)
           || '-' || (jsonb_array_length(v_po.receipts) + 1)
  );

  -- One delivery note, booked twice, is the mistake this whole function is built
  -- to prevent, so the number is refused rather than re-numbered.
  if exists (
    select 1 from jsonb_array_elements(v_po.receipts) as r (entry)
     where lower(coalesce(r.entry ->> 'grn', '')) = lower(v_grn)
  ) then
    raise exception '% is already booked on % as a delivery, so that note has been recorded.', v_grn, v_po.po
      using errcode = '23514';
  end if;

  for v_line in
    select (t.elem ->> 'item_id')::bigint    as item_id,
           (t.elem ->> 'product_id')::bigint as product_id,
           t.elem ->> 'sku'                  as sku,
           (t.elem ->> 'qty')::integer       as qty
      from jsonb_array_elements(p_lines) with ordinality as t (elem, ord)
     where coalesce((t.elem ->> 'qty')::integer, 0) > 0
     order by t.ord
  loop
    -- The line's own row id first. An order may legitimately quote the same SKU
    -- twice at two prices, which a sku match alone cannot tell apart: it would
    -- land both halves on whichever row sorts first and refuse the second as an
    -- over-receipt.
    select pi.*
      into v_item
      from public.purchase_items pi
     where pi.purchase_id = v_po.id
       and (pi.id = v_line.item_id
            or (v_line.item_id is null
                and (pi.product_id = v_line.product_id
                     or upper(pi.sku) = upper(coalesce(v_line.sku, '')))))
     order by pi.position
     limit 1;

    if v_item.id is null then
      raise exception '% was never ordered on %. A delivery needs a line to land against.',
        coalesce(v_line.sku, v_line.item_id::text, '(blank)'), v_po.po
        using errcode = 'P0002';
    end if;

    if v_item.qty_received + v_line.qty > v_item.qty_ordered then
      raise exception 'Only % of % is still outstanding on % (% of % already received). An over-delivery is its own line, not a correction of this one.',
        v_item.qty_ordered - v_item.qty_received, v_item.sku, v_po.po,
        v_item.qty_received, v_item.qty_ordered
        using errcode = '23514';
    end if;

    -- The ledger has to name a catalog row. An item whose product has since been
    -- deleted cannot raise stock, and saying so beats writing a movement that
    -- points at nothing.
    select pp.*
      into v_product
      from public.products pp
     where pp.business_id = v_business
       and (pp.id = coalesce(v_item.product_id, v_line.product_id)
            or upper(pp.sku) = upper(v_item.sku))
     order by pp.id
     limit 1;

    if v_product.id is null then
      raise exception '% is no longer in the catalog, so the units arriving on % cannot be put on a shelf.',
        v_item.sku, v_po.po
        using errcode = 'P0002';
    end if;

    v_movement := public.post_stock_movement(
      p_product_id => v_product.id,
      p_type       => 'in',
      p_quantity   => v_line.qty,
      p_reason     => 'Received on ' || v_po.po || ' from ' || v_po.supplier || ' (' || v_grn || ')',
      p_location   => coalesce(nullif(trim(p_location), ''), v_product.warehouse),
      p_reference  => v_po.po
    );

    update public.purchase_items
       set qty_received = qty_received + v_line.qty,
           product_id = coalesce(product_id, v_product.id)
     where id = v_item.id;

    v_refs := array_append(v_refs, v_movement.ref);
    v_units := v_units + v_line.qty;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'item_id', v_item.id,
      'sku',     v_item.sku,
      'units',   v_line.qty
    ));
  end loop;

  if v_units = 0 then
    raise exception 'Nothing was recorded as arriving on %, so nothing was received.', v_po.po
      using errcode = '22023';
  end if;

  -- The delivery as the register tells it. ids are per order, which is all the
  -- list needs them to be, and the author is the member this session resolved to
  -- rather than a name the client sent.
  v_event := jsonb_build_object(
    'id',       jsonb_array_length(v_po.receipts) + 1,
    'grn',      v_grn,
    'at',       now(),
    'bookedAt', now(),
    'units',    v_units,
    'lines',    v_lines,
    'refs',     to_jsonb(v_refs),
    'user',     coalesce(v_movement.actor_name, 'Unknown user'),
    'note',     trim(coalesce(p_note, ''))
  );

  update public.purchases
     set received_at   = now(),
         movement_refs = movement_refs || v_refs,
         receipts      = receipts || jsonb_build_array(v_event)
   where id = v_po.id
  returning * into v_po;

  return v_po;
end;
$$;

comment on function public.receive_purchase(bigint, jsonb, text, text, text) is
  'Books a delivery: ledger entries first, then the line balances, then the order and the receipt event that names the note, the units and the movements. Refuses a draft, a cancellation, a repeated goods-receipt note and any line that would receive more than was ordered.';

-- ---- 3. Doors stay open to the signed-in member, and only to them ---------

grant execute on function public.raise_purchase(text, jsonb, numeric, numeric, numeric, text, text, timestamptz, boolean, numeric, text) to authenticated;
grant execute on function public.receive_purchase(bigint, jsonb, text, text, text) to authenticated;

-- ---- 4. Read it back ------------------------------------------------------

select * from (values
  ('1 raise_purchase exists',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'raise_purchase'), '1'),
  ('2 receive_purchase signatures',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'receive_purchase'), '1'),
  ('3 receive_purchase takes the grn',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'receive_purchase'
       and p.pronargs = 5), '1'),
  ('4 both granted to authenticated',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('raise_purchase', 'receive_purchase')
       and has_function_privilege('authenticated', p.oid, 'execute')), '2')
) as v (what, found, expected);
