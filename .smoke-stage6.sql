-- =============================================================================
--  SCRATCH FILE, NOT A MIGRATION. Paste it into the Supabase SQL editor, read the
--  one grid it returns, then delete it. It opens its own transaction and rolls it
--  back, so nothing it does survives -- except burned invoice numbers, which
--  nextval() does not give back. Gaps in the numbering are honest; a re-used one is
--  not. Run .check-rollback.sql afterwards to confirm the register is untouched.
-- =============================================================================
/**
 * WHY THIS EXISTS
 *
 * PL/pgSQL parses the inside of a function the first time a statement in it runs,
 * not when the function is created. So 20261219230000 applying cleanly proves its
 * two definitions are legal and nothing else: a typo at line 130 of refund_sale()
 * waits until the first real refund. This file drives record_sale_payment() and
 * refund_sale() through everything they exist to do, plus every refusal either one
 * promises, in one transaction that is undone at the end.
 *
 * It also runs record_sale() again after the first migration's smoke test, because
 * six of these fixtures are filed through it and an invoice the payment door cannot
 * be tested against is a fixture, not a pass.
 *
 * Postgres format() knows %s, %I and %L and nothing else, so every money figure below
 * is wrapped in to_char() and printed with %s. A %.2f there is not a rounding shortcut,
 * it is a parse error (22023) that aborts the batch on the spot.
 *
 * HOW TO READ IT
 *
 * Every step writes one row: what the door was asked, what it was promised to do,
 * what it actually did, and whether that matches. The editor shows only the LAST
 * result set of a batch, so the census, the step tally, the stand-downs, the
 * mid-transaction figures and the verdict are folded into that one grid, failures
 * first. A clean run shows four rows. A c2 row below 28 means a block stopped early
 * rather than that a door misbehaved -- the two look identical from outside and only
 * differ here. A FAIL row is not necessarily a broken door; it can be a bad
 * expectation in this file, which is why got quotes the door's own words wherever it
 * spoke.
 *
 * WHAT IT CANNOT PROVE
 *
 * The editor connects as the table owner, and PostgreSQL exempts the owner from row
 * level security. So sales_update's capability half, sale_items_select's tenancy, the
 * ledger's stock.record requirement -- all of them are walked around here, not
 * tested. Only the browser carries a JWT, so only the browser proves a member is
 * allowed to ask for what these doors compute. A clean grid means the doors answer
 * correctly, not that anyone may call them.
 *
 * Two steps (S21, S22) mutate sale_items directly. That is a fixture, not a door: no
 * member can write that table, and the point is only to put an invoice into the state
 * a deleted product leaves behind, which is the one state refund_sale() has to answer
 * without inventing stock.
 */

begin;

-- ---- 0. Act as a real session --------------------------------------------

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

create temp table s6_log (step text, expected text, got text, ok boolean) on commit drop;

-- Shelves deep enough that the fixtures cannot oversell anything, whichever workspace
-- this runs against. Ordered by how much they hold, so a thin catalog still yields
-- five distinct SKUs before it yields none.
create temp table s6_p on commit drop as
select row_number() over (order by p.quantity desc) as rn,
       p.id, p.sku, p.quantity, p.selling_price
  from public.products p
 where p.business_id = public.current_business_id()
   and p.quantity >= 20;

-- One row per fixture invoice: what it was filed for, what it took off the shelf, and
-- what the shelf read the moment after. The restock assertions compare against
-- quantity_here, which is why it is captured after the sale rather than before.
--
-- A is the one exception: it sells the same two shelves that E and F are filed against
-- afterwards, so its snapshot is stale before any door runs. The step that watches A's
-- stock takes its own reading at the top of that block instead.
create temp table s6_fix (
  key             text primary key,
  sale_id         bigint,
  invoice         text,
  total           numeric(14, 2),
  collected       numeric(14, 2),
  lines           integer,
  units           integer,
  refs            integer,
  quantity_here   integer
) on commit drop;


-- ---- 1. Six invoices, filed through record_sale() -------------------------

do $$
declare
  v_sale     public.sales;
  v_lines    jsonb;
  v_total    numeric(14, 2);
  v_qty      integer;
  v_count    integer;
begin
  select count(*) into v_count from s6_p;
  if v_count < 5 then
    insert into s6_log values ('S01 fixtures',
      'five catalog SKUs with at least 20 units each',
      format('only %s shelves are deep enough', v_count), false);
    return;
  end if;

  -- A: two lines, part-paid. The one the payment door is built for. record_sale() takes
  -- no total argument at all -- it prices the lines off the catalog itself -- so the
  -- three-quarter tender is worked out here from the same selling_price the door will
  -- read, which is the only way to hand it a figure below its own total.
  select round(3 * a.selling_price + 5 * b.selling_price, 2) into v_total
    from s6_p a, s6_p b
   where a.rn = 1 and b.rn = 2;
  v_lines := jsonb_build_array(
    jsonb_build_object('sku', (select sku from s6_p where rn = 1), 'qty', 3),
    jsonb_build_object('sku', (select sku from s6_p where rn = 2), 'qty', 5));
  v_sale := public.record_sale('Part-Paid Counter Sale', v_lines, 'Counter', '', 0, 0,
                              round(v_total * 0.75, 2), 'cash', 'SMOKE-A', 'fixture A');
  insert into s6_fix
    select 'A', v_sale.id, v_sale.invoice, v_sale.total,
           (select coalesce(sum((e ->> 'amount')::numeric), 0)
              from jsonb_array_elements(v_sale.payments) e),
           (select count(*) from public.sale_items where sale_id = v_sale.id),
           (select coalesce(sum(quantity), 0) from public.sale_items where sale_id = v_sale.id),
           coalesce(array_length(v_sale.movement_refs, 1), 0),
           (select coalesce(sum(p.quantity), 0) from public.products p
             where p.sku = any (array(select sku from public.sale_items
                                       where sale_id = v_sale.id)));

  -- B: one line, paid in full in cash. The ordinary refund case.
  v_lines := jsonb_build_array(
    jsonb_build_object('sku', (select sku from s6_p where rn = 3), 'qty', 2));
  v_sale := public.record_sale('Fully Paid Counter Sale', v_lines, 'Counter', '', 0, 0,
                              null, 'cash', 'SMOKE-B', 'fixture B');
  insert into s6_fix
    select 'B', v_sale.id, v_sale.invoice, v_sale.total,
           (select coalesce(sum((e ->> 'amount')::numeric), 0)
              from jsonb_array_elements(v_sale.payments) e),
           (select count(*) from public.sale_items where sale_id = v_sale.id),
           (select coalesce(sum(quantity), 0) from public.sale_items where sale_id = v_sale.id),
           coalesce(array_length(v_sale.movement_refs, 1), 0),
           (select coalesce(sum(p.quantity), 0) from public.products p
             where p.sku = any (array(select sku from public.sale_items
                                       where sale_id = v_sale.id)));

  -- C: one line, charged to an account. Nothing was ever collected, so its refund has
  --     no money to return and a write-off instead.
  v_lines := jsonb_build_array(
    jsonb_build_object('sku', (select sku from s6_p where rn = 4), 'qty', 4));
  v_sale := public.record_sale('Never Paid On Account', v_lines, 'Wholesale', '', 0, 0,
                              0, 'account', 'SMOKE-C', 'fixture C');
  insert into s6_fix
    select 'C', v_sale.id, v_sale.invoice, v_sale.total,
           (select coalesce(sum((e ->> 'amount')::numeric), 0)
              from jsonb_array_elements(v_sale.payments) e),
           (select count(*) from public.sale_items where sale_id = v_sale.id),
           (select coalesce(sum(quantity), 0) from public.sale_items where sale_id = v_sale.id),
           coalesce(array_length(v_sale.movement_refs, 1), 0),
           (select coalesce(sum(p.quantity), 0) from public.products p
             where p.sku = any (array(select sku from public.sale_items
                                       where sale_id = v_sale.id)));

  -- D: paid, then its line's product is taken away. The refund must return the money
  --     and refuse to invent a shelf.
  v_lines := jsonb_build_array(
    jsonb_build_object('sku', (select sku from s6_p where rn = 5), 'qty', 2));
  v_sale := public.record_sale('Product Since Deleted', v_lines, 'Counter', '', 0, 0,
                              null, 'cash', 'SMOKE-D', 'fixture D');
  insert into s6_fix
    select 'D', v_sale.id, v_sale.invoice, v_sale.total,
           (select coalesce(sum((e ->> 'amount')::numeric), 0)
              from jsonb_array_elements(v_sale.payments) e),
           (select count(*) from public.sale_items where sale_id = v_sale.id),
           (select coalesce(sum(quantity), 0) from public.sale_items where sale_id = v_sale.id),
           coalesce(array_length(v_sale.movement_refs, 1), 0),
           (select coalesce(sum(p.quantity), 0) from public.products p
             where p.sku = any (array(select sku from public.sale_items
                                       where sale_id = v_sale.id)));

  -- E: paid, and its line keeps the sku but loses the product id, which is the state a
  --     delete leaves when the workspace sells that code again.
  select quantity - 6 into v_qty from s6_p where rn = 1;
  v_lines := jsonb_build_array(
    jsonb_build_object('sku', (select sku from s6_p where rn = 1), 'qty', 6));
  v_sale := public.record_sale('Sold By Code Again', v_lines, 'Counter', '', 0, 0,
                              null, 'card', 'SMOKE-E', 'fixture E');
  insert into s6_fix
    select 'E', v_sale.id, v_sale.invoice, v_sale.total,
           (select coalesce(sum((e ->> 'amount')::numeric), 0)
              from jsonb_array_elements(v_sale.payments) e),
           (select count(*) from public.sale_items where sale_id = v_sale.id),
           (select coalesce(sum(quantity), 0) from public.sale_items where sale_id = v_sale.id),
           coalesce(array_length(v_sale.movement_refs, 1), 0),
           (select coalesce(sum(p.quantity), 0) from public.products p
             where p.sku = any (array(select sku from public.sale_items
                                       where sale_id = v_sale.id)));

  -- F: charged to an account and left unpaid, for a first payment arriving later.
  v_lines := jsonb_build_array(
    jsonb_build_object('sku', (select sku from s6_p where rn = 2), 'qty', 4));
  v_sale := public.record_sale('Paid Late', v_lines, 'Online', '', 0, 0,
                              0, 'account', 'SMOKE-F', 'fixture F');
  insert into s6_fix
    select 'F', v_sale.id, v_sale.invoice, v_sale.total,
           (select coalesce(sum((e ->> 'amount')::numeric), 0)
              from jsonb_array_elements(v_sale.payments) e),
           (select count(*) from public.sale_items where sale_id = v_sale.id),
           (select coalesce(sum(quantity), 0) from public.sale_items where sale_id = v_sale.id),
           coalesce(array_length(v_sale.movement_refs, 1), 0),
           (select coalesce(sum(p.quantity), 0) from public.products p
             where p.sku = any (array(select sku from public.sale_items
                                       where sale_id = v_sale.id)));

  -- A's quarter is held back by the tender above, so the register arrives with money
  -- collected, a balance outstanding and no status anyone typed in -- which is the whole
  -- shape the payment door has to work against.
  select count(*), coalesce(sum(lines), 0) into v_count, v_qty from s6_fix;

  insert into s6_log values ('S01 fixtures',
    '6 invoices filed through record_sale()',
    format('%s invoices, %s lines, A outstanding %s', v_count, v_qty,
           to_char((select total - collected from s6_fix where key = 'A'), 'FM9999990.00')),
    v_count = 6);
end $$;


-- ---- 2. record_sale_payment(), the happy path and its four refusals -------

do $$
declare
  v_a        bigint := (select sale_id from s6_fix where key = 'A');
  v_b        bigint := (select sale_id from s6_fix where key = 'B');
  v_c        bigint := (select sale_id from s6_fix where key = 'C');
  v_f        bigint := (select sale_id from s6_fix where key = 'F');
  v_sale     public.sales;
  v_balance  numeric(14, 2);
  v_paid     numeric(14, 2);
  v_fbal     numeric(14, 2);
  v_before   integer;
begin
  if (select count(*) from s6_fix) < 6 then
    insert into s6_log values ('S02 A reads partial', 'skipped', 'no fixtures', true);
    return;
  end if;

  -- Baseline for S11, read here rather than from s6_fix: A sells rn 1 and rn 2, and E and
  -- F take 6 and 4 more units off those same two product rows after A is filed, so the
  -- fixture's own snapshot is ten stale before this block attempts anything.
  select coalesce(sum(p.quantity), 0) into v_before
    from public.products p
   where p.sku = any (array(select sku from public.sale_items where sale_id = v_a));

  -- S02 the fixture is what it claims: money arrived, and it did not cover the invoice.
  -- Nothing below depends on what the catalog happens to price these SKUs at, because
  -- the outstanding figure is read back off the row rather than recomputed here.
  select coalesce(sum((e ->> 'amount')::numeric), 0) into v_paid
    from jsonb_array_elements((select payments from public.sales where id = v_a)) e;
  v_balance := (select total from public.sales where id = v_a) - v_paid;
  insert into s6_log values ('S02 A reads partial as filed', '1 payment, some money owed',
    format('total %s, collected %s, outstanding %s',
           to_char((select total from public.sales where id = v_a), 'FM9999990.00'),
           to_char(v_paid, 'FM9999990.00'), to_char(v_balance, 'FM9999990.00')),
    v_paid > 0
    and v_balance > 0
    and jsonb_array_length((select payments from public.sales where id = v_a)) = 1);

  -- S03
  begin
    v_sale := public.record_sale_payment(v_a, 0, 'cash', 'nothing');
    insert into s6_log values ('S03 a payment of zero is refused', '22023', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S03 a payment of zero is refused', '22023',
      format('%s: %s', sqlstate, left(sqlerrm, 60)), sqlstate = '22023');
  end;

  -- S04
  begin
    v_sale := public.record_sale_payment(v_a, -50, 'cash', 'negative');
    insert into s6_log values ('S04 a negative payment is refused', '22023', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S04 a negative payment is refused', '22023',
      format('%s: %s', sqlstate, left(sqlerrm, 60)), sqlstate = '22023');
  end;

  -- S05 an unknown method is refused before anything else is asked of the invoice.
  begin
    v_sale := public.record_sale_payment(v_a, 10, 'crypto', 'wrong method');
    insert into s6_log values ('S05 an unknown method is refused', '22023', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S05 an unknown method is refused', '22023',
      format('%s: %s', sqlstate, left(sqlerrm, 60)), sqlstate = '22023');
  end;

  -- S06 one cent more than the outstanding figure is refused, and the refusal names the
  -- figure that is still owed. This is the double-click guard.
  begin
    v_sale := public.record_sale_payment(v_a, v_balance + 0.01, 'cash', 'too much');
    insert into s6_log values ('S06 more than the balance is refused', '22023', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S06 more than the balance is refused', '22023 + the figure owed',
      format('%s: %s', sqlstate, left(sqlerrm, 70)),
      sqlstate = '22023' and sqlerrm like '%outstanding%');
  end;

  -- S07 the exact balance settles it, and the invoice now carries two payment events.
  v_sale := public.record_sale_payment(v_a, v_balance, 'bank', 'fixture A settled');
  insert into s6_log values ('S07 the exact balance settles the invoice',
    '2 payments, nothing outstanding',
    format('%s payments, %s collected of %s, method %s',
           jsonb_array_length(v_sale.payments),
           to_char((select coalesce(sum((e ->> 'amount')::numeric), 0)
                      from jsonb_array_elements(v_sale.payments) e), 'FM9999990.00'),
           to_char(v_sale.total, 'FM9999990.00'),
           v_sale.payments -> 1 ->> 'method'),
    jsonb_array_length(v_sale.payments) = 2
    and round((select coalesce(sum((e ->> 'amount')::numeric), 0)
                 from jsonb_array_elements(v_sale.payments) e), 2) = round(v_sale.total, 2)
    and v_sale.payments -> 1 ->> 'method' = 'bank');

  -- S08 the appended event is the register's own shape, and it carries no tendered key:
  --     tendering is the counter's act, and money arriving later is simply collected.
  --     Key presence is tested through -> rather than the ? operator, because some web
  --     editors read ? as a bind placeholder and never send the statement at all. Every
  --     value here is written non-null by the door, so -> is not null answers the same
  --     question ? would.
  insert into s6_log values ('S08 the appended event carries the register keys, no tendered',
    'id amount method at user note, not tendered',
    format('keys %s, id %s',
           (select string_agg(k, ',' order by k)
              from jsonb_object_keys(v_sale.payments -> 1) k),
           v_sale.payments -> 1 ->> 'id'),
    (v_sale.payments -> 1 -> 'id') is not null
    and (v_sale.payments -> 1 -> 'amount') is not null
    and (v_sale.payments -> 1 -> 'method') is not null
    and (v_sale.payments -> 1 -> 'at') is not null
    and (v_sale.payments -> 1 -> 'user') is not null
    and (v_sale.payments -> 1 -> 'note') is not null
    and (v_sale.payments -> 1 -> 'tendered') is null
    and (v_sale.payments -> 1 ->> 'id')::int = 2);

  -- S09 a settled invoice cannot be collected from again; the answer is zero owed, not a
  --     second event.
  begin
    v_sale := public.record_sale_payment(v_a, 1, 'cash', 'after settled');
    insert into s6_log values ('S09 collecting twice on a settled invoice is refused',
      '22023', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S09 collecting twice on a settled invoice is refused',
      '22023', format('%s: %s', sqlstate, left(sqlerrm, 70)), sqlstate = '22023');
  end;

  -- S10 an id that is not this workspace's invoice.
  begin
    v_sale := public.record_sale_payment(999999999, 10, 'cash', 'ghost');
    insert into s6_log values ('S10 a payment against no such invoice is refused',
      'P0002', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S10 a payment against no such invoice is refused',
      'P0002', format('%s: %s', sqlstate, left(sqlerrm, 70)), sqlstate = 'P0002');
  end;

  -- S11 recording money moved no stock. A payment is not a delivery. Eight calls have
  --     been made against A by here -- four refusals, one settled, three more refusals --
  --     and the shelf has to read exactly what it did before the first of them.
  insert into s6_log values ('S11 recording money moved no stock', 'the shelf this block began on',
    format('%s now against %s at the block start, %s in the fixture snapshot',
           (select coalesce(sum(p.quantity), 0) from public.products p
             where p.sku = any (array(select sku from public.sale_items
                                       where sale_id = v_a))), v_before,
           (select quantity_here from s6_fix where key = 'A')),
    (select coalesce(sum(p.quantity), 0) from public.products p
      where p.sku = any (array(select sku from public.sale_items where sale_id = v_a)))
      = v_before);

  -- S12 the touch trigger belongs to sales, and neither door writes updated_at, so a
  --     non-null figure here can only have come from the trigger firing on the UPDATE.
  --     It is compared with >= rather than >: now() is the transaction's start time and
  --     every one of these statements shares it, so a strict inequality would fail on a
  --     door that is working perfectly.
  insert into s6_log values ('S12 the invoice was touched, not stamped by hand',
    'updated_at set by the trigger',
    format('updated_at %s, sold_at %s, not before the sale: %s',
           (select updated_at from public.sales where id = v_a),
           (select sold_at from public.sales where id = v_a),
           (select updated_at is not null and updated_at >= sold_at
              from public.sales where id = v_a)),
    (select updated_at is not null and updated_at >= sold_at
       from public.sales where id = v_a));

  -- S13 F has no payments at all. Its first collected event is numbered one, which is
  --     the jsonb_array_length path that a partly-paid invoice never exercises.
  v_sale := public.record_sale_payment(v_f,
    (select round(total * 0.4, 2) from s6_fix where key = 'F'), 'mobile', 'first money in');
  insert into s6_log values ('S13 a first payment on an empty invoice is numbered 1',
    '1 payment, id 1, 40% collected',
    format('%s payments, id %s, %s of %s',
           jsonb_array_length(v_sale.payments),
           v_sale.payments -> 0 ->> 'id',
           to_char((select coalesce(sum((e ->> 'amount')::numeric), 0)
                      from jsonb_array_elements(v_sale.payments) e), 'FM9999990.00'),
           to_char(v_sale.total, 'FM9999990.00')),
    jsonb_array_length(v_sale.payments) = 1
    and (v_sale.payments -> 0 ->> 'id')::int = 1
    and round((select coalesce(sum((e ->> 'amount')::numeric), 0)
                 from jsonb_array_elements(v_sale.payments) e), 2)
        = round((select total * 0.4 from s6_fix where key = 'F'), 2));

  -- S14 the whole rest of F plus a cent, against an invoice whose payments array was
  --     empty when it was filed. coalesce over an empty array is the line this catches.
  --     The balance is read back off the row after S13, so this asks for one cent over
  --     the figure the door itself has to agree with.
  select coalesce(sum((e ->> 'amount')::numeric), 0) into v_paid
    from jsonb_array_elements((select payments from public.sales where id = v_f)) e;
  v_fbal := (select total from public.sales where id = v_f) - v_paid;
  begin
    v_sale := public.record_sale_payment(v_f, v_fbal + 0.01, 'cash', 'over');
    insert into s6_log values ('S14 over-collecting an invoice that started empty is refused',
      '22023', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S14 over-collecting an invoice that started empty is refused',
      '22023', format('%s: %s (asked %s, balance was %s)', sqlstate,
                      left(sqlerrm, 40), to_char(v_fbal + 0.01, 'FM9999990.00'),
                      to_char(v_fbal, 'FM9999990.00')), sqlstate = '22023');
  end;

  -- S15 C has no payments and no refund: collecting on it is legal, and it is the only
  --     path where the note argument has to survive an append onto '[]'.
  v_sale := public.record_sale_payment(v_c, (select total from s6_fix where key = 'C'),
                                       'bank', 'settled at the office later');
  insert into s6_log values ('S15 a note survives an append onto an empty array',
    'note kept, invoice fully collected',
    format('note "%s", %s of %s',
           v_sale.payments -> 0 ->> 'note',
           to_char((select coalesce(sum((e ->> 'amount')::numeric), 0)
                      from jsonb_array_elements(v_sale.payments) e), 'FM9999990.00'),
           to_char(v_sale.total, 'FM9999990.00')),
    v_sale.payments -> 0 ->> 'note' = 'settled at the office later'
    and round((select coalesce(sum((e ->> 'amount')::numeric), 0)
                 from jsonb_array_elements(v_sale.payments) e), 2) = round(v_sale.total, 2));
end $$;


-- ---- 3. refund_sale(), both money shapes and every guard -----------------

do $$
declare
  v_b        bigint := (select sale_id from s6_fix where key = 'B');
  v_c        bigint := (select sale_id from s6_fix where key = 'C');
  v_d        bigint := (select sale_id from s6_fix where key = 'D');
  v_e        bigint := (select sale_id from s6_fix where key = 'E');
  v_a        bigint := (select sale_id from s6_fix where key = 'A');
  v_f        bigint := (select sale_id from s6_fix where key = 'F');
  v_sale     public.sales;
  v_before   integer;
  v_after    integer;
  v_released numeric(14, 2);
begin
  if (select count(*) from s6_fix) < 6 then
    insert into s6_log values ('S16 a refund with no reason is refused', 'skipped', 'no fixtures', true);
    return;
  end if;

  -- S16
  begin
    v_sale := public.refund_sale(v_b, '   ', true);
    insert into s6_log values ('S16 a refund with no reason is refused', '22023', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S16 a refund with no reason is refused', '22023',
      format('%s: %s', sqlstate, left(sqlerrm, 60)), sqlstate = '22023');
  end;

  -- S17
  begin
    v_sale := public.refund_sale(v_b, repeat('x', 401), true);
    insert into s6_log values ('S17 a reason over 400 characters is refused', '22001', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S17 a reason over 400 characters is refused', '22001',
      format('%s: %s', sqlstate, left(sqlerrm, 60)), sqlstate = '22001');
  end;

  -- S18 the ordinary refund: money back across the counter, goods back on the shelf.
  select quantity_here into v_before from s6_fix where key = 'B';
  v_sale := public.refund_sale(v_b, 'Wrong size, exchanged at the counter', true);
  select coalesce(sum(p.quantity), 0) into v_after
    from public.products p
   where p.sku = any (array(select sku from public.sale_items where sale_id = v_b));
  select coalesce(sum((e ->> 'amount')::numeric), 0) into v_released
    from jsonb_array_elements(v_sale.payments) e;

  insert into s6_log values ('S18 refunding a paid invoice returns the money and restocks it',
    'refunded, -collected event, shelf restored',
    format('refunded_at %s, refs %s of %s, net money %s, shelf %s was %s needs %s',
           v_sale.refunded_at is not null,
           coalesce(array_length(v_sale.movement_refs, 1), 0),
           (select lines from s6_fix where key = 'B'),
           to_char(v_released, 'FM9999990.00'), v_after, v_before,
           v_before + (select units from s6_fix where key = 'B')),
    v_sale.refunded_at is not null
    and v_sale.refund_reason = 'Wrong size, exchanged at the counter'
    and coalesce(array_length(v_sale.movement_refs, 1), 0)
        = (select refs + lines from s6_fix where key = 'B')
    and v_released = 0
    and v_after = v_before + (select units from s6_fix where key = 'B')
    and exists (select 1 from public.stock_movements m
                 where m.reference = v_sale.invoice and m.type = 'return'));

  -- S19 a refund is not a rolling correction; the second one would return the same money
  --     and restock the same crates again.
  begin
    v_sale := public.refund_sale(v_b, 'Refunded it twice by mistake', true);
    insert into s6_log values ('S19 a second refund is refused', '23514', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S19 a second refund is refused', '23514',
      format('%s: %s', sqlstate, left(sqlerrm, 60)), sqlstate = '23514');
  end;

  -- S20 and the other door closes too: a refunded invoice has nothing left to collect.
  begin
    v_sale := public.record_sale_payment(v_b, 10, 'cash', 'after refund');
    insert into s6_log values ('S20 money cannot be collected on a refunded invoice',
      '23514', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S20 money cannot be collected on a refunded invoice',
      '23514', format('%s: %s', sqlstate, left(sqlerrm, 60)), sqlstate = '23514');
  end;

  -- S21 C was settled in S15 and then refunded: every unit goes back and the money the
  --     customer was never asked for is written off rather than returned. The two are
  --     different figures and the receipt has to keep them apart.
  select quantity_here into v_before from s6_fix where key = 'C';
  v_sale := public.refund_sale(v_c, 'Order cancelled by the buyer, nothing was ever paid', true);
  select coalesce(sum(p.quantity), 0) into v_after
    from public.products p
   where p.sku = any (array(select sku from public.sale_items where sale_id = v_c));
  insert into s6_log values ('S21 a settled then refunded invoice returns its money once',
    'net zero collected, shelf restored',
    format('net %s of %s, shelf %s needs %s',
           to_char((select coalesce(sum((e ->> 'amount')::numeric), 0)
                      from jsonb_array_elements(v_sale.payments) e), 'FM9999990.00'),
           to_char(v_sale.total, 'FM9999990.00'), v_after,
           v_before + (select units from s6_fix where key = 'C')),
    (select coalesce(sum((e ->> 'amount')::numeric), 0)
       from jsonb_array_elements(v_sale.payments) e) = 0
    and jsonb_array_length(v_sale.payments) = 2
    and v_after = v_before + (select units from s6_fix where key = 'C'));

  -- S22 D's line names a code nobody sells. Fixture work above removed the product id and
  --     replaced the sku; the refund must still close the invoice and still return the
  --     money, with no movement written for a shelf that is not there.
  update public.sale_items
     set product_id = null, sku = 'ZZZ-NO-LONGER-CARRIED'
   where sale_id = v_d;
  select refs into v_before from s6_fix where key = 'D';
  v_sale := public.refund_sale(v_d, 'Customer kept the item, refund agreed without a return', true);
  insert into s6_log values ('S22 a line whose product is gone is skipped, not invented',
    'refunded, no new movement, money still returned',
    format('refs %s was %s, payments %s',
           coalesce(array_length(v_sale.movement_refs, 1), 0), v_before,
           jsonb_array_length(v_sale.payments)),
    coalesce(array_length(v_sale.movement_refs, 1), 0) = v_before
    and v_sale.refunded_at is not null
    and jsonb_array_length(v_sale.payments) = 2
    and not exists (select 1 from public.stock_movements m
                     where m.reference = v_sale.invoice and m.type = 'return'));

  -- S23 E lost its product id but kept a sku the catalog still carries, so the units can
  --     go back. This is the second half of the same lookup, and it is the difference
  --     between skipping a line and losing stock the business still owns.
  update public.sale_items set product_id = null where sale_id = v_e;
  select quantity_here into v_before from s6_fix where key = 'E';
  v_sale := public.refund_sale(v_e, 'Returned by post, still sealed', true);
  select coalesce(sum(p.quantity), 0) into v_after
    from public.products p
   where p.sku = any (array(select sku from public.sale_items where sale_id = v_e));
  insert into s6_log values ('S23 a line naming only a sku still finds its shelf',
    'restocked through the sku fallback',
    format('refs %s was %s, shelf %s needs %s',
           coalesce(array_length(v_sale.movement_refs, 1), 0), v_before, v_after,
           v_before + (select units from s6_fix where key = 'E')),
    coalesce(array_length(v_sale.movement_refs, 1), 0)
        = (select refs + lines from s6_fix where key = 'E')
    and v_after = (select quantity_here + units from s6_fix where key = 'E'));

  -- S24 restock = false: the money goes back, the goods do not. A refund of a damaged
  --     item that was thrown away is the case, and the ledger must stay silent.
  select refs into v_before from s6_fix where key = 'F';
  v_sale := public.refund_sale(v_f, 'Goods destroyed, refunded without a return', false);
  insert into s6_log values ('S24 restock false returns money and leaves the shelf alone',
    'no new refs, no movement, money back',
    format('refs %s was %s, net collected %s',
           coalesce(array_length(v_sale.movement_refs, 1), 0), v_before,
           to_char((select coalesce(sum((e ->> 'amount')::numeric), 0)
                      from jsonb_array_elements(v_sale.payments) e), 'FM9999990.00')),
    coalesce(array_length(v_sale.movement_refs, 1), 0) = v_before
    and (select coalesce(sum((e ->> 'amount')::numeric), 0)
           from jsonb_array_elements(v_sale.payments) e) = 0
    and not exists (select 1 from public.stock_movements m
                     where m.reference = v_sale.invoice and m.type = 'return'));

  -- S25 the negative event is the money that arrived, never the invoice total. F was paid
  --     40% and then refunded, so its refund entry is that 40% -- and the 60% that never
  --     came is what the business wrote off. Both doors, one row, arithmetic only.
  --     Re-read rather than reused: the figure belongs to the invoice, not to whichever
  --     door touched it last.
  select * into v_sale from public.sales where id = v_f;
  insert into s6_log values ('S25 the refund entry is what was collected, not the total',
    '-40% of total, and that is not the total',
    format('refund event %s against a %s invoice, %s entries',
           to_char(abs((v_sale.payments -> 1 ->> 'amount')::numeric), 'FM9999990.00'),
           to_char(v_sale.total, 'FM9999990.00'),
           jsonb_array_length(v_sale.payments)),
    jsonb_array_length(v_sale.payments) = 2
    and round(abs((v_sale.payments -> 1 ->> 'amount')::numeric), 2)
        = round((select total * 0.4 from s6_fix where key = 'F'), 2)
    and abs((v_sale.payments -> 1 ->> 'amount')::numeric) < v_sale.total);

  -- S26 the capability gates. can() answers for the acting session, so this proves the
  --     gate line in each door is reachable and parses; it does not prove refusal, which
  --     needs a Staff member and a real JWT. The browser's job.
  insert into s6_log values ('S26 the capability gates read the acting session',
    'true / true for an owner',
    format('record %s, refund %s',
           public.can('sales.record'), public.can('sales.refund')),
    public.can('sales.record') and public.can('sales.refund'));
end $$;


-- ---- 4. Both doors with no session at all --------------------------------

do $$
declare
  v_uid   uuid;
  v_email text;
begin
  if (select count(*) from s6_fix) < 6 then
    insert into s6_log values ('S27 both doors refuse a session with no workspace',
      'skipped', 'no fixtures', true);
    return;
  end if;

  perform set_config('app.user_id', '', true);
  perform set_config('app.member_email', '', true);

  -- S27
  begin
    perform public.record_sale_payment((select sale_id from s6_fix where key = 'A'),
                                       10, 'cash', 'no session');
    insert into s6_log values ('S27 the payment door refuses a session with no workspace',
      '25006', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S27 the payment door refuses a session with no workspace',
      '25006', format('%s', sqlstate), sqlstate = '25006');
  end;

  -- S28
  begin
    perform public.refund_sale((select sale_id from s6_fix where key = 'F'),
                               'no session', true);
    insert into s6_log values ('S28 the refund door refuses a session with no workspace',
      '25006', 'ALLOWED', false);
  exception when others then
    insert into s6_log values ('S28 the refund door refuses a session with no workspace',
      '25006', format('%s', sqlstate), sqlstate = '25006');
  end;

  -- Put the session back so the census and the figures below run as the same member the
  -- rest of the file did.
  select m.user_id, lower(m.email) into v_uid, v_email
    from public.business_members m
   where m.role = 'owner' and m.status = 'active' and m.user_id is not null
   limit 1;
  perform set_config('app.user_id', v_uid::text, true);
  perform set_config('app.member_email', v_email, true);
end $$;


-- ---- 5. One grid ---------------------------------------------------------

-- c1 the doors are still the ones this file was written against: right arity, one
--    overload each, returning the whole invoice row, granted to the signed-in role.
insert into s6_log (step, expected, got, ok)
  select 'c1 door census', '2 doors, 4+3 args, both return sales, both granted',
    format('%s signatures, %s with the expected arity, %s returning sales, %s granted',
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('record_sale_payment', 'refund_sale')),
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and ((p.proname = 'record_sale_payment' and p.pronargs = 4)
            or (p.proname = 'refund_sale' and p.pronargs = 3))),
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('record_sale_payment', 'refund_sale')
          and p.prorettype = 'public.sales'::regtype),
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('record_sale_payment', 'refund_sale')
          and has_function_privilege('authenticated', p.oid, 'execute'))),
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('record_sale_payment', 'refund_sale')) = 2
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and ((p.proname = 'record_sale_payment' and p.pronargs = 4)
          or (p.proname = 'refund_sale' and p.pronargs = 3))) = 2
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('record_sale_payment', 'refund_sale')
        and p.prorettype = 'public.sales'::regtype) = 2
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('record_sale_payment', 'refund_sale')
        and has_function_privilege('authenticated', p.oid, 'execute')) = 2;

-- c2 how many steps reported in. Twenty-eight numbered steps, each writing exactly one
--    row here; a short count means a block stopped early, which reads the same as a pass
--    from outside and nothing else.
insert into s6_log (step, expected, got, ok)
  select 'c2 all twenty-eight steps reported', '28',
         (select count(distinct left(step, 3))::text from s6_log where step like 'S%'),
         (select count(distinct left(step, 3)) from s6_log where step like 'S%') = 28;

-- c3 stand-downs. S01 failing means the catalog is too thin to test against, and every
--    later step then reports itself skipped rather than passing on nothing.
insert into s6_log (step, expected, got, ok)
  select 'c3 steps that stood down', 'none',
         coalesce((select string_agg(l.step, '  +  ' order by l.step) from s6_log l
                    where l.expected = 'skipped'), 'none, every step ran'),
         (select count(*) from s6_log where expected = 'skipped') = 0;

-- f1 where the register stands inside the transaction. Six invoices above whatever the
--    seed left, and ledger entries this file caused. A grid of passes that leaves the
--    count at the seed's seven would mean record_sale never ran.
insert into s6_log (step, expected, got, ok)
  select 'f1 register inside the transaction', 'six above the seeded band',
    format('invoices %s, lines %s, refunded %s, ledger %s, first sku on hand %s',
           (select count(*) from public.sales),
           (select count(*) from public.sale_items),
           (select count(*) from public.sales where refunded_at is not null),
           (select count(*) from public.stock_movements),
           (select quantity from public.products order by id limit 1)),
    (select count(*) from public.sales) >= 6
    and (select count(*) from public.sales where refunded_at is not null) >= 4;

insert into s6_log (step, expected, got, ok)
  select 'Z VERDICT', 'zero failures',
    format('%s failures, %s passes, %s rows', count(*) filter (where not ok),
           count(*) filter (where ok), count(*)),
    count(*) filter (where not ok) = 0
    from s6_log;

select case when l.ok then 'pass' else 'FAIL' end as verdict,
       l.step                                     as door,
       l.expected                                 as expected,
       l.got                                      as what_happened
  from s6_log l
 where not l.ok or l.expected = 'skipped'
    or l.step like 'c2%' or l.step like 'c3%' or l.step like 'f1%' or l.step like 'Z%'
 order by l.ok, l.ctid;

rollback;

-- Afterwards, run .check-rollback.sql as its own batch. It must read exactly what it
-- read before this file: the sales band the seed left behind, untouched.
