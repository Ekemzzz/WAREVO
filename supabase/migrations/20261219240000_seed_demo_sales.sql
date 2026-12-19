-- ---------------------------------------------------------------------------
-- Stage 6, part two: a first band of invoices, filed through record_sale()
-- ---------------------------------------------------------------------------
--
-- The sales register is empty. 20261219000000 created the tables, and
-- 20261219180000 seeded only masters and opening balances, so the Sales page has
-- been reading zero rows since. This file gives it something to read, and it gives
-- it that something through the same door the counter uses: there is not one
-- insert into sales or sale_items below. Seven calls to record_sale(), and one to
-- refund_sale(). That is the difference between a seeded register and a fiction —
-- what the page shows afterwards is what a person using the page would have
-- produced, down to the ledger entries each invoice owns.
--
-- WHY SEVEN AND NOT THE DEMO'S HUNDRED AND FIFTY EIGHT
--
-- mockData hands the Sales page 158 invoices. Most of them cannot come across, and
-- the reason is the ledger rather than the money. post_stock_movement() stamps
-- occurred_at = now() and takes no timestamp argument, because a movement dated
-- after the fact would sit out of order in a chain whose whole purpose is to be
-- read in time order: each entry stores the previous and the new quantity computed
-- against the shelf at the moment it landed. Back-dating the sales therefore means
-- back-dating 117 units of movements without back-dating the shelf they moved, and
-- the ledger would stop reconciling. So every invoice here is dated today, and the
-- date windows on the page show a single day until the workspace has history of its
-- own. That is the honest shape of a register started now.
--
-- The volume is the other half. A full replay of the demo's sales would take some
-- nine hundred units out of a shelf holding three thousand, with several SKUs
-- selling far more than they have. Section 3 refuses the whole file if any SKU
-- cannot cover its own demand, so a workspace that has already been traded in
-- during Stages 3 and 5 gets a clear answer instead of a half-seeded register.
--
-- SO-2305 IS NOT HERE
--
-- The demo's Zenith Sports Hub invoice carries forty units in its summary and an
-- empty lines array. record_sale() refuses an invoice with no lines — "an invoice
-- with no lines is not a sale" — and it is right: an unpaid forty-unit document with
-- nothing on it is exactly the record that cannot be received, refunded or audited.
-- Its role, an unpaid invoice with no money against it, is covered by the two
-- partials, which do have lines. Nothing was invented to take its place.
--
-- THE MONEY IS THE LINES, NOT THE DEMO'S SUMMARY
--
-- record_sale() prices each line and adds the invoice up itself, so three of these
-- totals differ from the figures the old screen printed: the Sunrise invoice is
-- 451.96 rather than 412.60, the Aisha refund is 123.50 rather than 168.90, and the
-- Highland order is 2539.75 rather than 2745.00. Those gaps are the ones the
-- register already labels `unreconciled` in the demo. Here there is nothing to
-- reconcile, because the total and the lines cannot disagree: the lines decide.
-- Discount and tax are zero throughout for the same reason — a seeded tax rate
-- would be a number nobody charged.
--
-- The two partials keep the balances the demo stated. What the customer had not yet
-- paid is the more useful half of that pair to hold still, because it is what the
-- page's Outstanding column reads: Lakeview owes 620.00 and Highland 900.00, and
-- both are left owing on purpose. They are the standing invitation for the browser
-- check — record_sale_payment() has to be able to settle them, and until it does
-- the register has to keep showing them as partial.
--
-- IDEMPOTENT, IN ONE DIRECTION
--
-- It seeds only into an empty register and otherwise reports that it stood down.
-- Running it twice cannot double the history, and running it after the workspace has
-- started selling cannot mix invented invoices with real ones. If it needs seeding
-- again, empty sales and sale_items deliberately first.
--
-- The stock checks are therefore deltas. Row 6 and row 7 of the grid measure what
-- left the shelf *while this file ran*, so they hold whether the workspace is fresh
-- or has already been traded in. 3,146 is the catalog's opening figure and is not
-- what the shelf should read after this file; 115 units fewer than whenever it
-- started is.
--
-- RUN IT
--
-- Whole file, in one go, after 20261219230000. It opens and closes its own
-- transaction, so a failure anywhere — including a shelf that cannot cover a line —
-- leaves nothing behind. Read the twelve rows at the bottom; rows 6 and 7 are the
-- ones that say what this did to the warehouse. If you saw the stand-down NOTICE
-- instead, the register was not empty and these rows describe what was already
-- there.
--
-- Every reference reads DEMO, which is what they are. An invoice is a printed
-- document and a seeded one should not have to be discovered later.

begin;

-- ---- 0. Act as a real session --------------------------------------------
--
-- record_sale() and refund_sale() are security invoker and take the workspace from
-- current_business_id(), which wants the two settings the app's JWT normally
-- supplies. The SQL editor has no JWT, so the session is forged the way the catalog
-- seed proved it could be, and the identity is read from the owner's own membership
-- row so this file works against any project.
--
-- Forging it is not only a convenience: it is what makes the two doors' capability
-- gates run. The editor holds the table and so walks past row level security, and a
-- door that reached only its policies would never be exercised here. public.can()
-- is a plain function call, so sales.record and sales.refund are checked for real.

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

  -- Local to this transaction, so the editor is left clean afterwards.
  perform set_config('app.user_id', v_uid::text, true);
  perform set_config('app.member_email', v_email, true);

  if public.current_business_id() is null then
    raise exception 'Session set but no workspace resolved for user %.', v_uid;
  end if;
end $$;


-- ---- 1. The shelf, before anything is sold --------------------------------
--
-- Captured first, because it is the only way to state what this file did rather
-- than what it hopes the warehouse holds.

create temp table seed_sale_before on commit drop as
select upper(p.sku) as sku, p.id as product_id, p.quantity as quantity
  from public.products p
 where p.business_id = public.current_business_id();

create temp table seed_sale_before_totals on commit drop as
select (select coalesce(sum(quantity), 0) from seed_sale_before) as units,
       (select count(*) from public.stock_movements
         where business_id = public.current_business_id())        as movements;

-- The expected net effect of the whole band, per SKU: what the seven invoices take
-- out, less the two lines the refund puts back. Row 7 of the grid holds the shelf to
-- this line by line, so a mistyped quantity cannot pass as merely "115 fewer units".

create temp table seed_sale_plan on commit drop as
select v.sku::text as sku, v.delta::integer as delta
  from (values
    ('MRP-1042', -27),  -- 2 on SO-3001, 25 on SO-3006
    ('MRP-1031', -34),  -- 4 on SO-3001, 30 on SO-3006
    ('MRP-1015',  -2),
    ('MRP-1008', -14),
    ('MRP-1038', -13),  -- 12 on SO-3002, 1 on SO-3003, none returned
    ('MRP-1024',  -2),
    ('MRP-1035',  -1),
    ('MRP-0991', -18),
    ('MRP-1019',   0),  -- sold and refunded, so the shelf ends where it began
    ('MRP-1012',   0),  -- as above
    ('MRP-1027',  -2),
    ('MRP-1001',  -2)
  ) as v (sku, delta);


-- ---- 2. The invoices, as the counter would have typed them ---------------
--
-- Only sku, qty and price are given. record_sale() resolves the product, snapshots
-- its name and category onto the line, and takes the line's cost from the catalog —
-- the same three things the page does, which is why no name appears below and why a
-- renamed SKU cannot be made to have been called something else in the past.
--
-- `balance` is what should still be owed when the invoice is filed, so the money
-- handed over is derived rather than typed: tendered = the lines - the balance.

create temp table seed_sale_invoices on commit drop as
select v.seq::integer          as seq,
       v.customer::text        as customer,
       v.channel::text         as channel,
       v.method::text          as method,
       v.balance::numeric(14, 2) as balance,
       v.refund::boolean       as refund,
       v.refund_reason::text   as refund_reason,
       v.lines::jsonb          as lines
  from (values

  -- The newest first in the demo, and first in the numbering here too, so the
  -- highest invoice is the last one filed and the register's newest-first sort
  -- reads the same way it did on the old screen.
  (1, 'Sunrise Retail', 'Counter', 'cash', 0, false, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1042', 'qty', 2,  'price', 79.99),
     jsonb_build_object('sku', 'MRP-1031', 'qty', 4,  'price', 18.00),
     jsonb_build_object('sku', 'MRP-1015', 'qty', 2,  'price', 109.99))),

  -- Wholesale, paid in part. The 620.00 left here is the figure the browser check
  -- settles with record_sale_payment().
  (2, 'Lakeview Boutique', 'Wholesale', 'bank', 620.00, false, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1008', 'qty', 14, 'price', 42.00),
     jsonb_build_object('sku', 'MRP-1038', 'qty', 12, 'price', 94.50))),

  (3, 'Marcus Adeyemi', 'Online', 'card', 0, false, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1038', 'qty', 1,  'price', 94.50),
     jsonb_build_object('sku', 'MRP-1024', 'qty', 2,  'price', 59.00),
     jsonb_build_object('sku', 'MRP-1035', 'qty', 1,  'price', 49.90))),

  (4, 'Vireo Retail', 'Online', 'mobile', 0, false, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-0991', 'qty', 18, 'price', 45.00))),

  -- The refund case: paid at the counter in cash, then everything came back. Both
  -- lines go to shelves that hold them, so the door restocks two of two and the
  -- written-off figure is zero — which is the difference between a refund of money
  -- and a write-off of debt that the receipt has to be able to state separately.
  (5, 'Aisha Bello', 'Counter', 'cash', 0, true,
   'Wrong size, the shoes and the bracelet set both came back the same afternoon',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1019', 'qty', 1,  'price', 119.00),
     jsonb_build_object('sku', 'MRP-1012', 'qty', 1,  'price', 4.50))),

  (6, 'Highland Outfitters', 'Wholesale', 'account', 900.00, false, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1042', 'qty', 25, 'price', 79.99),
     jsonb_build_object('sku', 'MRP-1031', 'qty', 30, 'price', 18.00))),

  -- Online, charged to an account card, with the two tightest shelves in the band:
  -- two of five blenders and two of eight refrigerators. If any of this workspace's
  -- earlier trading took those, section 3 stops the whole file rather than
  -- overselling them.
  (7, 'Tomas Rinkis', 'Online', 'card', 0, false, '',
   jsonb_build_array(
     jsonb_build_object('sku', 'MRP-1027', 'qty', 2,  'price', 29.99),
     jsonb_build_object('sku', 'MRP-1001', 'qty', 2,  'price', 350.00)))

  ) as v (seq, customer, channel, method, balance, refund, refund_reason, lines);


-- ---- 3. File them through the door ---------------------------------------

do $$
declare
  v_business text := public.current_business_id();
  v_held     integer;
  v_short    record;
  v_subtotal numeric(14, 2);
  v_tendered numeric(14, 2);
  v_sale     public.sales;
  r          record;
begin
  select count(*) into v_held from public.sales where business_id = v_business;

  if v_held > 0 then
    raise notice 'The register already holds % invoice%s, so the demo sale seed stood down.',
      v_held, case when v_held = 1 then '' else 's' end;
    return;
  end if;

  -- Pre-flight, before the first invoice draws a number. record_sale() prices a
  -- line from the catalog and refuses a shelf that will not cover it, so an
  -- oversell would abort the transaction anyway — but it would abort on the third
  -- invoice with two already filed, and the message would name one SKU while the
  -- plan needed four. Asking the whole band at once answers the question once.
  --
  -- Gross demand, not net: the two restocks happen after their own sale, so no
  -- returned unit can be sold twice by trusting it back early.
  select d.sku, d.want, coalesce(b.quantity, 0) as have
    into v_short
    from (
      select upper(t.elem ->> 'sku') as sku,
             sum((t.elem ->> 'qty')::integer) as want
        from seed_sale_invoices s
        cross join lateral jsonb_array_elements(s.lines) as t (elem)
       group by 1
    ) d
    left join seed_sale_before b on b.sku = d.sku
   where coalesce(b.quantity, 0) < d.want
   order by d.want - coalesce(b.quantity, 0) desc
   limit 1;

  if found then
    raise exception 'Cannot seed this band: the shelf holds % of %, but the invoices ask for %. Nothing was filed. Record the stock in or trim the quantities in seed_sale_invoices.',
      v_short.have, v_short.sku, v_short.want
      using errcode = '23514';
  end if;

  -- The invoice numbers continue from 3000, which is what sale_invoice_seq starts
  -- at. No setval here, deliberately: the demo register ran out at SO-2311 and the
  -- gap between that and SO-3001 is the reason a number quoted on the old screen
  -- can never be re-issued against different goods. The sequence belongs to the
  -- workspace and only ever moves forward.
  for r in
    select * from seed_sale_invoices order by seq
  loop
    select coalesce(sum((t.elem ->> 'qty')::numeric * (t.elem ->> 'price')::numeric), 0)
      into v_subtotal
      from jsonb_array_elements(r.lines) as t (elem);

    v_tendered := round(v_subtotal - r.balance, 2);

    if v_tendered < 0 then
      raise exception '% was set to leave % outstanding, which is more than its lines charge. Fix seed_sale_invoices.',
        r.customer, r.balance
        using errcode = '22023';
    end if;

    v_sale := public.record_sale(
      p_customer  => r.customer,
      p_lines     => r.lines,
      p_channel   => r.channel,
      p_contact   => '',
      p_discount  => 0,
      p_tax_rate  => 0,
      p_tendered  => v_tendered,
      p_method    => r.method,
      p_reference => 'DEMO',
      p_note      => '');

    -- Filed first, refunded second, in the same transaction: the refund has to find
    -- an invoice whose movements already exist, which is the only order in which
    -- "the goods came back" means anything.
    if r.refund then
      v_sale := public.refund_sale(v_sale.id, r.refund_reason, true);
    end if;
  end loop;

  raise notice 'Filed % invoices through record_sale(), % of them refunded through refund_sale().',
    (select count(*) from public.sales where business_id = v_business),
    (select count(*) from public.sales where business_id = v_business and refunded_at is not null);
end $$;


-- ---- 4. Read it back ------------------------------------------------------
--
-- One grid, because the editor shows only the last result set of a batch.
--
-- Rows 3 to 5 are the money as the seven invoices hold it, and they are stated as
-- absolute figures because the register was proven empty before the first call.
-- Row 4 is collected money after the refund took its 123.50 back across the counter,
-- and row 5 is what the two live partials still owe — the refunded invoice is
-- excluded there because its goods and its money both came back, so nothing is
-- outstanding on it and the page says so by arithmetic rather than by a status.
--
-- Rows 6 and 7 are the point of the file: 115 units left the shelf, two came back,
-- and every SKU moved by exactly what its own lines said.

select * from (values
  ('1 invoices filed',
   (select count(*)::text from public.sales
     where business_id = public.current_business_id()), '7'),
  ('2 lines filed',
   (select count(*)::text from public.sale_items i
      join public.sales s on s.id = i.sale_id
     where s.business_id = public.current_business_id()), '15'),
  ('3 money billed, to the cent',
   (select to_char(coalesce(sum(total), 0), 'FM9999990.00') from public.sales
     where business_id = public.current_business_id()), '6669.59'),
  ('4 money collected, refund taken back off',
   (select to_char(coalesce(sum((
             select coalesce(sum((e.entry ->> 'amount')::numeric), 0)
               from jsonb_array_elements(s.payments) as e (entry))), 0), 'FM9999990.00')
      from public.sales s
     where s.business_id = public.current_business_id()), '5026.09'),
  ('5 still outstanding, live invoices only',
   (select to_char(coalesce(sum(s.total - (
             select coalesce(sum((e.entry ->> 'amount')::numeric), 0)
               from jsonb_array_elements(s.payments) as e (entry))), 0), 'FM9999990.00')
      from public.sales s
     where s.business_id = public.current_business_id()
       and s.refunded_at is null), '1520.00'),
  ('6 units off the shelf, net of the returns',
   (select ((select units from seed_sale_before_totals) -
            (select coalesce(sum(quantity), 0) from public.products
              where business_id = public.current_business_id()))::text), '115'),
  ('7 per-SKU deltas match the plan',
   (select count(*)::text from seed_sale_plan p
      left join seed_sale_before b on b.sku = p.sku
      left join public.products e
        on upper(e.sku) = p.sku and e.business_id = public.current_business_id()
     where e.id is null or b.sku is null or (e.quantity - b.quantity) <> p.delta), '0'),
  ('8 ledger entries the invoices name',
   (select coalesce(sum(coalesce(array_length(movement_refs, 1), 0)), 0)::text
      from public.sales
     where business_id = public.current_business_id()), '17'),
  ('9 movements posted against these invoices',
   (select count(*)::text from public.stock_movements m
     where m.business_id = public.current_business_id()
       and m.reference in (select invoice from public.sales
                            where business_id = public.current_business_id())), '17'),
  ('10 refunded / units back on the shelf',
   (select (select count(*)::text from public.sales
             where business_id = public.current_business_id()
               and refunded_at is not null)
      || ' / ' ||
      (select coalesce(sum(m.quantity), 0)::text from public.stock_movements m
        where m.business_id = public.current_business_id()
          and m.type = 'return'
          and m.reference in (select invoice from public.sales
                               where business_id = public.current_business_id()))), '1 / 2'),
  ('11 nothing collected above its own total',
   (select count(*)::text from public.sales s
     where s.business_id = public.current_business_id()
       and (select coalesce(sum((e.entry ->> 'amount')::numeric), 0)
              from jsonb_array_elements(s.payments) as e (entry)) > s.total), '0'),
  ('12 every subtotal equals its own lines',
   (select count(*)::text from public.sales s
     where s.business_id = public.current_business_id()
       and s.subtotal <> coalesce((select sum(i.quantity * i.price)
                                     from public.sale_items i
                                    where i.sale_id = s.id), 0)), '0')
) as v (what, found, expected);

commit;
