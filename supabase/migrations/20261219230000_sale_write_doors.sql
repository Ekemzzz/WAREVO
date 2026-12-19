-- ---------------------------------------------------------------------------
-- Stage 6, part one: the two invoice doors the counter still needs
-- ---------------------------------------------------------------------------
--
-- record_sale() already exists and already does the hard half: it draws the number,
-- takes the stock out through post_stock_movement() line by line, and files the
-- invoice and its lines in the same transaction, so an oversell unwinds without
-- costing a document number. What it cannot do is the two things that happen
-- *after* a sale:
--
--   1. money arriving later, on an invoice that left the counter part-paid;
--   2. goods coming back, with the money that was collected.
--
-- Those are record_sale_payment() and refund_sale(). Both append to the invoice's
-- own `payments` array rather than editing a balance column, because the schema has
-- no balance column and deliberately never will: an invoice owes what its recorded
-- money leaves owing, and a figure stored beside the events that produce it is a
-- figure that can disagree with them.
--
-- Neither door moves the invoice's lines, prices or total. There is no policy that
-- allows an UPDATE on sale_items and no sales_delete anywhere in the schema, because
-- an invoice that has been printed is corrected by a refund rather than by editing
-- the record — which is the same posture the ledger takes, where a reversal is a new
-- entry rather than a deletion of an old one.
--
-- Both doors are security INVOKER like the rest of the write surface: they execute
-- under row level security, so a member whose role cannot update sales cannot file
-- against it here either, and the function body never sees another workspace's row.
-- Each locks its invoice FOR UPDATE first, so two tills collecting on one invoice at
-- the same moment cannot both be told they settled it.

-- ---- 1. Money arriving after the counter ----------------------------------

/**
 * Books money against an invoice.
 *
 * No stock moves — the units left when the sale was filed, and paying for them again
 * cannot make them leave twice — and no gateway is called. The door appends one entry
 * to the invoice's payments list, capped at what the existing entries leave owing, so
 * a double click on Collect either settles the invoice or is refused with the figure
 * still outstanding.
 */
create or replace function public.record_sale_payment(
  p_sale_id bigint,
  p_amount  numeric,
  p_method  text,
  p_note    text default ''
)
returns public.sales
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_sale     public.sales;
  v_actor    text;
  v_amount   numeric(14, 2);
  v_paid     numeric(14, 2);
  v_balance  numeric(14, 2);
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no payment can be recorded.'
      using errcode = '25006';
  end if;

  -- Locked so a second clerk collecting against the same invoice reads the payments
  -- this one is about to write, rather than the ones that were there before.
  select *
    into v_sale
    from public.sales
   where id = p_sale_id
     and business_id = v_business
   for update;

  if not found then
    raise exception 'There is no invoice % in this workspace.', p_sale_id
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

  -- The capability is checked here rather than left to sales_update, which accepts either
  -- sales.record or sales.refund because a policy sees the row and not the intent. The
  -- schema states that split next to products_update for exactly this reason: a door that
  -- knows what it is writing is the only place it can be enforced.
  if not public.can('sales.record') then
    raise exception 'Your role does not carry the sales.record permission, so money cannot be booked against an invoice from this session.'
      using errcode = '42501';
  end if;

  -- A refunded invoice is closed. Its money went back across the counter, and anything
  -- booked against it now would be collected for goods the customer no longer holds.
  if v_sale.refunded_at is not null then
    raise exception '% was refunded, so there is nothing left to collect on it.', v_sale.invoice
      using errcode = '23514';
  end if;

  select coalesce(sum((e.entry ->> 'amount')::numeric), 0)
    into v_paid
    from jsonb_array_elements(v_sale.payments) as e (entry);

  v_balance := round(v_sale.total - v_paid, 2);

  if v_amount > v_balance then
    raise exception 'Only % is still outstanding on %.', to_char(v_balance, 'FM999999990.00'), v_sale.invoice
      using errcode = '22023';
  end if;

  select coalesce(m.full_name, 'Unknown user')
    into v_actor
    from public.business_members m
   where m.business_id = v_business
     and m.status = 'active'
     and (m.user_id = public.current_user_id()
          or (m.user_id is null and lower(m.email) = public.current_member_email()))
   limit 1;

  -- The event's shape is the register's: an id per invoice, an amount, a method, a when
  -- and a who. No `tendered` key, because tendering is the counter's act and record_sale()
  -- is what records it; money arriving later is simply collected.
  update public.sales
     set payments      = payments || jsonb_build_array(jsonb_build_object(
                           'id', jsonb_array_length(payments) + 1,
                           'amount', v_amount,
                           'method', p_method,
                           'at', now(),
                           'user', coalesce(v_actor, 'Unknown user'),
                           'note', coalesce(nullif(trim(p_note), ''), 'Payment recorded')
                         )),
         actor_user_id = public.current_user_id()
   where id = v_sale.id
  returning * into v_sale;

  -- A policy that refused the UPDATE rather than raising returns no row at all. Saying so
  -- here is the difference between "your role cannot collect on invoices" and a function
  -- that quietly answers with an empty record.
  if v_sale.id is null then
    raise exception 'The workspace would not let this payment be recorded against %.', p_sale_id
      using errcode = '42501';
  end if;

  return v_sale;
end;
$$;

comment on function public.record_sale_payment(bigint, numeric, text, text) is
  'Appends a payment event to the invoice, capped at what its stored payments leave outstanding. Refuses an invoice already refunded, an unknown method, an amount above the balance and a non-positive amount. Moves no stock.';


-- ---- 2. Goods coming back -------------------------------------------------

/**
 * Refunds an invoice.
 *
 * Three things happen together, which is the whole point of the door. The money that
 * was collected is marked returned by a negative payment event, the units are put back
 * on the shelf through the ledger as new 'return' entries, and the invoice records the
 * moment and the reason. The original movements and the original payments are left
 * exactly as they were posted: an audit trail that can be edited is not one.
 *
 * An invoice that was never paid has nothing to return, so its refund writes no
 * negative event and the amount that had not arrived is simply what the business wrote
 * off. The app derives that figure from the entries rather than storing it, so a
 * partial invoice cannot be promoted to a paid one by a refund clicking the wrong box.
 *
 * A line whose product has left the catalog cannot be put back. The door skips it and
 * counts the skip rather than inventing a row for a SKU the workspace no longer carries
 * — which is the same answer the register gives when a receipt arrives for a deleted
 * product.
 */
create or replace function public.refund_sale(
  p_sale_id bigint,
  p_reason  text,
  p_restock boolean default true
)
returns public.sales
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_sale     public.sales;
  v_item     record;
  v_product  public.products;
  v_movement public.stock_movements;
  v_actor    text;
  v_paid     numeric(14, 2);
  v_returned numeric(14, 2);
  v_owed     numeric(14, 2);
  v_refs     text[] := '{}'::text[];
  v_reason   text;
  v_lines    integer := 0;
  v_skipped  integer := 0;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no refund can be issued.'
      using errcode = '25006';
  end if;

  select *
    into v_sale
    from public.sales
   where id = p_sale_id
     and business_id = v_business
   for update;

  if not found then
    raise exception 'There is no invoice % in this workspace.', p_sale_id
      using errcode = 'P0002';
  end if;

  -- Refunding twice would return the same money and restock the same crates a second
  -- time, and nothing about the row would show that the second one was wrong.
  if v_sale.refunded_at is not null then
    raise exception '% has already been refunded.', v_sale.invoice
      using errcode = '23514';
  end if;

  v_reason := trim(coalesce(p_reason, ''));

  if v_reason = '' then
    raise exception 'A refund needs a reason for the audit trail.'
      using errcode = '22023';
  end if;

  -- As above: sales_update lets either permission through any update, so the door that
  -- issues the refund is the one place that can insist on the refund half of it.
  if not public.can('sales.refund') then
    raise exception 'Your role does not carry the sales.refund permission, so an invoice cannot be refunded from this session.'
      using errcode = '42501';
  end if;

  if length(v_reason) > 400 then
    raise exception 'Keep the refund reason under 400 characters.'
      using errcode = '22001';
  end if;

  select coalesce(sum((e.entry ->> 'amount')::numeric), 0)
    into v_paid
    from jsonb_array_elements(v_sale.payments) as e (entry);

  -- What came in goes back; what never arrived cannot be refunded, so it is written off.
  v_returned := greatest(0, round(v_paid, 2));
  v_owed := round(v_sale.total - v_returned, 2);

  select coalesce(m.full_name, 'Unknown user')
    into v_actor
    from public.business_members m
   where m.business_id = v_business
     and m.status = 'active'
     and (m.user_id = public.current_user_id()
          or (m.user_id is null and lower(m.email) = public.current_member_email()))
   limit 1;

  -- The stock half first, for the same reason record_sale() does it: if a return cannot
  -- be posted, the refund has not happened, and the invoice keeps its money and its
  -- open status rather than showing a correction the shelf does not agree with.
  --
  -- jsonb_array_elements with ordinality rather than a recordset: the line order is the
  -- invoice's own, and an invoice's receipt should list its returns in it.
  for v_item in
    select i.product_id, i.sku, i.quantity
      from public.sale_items i
     where i.sale_id = v_sale.id
     order by i.position, i.id
  loop
    v_lines := v_lines + 1;

    if not p_restock then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    -- The stored id is preferred; a line whose product was deleted keeps its sku
    -- snapshot, and if the workspace sells that code again the units can go back.
    select p.*
      into v_product
      from public.products p
     where p.business_id = v_business
       and (p.id = v_item.product_id
            or (v_item.product_id is null and upper(p.sku) = upper(coalesce(v_item.sku, ''))))
     order by p.id
     limit 1;

    if v_product.id is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_movement := public.post_stock_movement(
      p_product_id => v_product.id,
      p_type       => 'return',
      p_quantity   => v_item.quantity,
      p_reason     => 'Returned to stock on refund of ' || v_sale.invoice || ': ' || v_reason,
      p_location   => v_product.warehouse,
      p_reference  => v_sale.invoice
    );
    v_refs := array_append(v_refs, v_movement.ref);
  end loop;

  update public.sales
     set refunded_at   = now(),
         refund_reason = v_reason,
         payments      = case
                           when v_returned > 0 then payments || jsonb_build_array(jsonb_build_object(
                             'id', jsonb_array_length(payments) + 1,
                             'amount', -v_returned,
                             'method', coalesce(v_sale.payments -> 0 ->> 'method', 'cash'),
                             'at', now(),
                             'user', coalesce(v_actor, 'Unknown user'),
                             'note', 'Refund issued: ' || v_reason
                           ))
                           else payments
                         end,
         movement_refs = array_cat(movement_refs, v_refs),
         actor_user_id = public.current_user_id()
   where id = v_sale.id
  returning * into v_sale;

  if v_sale.id is null then
    raise exception 'The workspace would not let % be refunded.', p_sale_id
      using errcode = '42501';
  end if;

  -- NOTICE rather than a result set: the SQL editor shows only the last grid, and this
  -- figure is about the row the caller just wrote, not about the schema being checked.
  raise notice 'Refunded %: % returned, % written off, % of % lines restocked, % with no shelf to return to.',
    v_sale.invoice,
    to_char(v_returned, 'FM999999990.00'),
    to_char(v_owed, 'FM999999990.00'),
    coalesce(array_length(v_refs, 1), 0),
    v_lines,
    v_skipped;

  return v_sale;
end;
$$;

comment on function public.refund_sale(bigint, text, boolean) is
  'Refunds an invoice: a negative payment event for what was collected, a stock return per restorable line, and the moment and reason on the row. Refuses a second refund and a reasonless one, skips lines whose product is gone, and never edits the original movements.';


-- ---- 3. The signed-in member, and only the signed-in member ---------------

grant execute on function public.record_sale_payment(bigint, numeric, text, text) to authenticated;
grant execute on function public.refund_sale(bigint, text, boolean) to authenticated;

-- ---- 4. Read it back ------------------------------------------------------
--
-- One grid, deliberately: the editor shows only the last result set of a batch, so the
-- whole check has to be one statement. Labels name the doors themselves so this grid
-- cannot be mistaken for another file's. The alias is door_check, not check: CHECK is a
-- reserved word in PostgreSQL and cannot name a table without quotes, so `as check(...)`
-- aborts the batch at 42601 and takes both function definitions down with it.

select * from (values
  ('1 record_sale_payment exists',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'record_sale_payment'), '1'),
  ('2 refund_sale exists',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'refund_sale'), '1'),
  ('3 record_sale_payment takes four arguments',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'record_sale_payment' and p.pronargs = 4), '1'),
  ('4 refund_sale takes three arguments',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'refund_sale' and p.pronargs = 3), '1'),
  ('5 record_sale is untouched at ten arguments',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'record_sale' and p.pronargs = 10), '1'),
  ('6 no stale overload of either new door',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('record_sale_payment', 'refund_sale')), '2'),
  ('7 both new doors granted to authenticated',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('record_sale_payment', 'refund_sale')
       and has_function_privilege('authenticated', p.oid, 'execute')), '2'),
  ('8 each returns the whole invoice row',
   (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('record_sale_payment', 'refund_sale')
       -- prorettype rather than pg_get_function_result(): the name-only form drops the
       -- schema qualifier when the type resolves through the search_path, which it does
       -- under schema=public, so comparing it to 'public.sales' reads 0 on a good day.
       and p.prorettype = 'public.sales'::regtype), '2'),
  ('9 sales still stores no derived money column',
   (select count(*)::text from information_schema.columns
     where table_schema = 'public' and table_name = 'sales'
       and column_name in ('status', 'balance', 'amount_paid', 'tendered', 'change')), '0'),
  ('10 the updated_at trigger still belongs to sales',
   (select count(*)::text from pg_trigger
     where tgrelid = 'public.sales'::regclass and not tgisinternal
       and tgname = 'sales_touch_updated'), '1')
) as door_check (label, found, expected)
order by label;
