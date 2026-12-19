-- =============================================================================
--  The purchase write doors, part two: placing, editing, paying and stopping an
--  order -- the four acts raise_purchase() and receive_purchase() left out
--  Depends on 20261219000000_core_inventory.sql and
--             20261219200000_purchase_write_doors.sql.
-- =============================================================================

create or replace function public.place_purchase(p_purchase_id bigint)
returns public.purchases
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_po       public.purchases;
  v_actor    text;
  v_items    integer;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no order can be placed.'
      using errcode = '25006';
  end if;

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
    raise exception '% was cancelled, so it cannot be placed.', v_po.po
      using errcode = '23514';
  end if;

  -- Placing an order that is already out is not a mistake the register should
  -- bury: the timestamp that says when it went out is the one the overdue watch
  -- reads, so re-stamping it would move history.
  if v_po.placed_at is not null then
    raise exception '% was already placed, only a draft can be placed.', v_po.po
      using errcode = '23514';
  end if;

  select count(*)
    into v_items
    from public.purchase_items
   where purchase_id = v_po.id;

  if v_items = 0 then
    raise exception '% has no lines, so there is nothing to send.', v_po.po
      using errcode = '22023';
  end if;

  -- The same rule raise_purchase() applies when it is told to place: a promise
  -- has to be worth something to be worth sending.
  if v_po.total <= 0 then
    raise exception 'An order that is being placed needs a value.'
      using errcode = '22023';
  end if;

  -- The member this session resolved to, not a name the client sent.
  select coalesce(m.full_name, 'Unknown user')
    into v_actor
    from public.business_members m
   where m.business_id = v_business
     and m.status = 'active'
     and (m.user_id = public.current_user_id()
          or (m.user_id is null and lower(m.email) = public.current_member_email()))
   limit 1;

  -- Placing re-dates the order to the day it actually went out, which is what the
  -- register's own place() does and what the date windows read. That move can strand
  -- the delivery promise behind the order: a draft raised last week for a delivery
  -- yesterday would put expected_at before the new ordered_at, and
  -- purchases_lifecycle_is_coherent rightly refuses that. Nudging keeps the day the
  -- buyer typed whenever it is still ahead, and makes the promise today when it is
  -- not. It is the same shift raise_purchase() documents.
  update public.purchases
     set ordered_at  = now(),
         placed_at   = now(),
         placed_by   = coalesce(v_actor, ''),
         expected_at = case
           when expected_at is null then null
           when expected_at < now() then now()
           else expected_at
         end,
         -- A draft's recorded_by is whoever raised it. Editing that away would
         -- lose who wrote the order, so it is only filled when it was empty.
         recorded_by = case
           when coalesce(recorded_by, '') = '' then coalesce(v_actor, '')
           else recorded_by
         end,
         actor_user_id = public.current_user_id()
   where id = v_po.id
  returning * into v_po;

  return v_po;
end;
$$;

comment on function public.place_purchase(bigint) is
  'Sends a draft: placed_at, placed_by and a re-dated ordered_at, with the expected delivery nudged forward if the wait has already passed. Moves no stock, records no payment, refuses an order that is already out.';

-- ---- 2. Rewriting an order, within what its own history allows -----------

/**
 * Re-writes a purchase order. The whole form arrives, because that is what the
 * dialog submits, and the door decides what the order's own history permits:
 *
 *   still a draft   -> the lines are re-cut and every figure is recomputed from
 *                      them, exactly as raise_purchase() would have.
 *   already placed  -> the lines, the supplier and the terms are what the supplier
 *                      was told, so a change to any of them is refused in words.
 *                      The expected date, the reference and the note may still be
 *                      corrected, because those are logistics rather than the deal.
 *
 * Nothing here can un-place an order. Once the promise is out, the only way to
 * stop owing it is cancel_purchase().
 */
create or replace function public.update_purchase(
  p_purchase_id bigint,
  p_supplier    text        default null,
  p_lines       jsonb       default null,
  p_discount    numeric     default null,
  p_freight     numeric     default null,
  p_tax_rate    numeric     default null,
  p_reference   text        default null,
  p_note        text        default null,
  p_expected_at timestamptz default null
)
returns public.purchases
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_po       public.purchases;
  v_placed   boolean;
  v_supplier text;
  v_subtotal numeric(14, 2) := 0;
  v_discount numeric(14, 2);
  v_freight  numeric(14, 2);
  v_taxable  numeric(14, 2);
  v_tax      numeric(14, 2);
  v_total    numeric(14, 2);
  v_rate     numeric(5, 2);
  v_reference text;
  v_note     text;
  v_expected timestamptz;
  v_paid     numeric(14, 2);
  v_want     jsonb;
  v_got      jsonb;
  v_line     record;
  v_product  public.products;
  v_position integer := 0;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no order can be edited.'
      using errcode = '25006';
  end if;

  if jsonb_typeof(p_lines) not in ('array', 'null') then
    raise exception 'The order lines must arrive as a list of objects.'
      using errcode = '22P02';
  end if;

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

  -- An order that was stopped has to stay readable: what was asked for, what
  -- landed of it and what is owed for that are all still true.
  if v_po.cancelled_at is not null then
    raise exception '% is cancelled, so it is no longer edited. Raise a new order instead.', v_po.po
      using errcode = '23514';
  end if;

  -- Every argument is the form's current value, not a patch: a field the dialog
  -- cleared arrives cleared, the same contract raise_purchase() works to. The
  -- dialog submits its whole state, which is what lets the placed-order guards
  -- below read a real difference rather than an omission.
  v_placed   := v_po.placed_at is not null;
  v_supplier := trim(coalesce(p_supplier, ''));
  v_discount := round(coalesce(p_discount, 0), 2);
  v_freight  := round(coalesce(p_freight, 0), 2);
  v_rate     := coalesce(p_tax_rate, 0);
  v_reference := upper(trim(coalesce(p_reference, '')));

  -- The column's own check, said here so the answer names the field.
  if v_rate < 0 or v_rate > 100 then
    raise exception 'Tax rate is a percentage between 0 and 100.'
      using errcode = '22023';
  end if;

  if length(v_reference) > 40 then
    raise exception 'Keep the supplier''s reference under 40 characters.'
      using errcode = '22001';
  end if;

  if v_supplier = '' then
    raise exception 'An order has to name the supplier it goes to.'
      using errcode = '22023';
  end if;

  -- ---- What a placed order will not accept back --------------------------
  if v_placed then
    if v_supplier <> v_po.supplier then
      raise exception '% was placed, so it stays with %. Cancel it and raise a new order to buy from someone else.', v_po.po, v_po.supplier
        using errcode = '23514';
    end if;

    if v_discount <> v_po.discount or v_freight <> v_po.freight or v_rate <> v_po.tax_rate then
      raise exception '% was placed, so its terms are what % was quoted. What changes a placed order''s money is a payment on it, or a cancellation.', v_po.po, v_po.supplier
        using errcode = '23514';
    end if;

    -- Compared as a set, so that the same lines coming back in a different order,
    -- or with a name re-typed since the catalog was edited, is not treated as a
    -- change to what was ordered. Each line is named by its own row id, which is
    -- what the register carries on every line of a table-backed order.
    select coalesce(jsonb_agg(l.order_line order by l.order_line), '[]'::jsonb)
      into v_want
      from (
        select jsonb_build_array(i.id, i.qty_ordered, round(i.unit_cost, 2)) as order_line
          from public.purchase_items i
         where i.purchase_id = v_po.id
      ) l;

    -- No p_lines at all reads as no lines, which is a change to what was ordered
    -- and is refused with the rest of them.
    select coalesce(jsonb_agg(g.order_line order by g.order_line), '[]'::jsonb)
      into v_got
      from (
        select jsonb_build_array(
                 (t.elem ->> 'item_id')::bigint,
                 (t.elem ->> 'qty')::integer,
                 round((t.elem ->> 'unit_cost')::numeric, 2)
               ) as order_line
          from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality as t (elem, ord)
      ) g;

    if v_got is distinct from v_want then
      raise exception '% was placed, so its lines are what % was sent. Cancel it and raise a new order to change what was asked for.', v_po.po, v_po.supplier
        using errcode = '23514';
    end if;

    -- The stored money stands: it is the total of the lines that were sent, and
    -- the checks above have just confirmed this call agrees with it.
    v_total := v_po.total;
  else
    -- ---- A draft is still yours to change -------------------------------
    if jsonb_typeof(p_lines) <> 'array' or p_lines is null then
      raise exception 'A draft is edited with its lines, so the lines have to be sent.'
        using errcode = '22P02';
    end if;

    if not exists (select 1 from jsonb_array_elements(p_lines) limit 1) then
      raise exception 'An order with no lines is not a purchase.'
        using errcode = '22023';
    end if;

    if not exists (
      select 1 from public.suppliers s
       where s.business_id = v_business and s.name = v_supplier
    ) then
      raise exception '"%" is not on this workspace''s supplier master.', v_supplier
        using errcode = 'P0002';
    end if;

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

    -- A draft cannot have taken a delivery, because receive_purchase() refuses a
    -- row with placed_at is null. Checked anyway: if one ever did, its lines carry
    -- the receipt the ledger was written against, and re-cutting them would leave
    -- units on the shelf that no document claims.
    if exists (
      select 1 from public.purchase_items i
       where i.purchase_id = v_po.id and i.qty_received > 0
    ) then
      raise exception 'Units from % have already been booked into stock, so its lines cannot be re-cut.', v_po.po
        using errcode = '23514';
    end if;

    -- The money, from the new lines rather than from the browser. Same sequence as
    -- raise_purchase(): discount off the goods, freight taxed with them, one rounding.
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
    v_discount := greatest(0, least(v_discount, v_subtotal));
    v_freight  := greatest(0, v_freight);
    v_taxable  := round(v_subtotal - v_discount + v_freight, 2);
    v_tax      := round(v_taxable * greatest(v_rate, 0) / 100, 2);
    v_total    := round(v_taxable + v_tax, 2);
  end if;

  -- A deposit on a draft is impossible -- raise_purchase() refuses it and the
  -- payment door refuses it -- so this can only bite on a placed order, where the
  -- terms cannot have moved. Checked anyway, because stranding money that was
  -- really paid is the one edit the document cannot recover from afterwards.
  select coalesce(sum((e.entry ->> 'amount')::numeric), 0)
    into v_paid
    from jsonb_array_elements(v_po.payments) as e (entry);

  if round(v_paid, 2) > v_total then
    raise exception '% already has % paid on it, which these lines do not owe.', v_po.po, to_char(round(v_paid, 2), 'FM999999990.00')
      using errcode = '22023';
  end if;

  -- The reference belongs to this order alone: the register searches on it and the
  -- payment form keys its refusal to it, so two orders answering to one number is
  -- the mistake that has to be impossible.
  if v_reference <> '' and exists (
    select 1 from public.purchases o
     where o.business_id = v_business
       and o.id <> v_po.id
       and upper(o.reference) = v_reference
  ) then
    raise exception '% is already on another purchase order.', v_reference
      using errcode = '23514';
  end if;

  v_note := trim(coalesce(p_note, ''));

  -- The day the buyer typed, which the form records as a date and so arrives as
  -- the start of it. Two cases are separated deliberately.
  --
  -- A promise earlier than the order itself is what purchases_lifecycle_is_coherent
  -- refuses, and it is refused here in words instead. A promise that has simply
  -- passed while the order stands is not an error at all -- that is what an overdue
  -- order looks like, and the register counts them -- so it is stored exactly as
  -- typed. Nudging it to today would un-overdue the order behind the buyer's back,
  -- which is the failure this file exists to avoid.
  v_expected := p_expected_at;

  if v_expected is not null and v_expected::date < v_po.ordered_at::date then
    raise exception '% was raised on %, a delivery cannot be promised before it.', v_po.po, to_char(v_po.ordered_at, 'YYYY-MM-DD')
      using errcode = '23514';
  end if;

  -- Same day as the order counts as promiseable, per the register's own rule, but
  -- the start of that day sits before an order raised later in it. The order's own
  -- moment is stored instead, which reads as the same day either way.
  if v_expected is not null and v_expected < v_po.ordered_at then
    v_expected := v_po.ordered_at;
  end if;

  -- No name is written here: who raised the order stays whoever raised it, and the
  -- author of this write is the actor_user_id below, which the client cannot type.
  if v_placed then
    update public.purchases
       set expected_at   = v_expected,
           reference     = v_reference,
           note          = v_note,
           actor_user_id = public.current_user_id()
     where id = v_po.id
    returning * into v_po;
  else
    update public.purchases
       set supplier      = v_supplier,
           subtotal      = v_subtotal,
           discount      = v_discount,
           freight       = v_freight,
           tax_rate      = v_rate,
           tax           = v_tax,
           total         = v_total,
           expected_at   = v_expected,
           reference     = v_reference,
           note          = v_note,
           actor_user_id = public.current_user_id()
     where id = v_po.id
    returning * into v_po;

    -- Re-cut, in the caller's order, because purchase_items carries a position and
    -- the printed document is read in it. See raise_purchase() for the same note on
    -- jsonb_array_elements with ordinality.
    delete from public.purchase_items where purchase_id = v_po.id;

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

      v_position := v_position + 1;

      insert into public.purchase_items (
        purchase_id, product_id, sku, product_name, category,
        qty_ordered, qty_received, unit_cost, position
      ) values (
        v_po.id, v_product.id, v_product.sku, v_product.name, v_product.category,
        v_line.qty, 0,
        round(coalesce(v_line.unit_cost, v_product.cost_price), 2),
        v_position
      );
    end loop;

    if v_position = 0 then
      raise exception 'None of the lines carried a quantity, so nothing was ordered.'
        using errcode = '22023';
    end if;
  end if;

  return v_po;
end;
$$;

comment on function public.update_purchase(bigint, text, jsonb, numeric, numeric, numeric, text, text, timestamptz) is
  'Re-writes an order. A draft is re-lined and its money recomputed from those lines; a placed order keeps its lines, supplier and terms and takes only a corrected delivery date, reference or note. Cannot un-place an order and cannot strand a payment.';

-- ---- 3. Money handed over, recorded as the event it is -------------------

/**
 * Books a payment against the supplier's bill. No stock moves -- it is either in
 * the building or it is not -- and no gateway is called. What is written is an
 * entry in the order's own payments list, which is what the register sums to get
 * an amount paid, so a balance can never disagree with the events behind it.
 */
create or replace function public.record_purchase_payment(
  p_purchase_id bigint,
  p_amount      numeric,
  p_method      text,
  p_note        text default '',
  p_reference   text default null
)
returns public.purchases
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_po       public.purchases;
  v_actor    text;
  v_amount   numeric(14, 2);
  v_paid     numeric(14, 2);
  v_balance  numeric(14, 2);
  v_landed   integer;
  v_reference text;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no payment can be recorded.'
      using errcode = '25006';
  end if;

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

  v_amount := round(coalesce(p_amount, 0), 2);

  if v_amount <= 0 then
    raise exception 'A payment has to be above zero.'
      using errcode = '22023';
  end if;

  if coalesce(p_method, '') not in ('cash', 'card', 'mobile', 'bank', 'account') then
    raise exception '"%" is not a payment method this system records.', coalesce(p_method, '')
      using errcode = '22023';
  end if;

  if v_po.placed_at is null then
    raise exception '% is still a draft, so it owes nothing. Place the order first.', v_po.po
      using errcode = '23514';
  end if;

  -- Cancelling an order that already landed does not cancel the debt for it: the
  -- goods are on the shelf. An order cancelled empty owes nothing, so paying it
  -- would be a gift, and a gift is not what this column is for.
  if v_po.cancelled_at is not null then
    select coalesce(sum(i.qty_received), 0)
      into v_landed
      from public.purchase_items i
     where i.purchase_id = v_po.id;

    if v_landed = 0 then
      raise exception '% was cancelled before anything arrived, so nothing is owed on it.', v_po.po
        using errcode = '23514';
    end if;
  end if;

  select coalesce(sum((e.entry ->> 'amount')::numeric), 0)
    into v_paid
    from jsonb_array_elements(v_po.payments) as e (entry);

  v_balance := round(v_po.total - v_paid, 2);

  if v_amount > v_balance then
    raise exception 'Only % is still owed on %.', to_char(v_balance, 'FM999999990.00'), v_po.po
      using errcode = '22023';
  end if;

  v_reference := upper(trim(coalesce(p_reference, v_po.reference)));

  if length(v_reference) > 40 then
    raise exception 'Keep the supplier''s reference under 40 characters.'
      using errcode = '22001';
  end if;

  if v_reference <> '' and exists (
    select 1 from public.purchases o
     where o.business_id = v_business
       and o.id <> v_po.id
       and upper(o.reference) = v_reference
  ) then
    raise exception '% is already on another purchase order.', v_reference
      using errcode = '23514';
  end if;

  select coalesce(m.full_name, 'Unknown user')
    into v_actor
    from public.business_members m
   where m.business_id = v_business
     and m.status = 'active'
     and (m.user_id = public.current_user_id()
          or (m.user_id is null and lower(m.email) = public.current_member_email()))
   limit 1;

  -- The event's shape is the register's: an id per order, an amount, a method, a
  -- when and a who. ids are per order for payments exactly as they are for
  -- receipts, which is all either list needs them to be.
  update public.purchases
     set payments      = payments || jsonb_build_array(jsonb_build_object(
                           'id', jsonb_array_length(payments) + 1,
                           'amount', v_amount,
                           'method', p_method,
                           'at', now(),
                           'user', coalesce(v_actor, 'Unknown user'),
                           'note', coalesce(nullif(trim(p_note), ''), 'Payment recorded')
                         )),
         reference     = v_reference,
         actor_user_id = public.current_user_id()
   where id = v_po.id
  returning * into v_po;

  return v_po;
end;
$$;

comment on function public.record_purchase_payment(bigint, numeric, text, text, text) is
  'Appends a payment event to the order, capped at what its stored payments leave owing. Refuses a draft, an order cancelled before anything arrived, an unknown method and a supplier reference another order already carries. Moves no stock.';

-- ---- 4. Stopping an order ------------------------------------------------

/**
 * Cancels an order. What has already landed stays on the shelf and in the ledger:
 * reversing stock that is physically in the building would make the on-hand
 * figure a lie, and the honest way to send goods back is a stock return, which is
 * its own record with its own reason. What has not landed simply stops being
 * expected, and the debt for what did land stands until it is paid.
 */
create or replace function public.cancel_purchase(
  p_purchase_id bigint,
  p_reason      text default ''
)
returns public.purchases
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_po       public.purchases;
  v_asked    integer;
  v_landed   integer;
  v_note     text;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no order can be cancelled.'
      using errcode = '25006';
  end if;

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
    raise exception '% is already cancelled.', v_po.po
      using errcode = '23514';
  end if;

  -- A draft was never sent, so there is nothing to stop. The core constraint says
  -- the same thing (cancelled_at requires placed_at), and the register never
  -- offers the action on a draft; the door refuses it so that anything else that
  -- calls it gets the words rather than a constraint name.
  if v_po.placed_at is null then
    raise exception '% is still a draft. Throw the draft away or place it -- there is nothing to cancel.', v_po.po
      using errcode = '23514';
  end if;

  v_note := trim(coalesce(p_reason, ''));

  if v_note = '' then
    raise exception 'A cancellation needs a reason for the audit trail.'
      using errcode = '22023';
  end if;

  select coalesce(sum(i.qty_ordered), 0), coalesce(sum(i.qty_received), 0)
    into v_asked, v_landed
    from public.purchase_items i
   where i.purchase_id = v_po.id;

  if v_asked > 0 and v_landed >= v_asked then
    raise exception '% is fully received, so there is nothing left to stop. Send the goods back with a stock return instead.', v_po.po
      using errcode = '23514';
  end if;

  -- Only the two columns that say the promise is stopped. The lines, the receipts,
  -- the movements behind them and every payment stay exactly where they are, which
  -- is what lets the order still answer what arrived and what is owed.
  update public.purchases
     set cancelled_at  = now(),
         cancel_reason = v_note,
         actor_user_id = public.current_user_id()
   where id = v_po.id
  returning * into v_po;

  return v_po;
end;
$$;

comment on function public.cancel_purchase(bigint, text) is
  'Stops a placed order: cancelled_at and the reason, leaving its lines, receipts, ledger entries and payments on file. Refuses a draft, a second cancellation, an order that has fully landed and a cancellation without a reason.';

-- ---- 5. Doors stay open to the signed-in member, and only to them --------

grant execute on function public.place_purchase(bigint) to authenticated;
grant execute on function public.update_purchase(bigint, text, jsonb, numeric, numeric, numeric, text, text, timestamptz) to authenticated;
grant execute on function public.record_purchase_payment(bigint, numeric, text, text, text) to authenticated;
grant execute on function public.cancel_purchase(bigint, text) to authenticated;

-- ---- 6. Read it back -----------------------------------------------------

select * from (values
  ('1 place_purchase exists',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'place_purchase'), '1'),
  ('2 update_purchase takes the whole form',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'update_purchase' and p.pronargs = 9), '1'),
  ('3 record_purchase_payment exists',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'record_purchase_payment'), '1'),
  ('4 cancel_purchase exists',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'cancel_purchase'), '1'),
  ('5 all four granted to authenticated',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('place_purchase', 'update_purchase', 'record_purchase_payment', 'cancel_purchase')
       and has_function_privilege('authenticated', p.oid, 'execute')), '4'),
  ('6 the register has six doors in all',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('raise_purchase', 'receive_purchase', 'place_purchase', 'update_purchase',
                         'record_purchase_payment', 'cancel_purchase')), '6'),
  ('7 each returns the whole order row',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('raise_purchase', 'receive_purchase', 'place_purchase', 'update_purchase',
                         'record_purchase_payment', 'cancel_purchase')
       -- pg_get_function_result() was tried here and reads 0: it drops the schema
       -- qualifier whenever the type resolves through the current search_path, so under
       -- schema=public it answers 'purchases'. prorettype is compared as an oid instead,
       -- which says the same thing and does not depend on how the editor is connected.
       and p.prorettype = 'public.purchases'::regtype), '6')
) as v (what, found, expected);
