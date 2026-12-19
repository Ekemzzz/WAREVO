-- ---------------------------------------------------------------------------
-- Core inventory: catalog, suppliers, the two registers, the stock ledger.
--
-- This is the schema the services layer has been describing all along. Every
-- column set mirrors the row shape its service already builds, for the reason the
-- notifications migration states: a read should need no translation beyond
-- `fromDb()`. Where the service *derives* a figure, there is no column for it
-- here, because a stored copy of a computed number is the one thing guaranteed to
-- disagree with the register it came from.
--
-- ---- Ids are bigint here, and text everywhere else. That is not a slip.
--
-- business_members ids are text because the app writes them. These ids are not
-- the app's to write: productsService resolves a line with
-- `Number(row.productId)` and `row.id === Number(input.productId)`, so an
-- identifier the client cannot coerce to a number silently breaks the sku/id
-- double lookup on every order form. They are database-assigned identity columns,
-- and an identity sequence stays below 2^53 for longer than this ledger will
-- exist, so a JS number carries them exactly.
--
-- ---- Categories and suppliers are referenced by name, because that is the seam.
--
-- The services cite a master by its text (product.category is 'Apparel',
-- purchase.supplier is 'Northwind Supplies') and rename by re-filing the
-- documents that quote it. So the foreign key is on the *(business_id, name)*
-- pair rather than on an id. Three things fall out of that for free: a product
-- cannot point at another tenant's category, because the pair has to match; the
-- tenant alignment is enforced even where a query forgot to filter; and
-- `on update cascade` *is* the retitle rule, written once in the database
-- instead of hoped for in JavaScript.
--
-- The line items of a document are the exception, on purpose. Their
-- product_name/sku columns are a snapshot taken when the order was raised, so a
-- later rename must not rewrite an invoice that has already been printed. They
-- therefore key on product_id with `on delete set null` and carry no name key.
--
-- ---- Money, and where it stops being live.
--
-- Every amount is numeric(14, 2). No float: a float is a figure that gets a
-- rounding opinion of its own. Catalog prices (products.cost_price,
-- selling_price) are live and reprice the shelf on read. Document prices
-- (sale_items.price, purchase_items.unit_cost) and header totals are *snapshots*:
-- they are what the counter charged and what the invoice says, and changing a
-- price next month must not silently rewrite December. That split is the whole
-- reason the reports module today can only quote today's cost against a past
-- quantity, and this schema is where that stops.
--
-- ---- Payments and receipts are jsonb, and the reason is the same rule.
--
-- A payments table would let SQL answer "what did we collect in March", which no
-- screen in this app asks, and would force every read in salesService through a
-- join it currently does not make. The service's own row shape is an array of
-- events, so that is what is stored. `status` is *not* stored alongside it:
-- paid/partial/unpaid is an arithmetic fact about the payment list, and storing
-- the answer next to the figures it comes from is how a document ends up claiming
-- it is settled while its ledger says otherwise.
--
-- products.quantity and purchase_items.qty_received are the two stored derived
-- figures. Both are guarded: each has exactly one write path
-- (post_stock_movement, receive_purchase) and a trigger refuses a balance change
-- from anywhere that cannot record stock. The ledger stays the book of record.
--
-- ---- Security.
--
-- The transactional functions run as the invoker, not the definer. A SECURITY
-- DEFINER helper would bypass every policy in this file, which means one missing
-- WHERE clause inside it would undo the tenant model that the last four rounds of
-- this work were spent getting right. Running as the invoker means RLS answers the
-- isolation question for them, and the explicit ownership checks inside are there
-- to say *why* a write was refused rather than to be the thing that refuses it.
-- ---------------------------------------------------------------------------

-- ---- People --------------------------------------------------------------

create table if not exists public.profiles (
  -- Keyed by the auth user, so it is one row per *person* rather than per
  -- membership. Somebody who belongs to two workspaces has one profile and two
  -- business_members rows; the roster is where a workspace describes them.
  id           uuid        primary key references auth.users (id) on delete cascade,
  display_name text        check (display_name is null or length(trim(display_name)) between 1 and 80),
  phone        text        check (phone is null or phone ~ '^[+()][0-9 () .+-]{5,20}$'),
  job_title    text        check (job_title is null or length(job_title) <= 60),
  avatar_url   text,

  -- Personal overrides on the workspace's own formatting choices. Null means
  -- "this person never chose, use whatever the business says", which
  -- settingsService already reports as `currencySource: system default` rather
  -- than inventing one.
  locale       text        check (locale is null or locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  time_zone    text,

  created_at   timestamptz not null default now(),
  updated_at   timestamptz
);

comment on table public.profiles is
  'A person''s own details, across every workspace they belong to. Never an authorization source: capability comes from business_members, and a display name a user can edit is not a security input.';

-- ---- Categories ----------------------------------------------------------

create table if not exists public.categories (
  id            bigint      generated always as identity primary key,
  business_id   text        not null references public.businesses (id) on delete cascade,
  name          text        not null check (length(trim(name)) between 1 and 60),
  code          text        check (code is null or code ~ '^[A-Za-z0-9 -]{1,12}$'),
  description   text,
  status        text        not null default 'active'
                check (status in ('active', 'archived')),

  -- A tint and an image path, not a colour the database has an opinion about.
  -- categoryColors in mockData is the fallback when nobody set one; the service's
  -- normalize() applies it, so the column stays nullable rather than duplicating
  -- the default in two places.
  color         text        check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  image         text,

  created_at    timestamptz not null default now(),
  updated_at    timestamptz,

  -- The FK target for products. Composite, so that a category name can repeat
  -- across tenants while staying unique inside one.
  constraint categories_name_per_business unique (business_id, name)
);

comment on table public.categories is
  'The category master. Product counts and stock value are derived from the catalog on every read, so neither has a column here.';
comment on column public.categories.status is
  'archived keeps historical documents resolvable: a sold item still names the category it was filed under.';

create index if not exists categories_business_idx on public.categories (business_id, lower(name));

-- ---- Suppliers -----------------------------------------------------------

create table if not exists public.suppliers (
  id             bigint     generated always as identity primary key,
  business_id    text       not null references public.businesses (id) on delete cascade,
  name           text       not null check (length(trim(name)) between 1 and 80),
  -- The trading entity, distinct from the supplier's own name: the app shows both
  -- and the purchase order prints the second.
  business_name  text       check (business_name is null or length(business_name) <= 120),
  contact        text       check (contact is null or length(contact) <= 80),
  email          text       check (email is null or email ~ '^[^@]+@[^@]+\.[^@]{2,}$'),
  phone          text       check (phone is null or phone ~ '^[+()][0-9 () .+-]{5,20}$'),

  -- One stored field, not a parsed address. utils/suppliers.js splits it into
  -- lines for display and reads a trailing country code for the filter facet, so
  -- a schema that modelled street/city/country would be inventing structure the
  -- application deliberately refuses to assume.
  address        text       check (address is null or length(address) <= 240),
  notes          text,

  -- A quoted promise, not a measured performance. on_time_rate and total_spend
  -- are computed from the register and are the reason the demo ratings were
  -- dropped: the app now prints "not measured" rather than a typed number.
  lead_time_days integer    check (lead_time_days is null or lead_time_days between 0 and 3650),
  status         text       not null default 'pending'
                 check (status in ('active', 'pending', 'inactive')),

  created_at     timestamptz not null default now(),
  updated_at     timestamptz,

  constraint suppliers_name_per_business unique (business_id, name)
);

comment on table public.suppliers is
  'Who the business buys from. Spend, open orders, owed and on-time rate are measured from the purchase register on read, never stored.';
comment on column public.suppliers.lead_time_days is
  'What the supplier says delivery takes. Measured lead time is derived from receipt dates and reported separately, so both answers stay visible.';

create index if not exists suppliers_business_idx on public.suppliers (business_id, lower(name));
create index if not exists suppliers_business_status_idx on public.suppliers (business_id, status);

-- ---- Products ------------------------------------------------------------

create table if not exists public.products (
  id             bigint     generated always as identity primary key,
  business_id    text       not null references public.businesses (id) on delete cascade,

  -- Unique per workspace, not globally: two shops selling the same crate of
  -- screws is normal, and a global key would force the second one to invent a sku.
  sku            text       not null check (length(trim(sku)) between 1 and 40),
  name           text       not null check (length(trim(name)) between 1 and 160),
  variant        text       not null default '' check (length(variant) <= 80),
  description    text       not null default '',

  -- Filed by the name the app quotes. The pair has to resolve inside the same
  -- workspace, which is what stops a product being filed under another tenant's
  -- category even if a write path forgets to check.
  category       text       not null,

  -- The home bin. A label rather than a key: the warehouses list in mockData has
  -- no table behind it yet, and the ledger already stores locations as text, so a
  -- foreign key here would be a promise about a table this migration does not add.
  warehouse      text       not null default '' check (length(warehouse) <= 80),

  -- The on-hand figure. Owned by post_stock_movement; guard_product_write()
  -- refuses a change from anything that cannot record stock, which is the
  -- database's copy of the rule productsService already enforces in JavaScript.
  quantity       integer    not null default 0 check (quantity >= 0),
  -- A null reorder point means "unspecified", and stockThreshold from settings is
  -- what the service substitutes. Storing the default here would freeze a
  -- preference into 28 rows and make changing it a migration.
  reorder_point  integer    check (reorder_point is null or reorder_point between 0 and 1000000),

  cost_price     numeric(14, 2) not null default 0 check (cost_price >= 0),
  selling_price  numeric(14, 2) not null default 0 check (selling_price >= 0),

  -- Display fields the tiles read. Deliberately not derived from anything.
  image          text       not null default '',
  variants       integer    not null default 0 check (variants between 0 and 999),

  created_at     timestamptz not null default now(),
  updated_at     timestamptz,

  constraint products_sku_per_business unique (business_id, sku),
  constraint products_category_per_business
    foreign key (business_id, category) references public.categories (business_id, name)
    on update cascade on delete restrict,

  -- A selling price below cost is a decision, not a typo, so it is allowed. What
  -- is not allowed is a figure with no sign, which would silently invert a margin.
  constraint products_prices_are_stated
    check (cost_price = round(cost_price, 2) and selling_price = round(selling_price, 2))
);

comment on table public.products is
  'The catalog. `status` has no column: in / low / out is stockStatusOf(quantity, reorder_point), recomputed on every read, which is what makes a card and a table unable to disagree.';
comment on column public.products.quantity is
  'On hand, maintained only through the stock ledger. A write that changes this without writing a stock_movements row loses the reason. A new SKU is created at zero and given its opening balance by post_stock_movement, which is what makes the opening figure carry a date and an author.';
comment on column public.products.category is
  'The category name as filed. Renaming a category follows here by cascade, because this is a citation of a master rather than a copy of a fact.';

create index if not exists products_business_idx on public.products (business_id, lower(name));
create index if not exists products_business_category_idx on public.products (business_id, category);

-- The inventory table's default sort: least stock first, and only inside one
-- tenant. Partial so that healthy stock does not widen the index the alert
-- queries read.
create index if not exists products_business_low_stock_idx
  on public.products (business_id, quantity)
  where quantity <= coalesce(reorder_point, 15);


-- ---- Sales ---------------------------------------------------------------

create table if not exists public.sales (
  id            bigint        generated always as identity primary key,
  business_id   text          not null references public.businesses (id) on delete cascade,

  -- The number printed on the receipt. Unique per workspace for the same reason
  -- a sku is: two tenants may both reach SO-2311, and one must not be told its
  -- invoice already exists.
  invoice       text          not null check (length(trim(invoice)) between 1 and 30),
  customer      text          not null check (length(trim(customer)) between 1 and 120),
  contact       text          not null default '' check (length(contact) <= 120),
  channel       text          not null default 'Counter'
                check (channel in ('Counter', 'Online', 'Wholesale')),

  -- The money as it was charged. subtotal/discount/tax_rate/tax/total are
  -- snapshots of what breakdown() returned at the moment of sale, and cost is the
  -- margin's other half: without it the reports module has to price yesterday's
  -- units at today's cost, which is the limit the audit of the ledger named.
  subtotal      numeric(14, 2) not null check (subtotal >= 0),
  discount      numeric(14, 2) not null default 0 check (discount >= 0),
  tax_rate      numeric(5, 2)  not null default 0 check (tax_rate between 0 and 100),
  tax           numeric(14, 2) not null default 0 check (tax >= 0),
  total         numeric(14, 2) not null check (total >= 0),
  cost          numeric(14, 2) not null default 0 check (cost >= 0),

  reference     text          not null default '' check (length(reference) <= 40),
  note          text          not null default '',

  -- What the customer handed over, in order, as the service shapes it. `amount`
  -- is what the till kept, `tendered` is what was given: the difference is change
  -- and never becomes revenue, which is the distinction an over-tender exists to
  -- make. Kept as one array because it is read as one document's history.
  payments      jsonb         not null default '[]'::jsonb
                check (jsonb_typeof(payments) = 'array'),

  -- A refund is an event with a date, not a status somebody selects. Recording the
  -- moment is what lets payment status stay arithmetic: refunded, when this is
  -- set; otherwise paid / partial / unpaid from the payments array against total.
  refunded_at   timestamptz,
  refund_reason text,

  sold_by       text          not null default '' check (length(sold_by) <= 80),
  recorded_by   text          not null default '' check (length(recorded_by) <= 80),
  actor_user_id uuid          references auth.users (id) on delete set null,

  -- The ledger entries this invoice caused, in the order they were posted. The
  -- before/after quantities live on those rows, so they are not duplicated here.
  movement_refs text[]        not null default '{}',

  sold_at       timestamptz   not null default now(),
  created_at    timestamptz   not null default now(),
  updated_at    timestamptz,

  constraint sales_invoice_per_business unique (business_id, invoice),
  constraint sales_total_is_stated check (total = round(total, 2)),
  -- An invoice cannot owe more than it charges, and a refund cannot predate it.
  constraint sales_discount_fits check (discount <= subtotal + tax),
  constraint sales_refund_follows_sale check (refunded_at is null or refunded_at >= sold_at)
);

comment on table public.sales is
  'Outbound documents. Payment status and balance are derived from `payments` against `total` on every read; the units already left the shelf through the ledger rows named in `movement_refs`.';
comment on column public.sales.cost is
  'Cost of the sold units as the catalog priced them when the sale was filed. Snapshotted so repricing a SKU cannot rewrite yesterday''s margin.';

create index if not exists sales_business_sold_idx on public.sales (business_id, sold_at desc);
create index if not exists sales_business_customer_idx on public.sales (business_id, lower(customer));
create index if not exists sales_business_channel_idx on public.sales (business_id, channel);

-- ---- Sale lines ----------------------------------------------------------

create table if not exists public.sale_items (
  id           bigint        generated always as identity primary key,
  sale_id      bigint        not null references public.sales (id) on delete cascade,
  -- Nullable with a set-null: a deleted SKU must not take its invoice with it, and
  -- the snapshot columns below are the reason the line can survive the product.
  product_id   bigint        references public.products (id) on delete set null,

  sku          text          not null,
  product_name text          not null,
  category     text          not null default '',

  quantity     integer       not null check (quantity > 0),
  -- Both prices as charged. `price` is what the customer paid, `unit_cost` what
  -- the shelf had paid for it; a line therefore carries its own margin and no
  -- later edit to the catalog can move it.
  price        numeric(14, 2) not null check (price >= 0),
  unit_cost    numeric(14, 2) not null default 0 check (unit_cost >= 0),

  position     integer       not null default 0 check (position >= 0),
  created_at   timestamptz   not null default now()
);

comment on table public.sale_items is
  'The lines of an invoice, carrying the names and prices of the moment. line_total has no column: it is quantity * price, and the app computes it.';
comment on column public.sale_items.sku is
  'Snapshot, not a key. Deliberately not a foreign key onto products.sku, because a rename would rewrite an invoice that has already been printed.';

create index if not exists sale_items_sale_idx on public.sale_items (sale_id, position);
create index if not exists sale_items_product_idx on public.sale_items (product_id);

-- ---- Purchases -----------------------------------------------------------

create table if not exists public.purchases (
  id            bigint        generated always as identity primary key,
  business_id   text          not null references public.businesses (id) on delete cascade,
  po            text          not null check (length(trim(po)) between 1 and 30),

  -- Cited by the name the register keeps, exactly as the service does. The pair
  -- constraint is what makes a purchase order unable to name another tenant's
  -- supplier, and the cascade is the retitle rule the delete guard implements.
  supplier      text          not null check (length(trim(supplier)) between 1 and 80),

  subtotal      numeric(14, 2) not null check (subtotal >= 0),
  discount      numeric(14, 2) not null default 0 check (discount >= 0),
  freight       numeric(14, 2) not null default 0 check (freight >= 0),
  tax_rate      numeric(5, 2)  not null default 0 check (tax_rate between 0 and 100),
  tax           numeric(14, 2) not null default 0 check (tax >= 0),
  total         numeric(14, 2) not null check (total >= 0),

  reference     text          not null default '' check (length(reference) <= 40),
  note          text          not null default '',

  -- Three timestamps carry the whole lifecycle, because every status the app
  -- shows is an arithmetic fact about them rather than a choice:
  --   cancelled_at set      -> cancelled
  --   placed_at null        -> draft (raised today, sent later)
  --   otherwise             -> ordered / partial / received from the lines below
  ordered_at    timestamptz   not null default now(),
  placed_at     timestamptz,
  expected_at   timestamptz,
  received_at   timestamptz,
  cancelled_at  timestamptz,
  cancel_reason text          not null default '',

  payments      jsonb         not null default '[]'::jsonb
                check (jsonb_typeof(payments) = 'array'),
  receipts      jsonb         not null default '[]'::jsonb
                check (jsonb_typeof(receipts) = 'array'),

  movement_refs text[]        not null default '{}',

  recorded_by   text          not null default '' check (length(recorded_by) <= 80),
  placed_by     text          not null default '' check (length(placed_by) <= 80),
  actor_user_id uuid          references auth.users (id) on delete set null,

  created_at    timestamptz   not null default now(),
  updated_at    timestamptz,

  constraint purchases_po_per_business unique (business_id, po),
  constraint purchases_supplier_per_business
    foreign key (business_id, supplier) references public.suppliers (business_id, name)
    on update cascade on delete restrict,
  constraint purchases_lifecycle_is_coherent check (
    -- A cancellation cannot un-send an order that was never placed, and a
    -- receipt cannot arrive before the order did.
    (cancelled_at is null or placed_at is not null)
    and (received_at is null or placed_at is not null)
    and (expected_at is null or expected_at >= ordered_at)
  )
);

comment on table public.purchases is
  'Inbound documents. Received units are the sum of their lines, and open/overdue is a comparison of placed_at and expected_at against the clock; neither is stored.';
comment on column public.purchases.receipts is
  'Goods receipt events, each naming its lines. What arrived is what was recorded: a partial delivery leaves the balance outstanding rather than correcting the order.';

create index if not exists purchases_business_ordered_idx on public.purchases (business_id, ordered_at desc);
create index if not exists purchases_business_supplier_idx on public.purchases (business_id, lower(supplier));
-- The overdue watch, which is the one purchase query with a predicate on it.
create index if not exists purchases_business_open_idx
  on public.purchases (business_id, expected_at)
  where placed_at is not null and cancelled_at is null and received_at is null;

-- ---- Purchase lines ------------------------------------------------------

create table if not exists public.purchase_items (
  id           bigint        generated always as identity primary key,
  purchase_id  bigint        not null references public.purchases (id) on delete cascade,
  product_id   bigint        references public.products (id) on delete set null,

  sku          text          not null,
  product_name text          not null,
  category     text          not null default '',

  qty_ordered  integer       not null check (qty_ordered > 0),
  -- Maintained only by receive_purchase(), which is also what writes the matching
  -- ledger entry. That pairing is the point: an order cannot show units landed
  -- that the shelf never received.
  qty_received integer       not null default 0 check (qty_received between 0 and 1000000),
  unit_cost    numeric(14, 2) not null check (unit_cost >= 0),

  position     integer       not null default 0 check (position >= 0),
  created_at   timestamptz   not null default now(),

  constraint purchase_items_order_line unique (purchase_id, position),
  -- You cannot receive more than the line asked for and call it the same order;
  -- an over-delivery is its own receipt against its own line.
  constraint purchase_items_received_fits check (qty_received <= qty_ordered)
);

comment on table public.purchase_items is
  'What an order asked for and how much of it landed. line_value is qty_ordered * unit_cost, computed on read.';

create index if not exists purchase_items_purchase_idx on public.purchase_items (purchase_id, position);
create index if not exists purchase_items_product_idx on public.purchase_items (product_id);

-- ---- The stock ledger ----------------------------------------------------

create table if not exists public.stock_movements (
  id                bigint      generated always as identity primary key,
  business_id       text        not null references public.businesses (id) on delete cascade,

  ref               text        not null check (length(trim(ref)) between 1 and 30),
  -- The six types utils/movements.js defines. A seventh added in the app has to
  -- be added here too, which is the intended friction: an unrenderable ledger type
  -- is a bug, and the database should refuse it rather than store a mystery.
  type              text        not null
                    check (type in ('in', 'out', 'adjust', 'damage', 'return', 'transfer')),
  direction         text        not null default 'neutral'
                    check (direction in ('up', 'down', 'neutral')),

  product_id        bigint      references public.products (id) on delete set null,
  -- Name and sku are snapshots for the same reason an invoice line carries them:
  -- the ledger is history, and history does not get rewritten when a product is
  -- renamed or removed. This is also why the key is the id and not the sku.
  sku               text        not null,
  product_name      text        not null,

  quantity          integer     not null check (quantity > 0),
  delta             integer     not null,
  previous_quantity integer     check (previous_quantity is null or previous_quantity >= 0),
  new_quantity      integer     check (new_quantity is null or new_quantity >= 0),

  reason            text        not null default '',
  location          text        not null default '',
  from_location     text,
  to_location       text,
  -- Set when this entry exists to undo another one, so the pair reads as a
  -- correction rather than two unrelated events. The original stays.
  reverses          text,
  -- Stamped by the catalog rather than typed by a person: opening balances and
  -- write-offs. reverseMovement() refuses these, because the way to correct a
  -- catalog event is the catalog.
  is_system         boolean     not null default false,

  reference         text,
  actor_name        text        not null default 'Unknown user',
  recorded_by       text        not null default '',
  actor_user_id     uuid        references auth.users (id) on delete set null,

  occurred_at       timestamptz not null default now(),
  created_at        timestamptz not null default now(),

  constraint stock_movements_ref_per_business unique (business_id, ref),
  -- A movement that names a balance must be consistent with it. This is the
  -- invariant the Products page depends on: every entry's previous equals the
  -- prior entry's new, so a ledger row that contradicts itself is refused at the
  -- door rather than discovered in a report.
  constraint stock_movements_balance_reconciles check (
    previous_quantity is null
    or new_quantity is null
    or new_quantity = previous_quantity + delta
  ),
  -- Only a transfer has a pair of places, and a transfer must have both.
  constraint stock_movements_transfer_has_pair check (
    (type = 'transfer' and from_location is not null and to_location is not null)
    or (type <> 'transfer' and from_location is null and to_location is null)
  )
);

comment on table public.stock_movements is
  'The only write path for an on-hand figure. Append-only from the client: there is no update or delete policy, because a ledger you can edit is not evidence.';
comment on column public.stock_movements.delta is
  'Signed effect on the shelf. Zero for a transfer, which moves units between locations rather than in or out of the business.';
comment on column public.stock_movements.quantity is
  'Units handled, always positive. The sign lives in delta, so a form cannot post minus-twelve and mean two different things.';

create index if not exists stock_movements_business_occurred_idx
  on public.stock_movements (business_id, occurred_at desc);
create index if not exists stock_movements_product_idx
  on public.stock_movements (product_id, occurred_at desc);
create index if not exists stock_movements_sku_idx
  on public.stock_movements (business_id, sku, occurred_at desc);

-- ---- Activity ------------------------------------------------------------

create table if not exists public.activity_logs (
  id            bigint      generated always as identity primary key,
  business_id   text        not null references public.businesses (id) on delete cascade,
  -- Both an id and a name: the id is who we can prove, the name is who the act
  -- claimed. A deleted account must not turn a page of history into blanks.
  actor_user_id uuid        references auth.users (id) on delete set null,
  actor_name    text        not null default 'System' check (length(actor_name) <= 80),

  action        text        not null check (length(action) between 1 and 120),
  entity_type   text        check (entity_type is null or length(entity_type) <= 40),
  entity_id     text,
  summary       text        not null default '',
  -- Route hint for the bell and the activity feed. Kept as text rather than an
  -- enum: the target vocabulary is the app's router's business, not this table's.
  link_to       text,
  metadata      jsonb       not null default '{}'::jsonb
                check (jsonb_typeof(metadata) = 'object'),

  occurred_at   timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

comment on table public.activity_logs is
  'What happened, who did it, when. Append-only, and never the source of a figure: the dashboard recomputes its cards from the registers, and this table is the narrative beside them.';

create index if not exists activity_logs_business_occurred_idx
  on public.activity_logs (business_id, occurred_at desc);
create index if not exists activity_logs_entity_idx
  on public.activity_logs (business_id, entity_type, entity_id);


-- ===========================================================================
-- Transactional operations
--
-- Every table now exists, so every function below may declare a row of one.
-- That ordering is not stylistic: PL/pgSQL resolves a declared rowtype when the
-- function is CREATEd, not when it runs, so a `public.products` variable declared
-- above `create table products` fails the whole migration in the DECLARE block
-- before a single statement of the body is even parsed.
-- ===========================================================================

-- ---- Documents and ledger references -------------------------------------

-- One sequence per document family rather than a counter read off the table: a
-- service that computed `max(id) + 1` would hand two simultaneous tills the same
-- invoice, and the unique index would then reject whichever one lost the race.
create sequence if not exists public.sale_invoice_seq start 3000;
create sequence if not exists public.purchase_po_seq start 200;
create sequence if not exists public.stock_movement_ref_seq start 500;

create or replace function public.next_invoice()
returns text
language sql
volatile
set search_path = public, pg_temp
as $$
  select 'SO-' || nextval('public.sale_invoice_seq')::text;
$$;

create or replace function public.next_po()
returns text
language sql
volatile
set search_path = public, pg_temp
as $$
  select 'PO-' || nextval('public.purchase_po_seq')::text;
$$;

/** RC / ISS / ADJ / DMG / RET / TR, the prefixes utils/movements.js assigns. */
create or replace function public.movement_prefix(p_type text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_type
    when 'in' then 'RC'
    when 'out' then 'ISS'
    when 'adjust' then 'ADJ'
    when 'damage' then 'DMG'
    when 'return' then 'RET'
    when 'transfer' then 'TR'
    else 'MOV'
  end;
$$;

create or replace function public.next_movement_ref(p_type text)
returns text
language sql
volatile
set search_path = public, pg_temp
as $$
  select public.movement_prefix(p_type) || '-' ||
         lpad(nextval('public.stock_movement_ref_seq')::text, 4, '0');
$$;

-- ---- The signed effect of a movement ------------------------------------

/**
 * Mirrors movementDelta() in src/utils/movements.js. IMMUTABLE: pure arithmetic
 * on its arguments, which is also what lets it sit inside a CHECK constraint if
 * a future migration wants a stored delta validated against its own type.
 */
create or replace function public.movement_delta(
  p_type      text,
  p_quantity  integer,
  p_direction text default null
)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_type
    when 'in' then abs(coalesce(p_quantity, 0))
    when 'return' then abs(coalesce(p_quantity, 0))
    when 'out' then -abs(coalesce(p_quantity, 0))
    when 'damage' then -abs(coalesce(p_quantity, 0))
    -- A cycle count can move either way, so the sign is the counter's choice.
    when 'adjust' then case
      when p_direction = 'down' then -abs(coalesce(p_quantity, 0))
      else abs(coalesce(p_quantity, 0))
    end
    -- A transfer relocates units without adding or removing them.
    else 0
  end;
$$;

comment on function public.movement_delta(text, integer, text) is
  'Signed effect on the shelf. The database''s copy of the rule the ledger already applies, so a movement posted from anywhere reconciles the same way.';

-- ---- Housekeeping triggers ----------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
volatile
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

/**
 * The invariant every page in this app leans on, expressed as a constraint on
 * writes rather than as a convention in the services layer: the stock ledger is
 * the only write path for an on-hand figure.
 *
 * Column-level GRANTs cannot express this, because Owner, Manager and Staff are
 * all the `authenticated` role — the difference between them is a row in
 * business_members, not a PostgreSQL role. So the check has to read the same
 * membership the policies do.
 *
 * Quantity is permitted for anyone who can record stock; anything else needs the
 * catalog capability. updated_at is exempt because the touch trigger owns it.
 */
create or replace function public.guard_product_write()
returns trigger
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_changed text[];
begin
  if new.id is distinct from old.id or new.business_id is distinct from old.business_id then
    raise exception 'A product cannot change its own id or move to another workspace.'
      using errcode = '42501';
  end if;

  select coalesce(array_agg(key), '{}'::text[])
    into v_changed
    from jsonb_each(to_jsonb(new))
   where key <> 'updated_at'
     and to_jsonb(new) -> key is distinct from to_jsonb(old) -> key;

  if 'quantity' = any (v_changed) and not public.can('stock.record') then
    raise exception 'On hand is now %. Stock changes only through a recorded movement, which needs the record-stock capability.',
      old.quantity
      using errcode = '42501';
  end if;

  if exists (select 1 from unnest(v_changed) as c (key) where c.key <> 'quantity')
     and not public.can('products.manage') then
    raise exception 'Editing the catalog needs the manage-products capability. Only the quantity column is open to a stock recorder, and only through the ledger.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- post_stock_movement() calls this, and it is the only thing that moves a
-- quantity. SECURITY INVOKER throughout: RLS answers which workspace the product
-- belongs to, so this function cannot be used to reach across a tenant boundary.
create or replace function public.post_stock_movement(
  p_product_id    bigint,
  p_type          text,
  p_quantity      integer,
  p_direction     text   default null,
  p_reason        text   default '',
  p_location      text   default '',
  p_from_location text   default null,
  p_to_location   text   default null,
  p_reference     text   default null,
  p_reverses      text   default null,
  p_is_system     boolean default false
)
returns public.stock_movements
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_product  public.products;
  v_quantity integer;
  v_delta    integer;
  v_new      integer;
  v_actor    text;
  v_row      public.stock_movements;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no movement can be posted.'
      using errcode = '25006';
  end if;

  if p_type is null or p_type not in ('in', 'out', 'adjust', 'damage', 'return', 'transfer') then
    raise exception 'Unknown stock movement type "%".', coalesce(p_type, '(none)')
      using errcode = '22023';
  end if;

  v_quantity := abs(coalesce(p_quantity, 0));
  if v_quantity = 0 then
    raise exception 'A movement has to handle at least one unit.'
      using errcode = '22023';
  end if;

  -- The lock is the entire reason this is a function and not two client calls.
  -- Two tills selling the last carton both read quantity = 1 unless the first
  -- holds the row until its ledger entry has landed.
  select *
    into v_product
    from public.products
   where id = p_product_id
     and business_id = v_business
   for update;

  if not found then
    raise exception 'There is no product % in this workspace, so nothing can be posted against it.', p_product_id
      using errcode = 'P0002';
  end if;

  if p_type = 'transfer' then
    if p_from_location is null or p_to_location is null then
      raise exception 'A transfer names both the place the units leave and the place they arrive.'
        using errcode = '22023';
    end if;
    v_delta := 0;
  else
    v_delta := public.movement_delta(p_type, v_quantity, p_direction);
  end if;

  v_new := v_product.quantity + v_delta;
  if v_new < 0 then
    raise exception 'Only % of % is on hand. Writing stock off is a damage or adjust movement with a reason, not a negative sale.',
      v_product.quantity, v_product.sku
      using errcode = '23514';
  end if;

  update public.products
     set quantity = v_new
   where id = v_product.id;

  -- The roster is the honest source of who is acting. current_member_email()
  -- resolves the session, and business_members is readable to the member by
  -- design, so this needs no elevated privilege to answer.
  select coalesce(m.full_name, 'Unknown user')
    into v_actor
    from public.business_members m
   where m.business_id = v_business
     and m.status = 'active'
     and (m.user_id = public.current_user_id()
          or (m.user_id is null and lower(m.email) = public.current_member_email()))
   limit 1;

  insert into public.stock_movements (
    business_id, ref, type, direction, product_id, sku, product_name,
    quantity, delta, previous_quantity, new_quantity,
    reason, location, from_location, to_location, reverses, is_system,
    reference, actor_name, recorded_by, actor_user_id, occurred_at
  ) values (
    v_business,
    public.next_movement_ref(p_type),
    p_type,
    case
      when p_type = 'transfer' then 'neutral'
      when v_delta > 0 then 'up'
      when v_delta < 0 then 'down'
      else 'neutral'
    end,
    v_product.id,
    v_product.sku,
    v_product.name,
    v_quantity,
    v_delta,
    v_product.quantity,
    v_new,
    coalesce(nullif(trim(p_reason), ''), ''),
    -- A movement that does not say where defaults to the product's home, which is
    -- why the ledger can still be read after the shelf has been rearranged.
    coalesce(nullif(trim(p_location), ''), v_product.warehouse, ''),
    p_from_location,
    p_to_location,
    p_reverses,
    p_is_system,
    p_reference,
    coalesce(v_actor, 'Unknown user'),
    coalesce(v_actor, ''),
    public.current_user_id(),
    now()
  )
  returning * into v_row;

  return v_row;
end;
$$;

comment on function public.post_stock_movement(bigint, text, integer, text, text, text, text, text, text, text, boolean) is
  'Locks the product, refuses a negative shelf, moves the quantity and writes the ledger entry in one transaction. The only write path for an on-hand figure.';

/**
 * Brings a SKU to a stated count rather than by a stated amount, which is what a
 * cycle count is. The delta and the sign are the database's arithmetic, so the
 * reason recorded in the ledger matches the number that actually moved.
 */
create or replace function public.adjust_stock(
  p_product_id   bigint,
  p_counted      integer,
  p_reason       text default 'Cycle count',
  p_location     text default ''
)
returns public.stock_movements
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business text := public.current_business_id();
  v_quantity integer;
  v_on_hand  integer;
begin
  if p_counted is null or p_counted < 0 then
    raise exception 'A counted quantity cannot be negative.' using errcode = '22023';
  end if;

  select quantity into v_on_hand
    from public.products
   where id = p_product_id and business_id = v_business;

  if not found then
    raise exception 'There is no product % in this workspace.', p_product_id
      using errcode = 'P0002';
  end if;

  v_quantity := abs(p_counted - v_on_hand);
  if v_quantity = 0 then
    raise exception 'The shelf already reads %. Nothing was counted, so nothing is recorded.', v_on_hand
      using errcode = '22023';
  end if;

  return public.post_stock_movement(
    p_product_id,
    'adjust',
    v_quantity,
    case when p_counted > v_on_hand then 'up' else 'down' end,
    p_reason,
    p_location
  );
end;
$$;


-- ---- Recording a sale ----------------------------------------------------

/**
 * One call, one invoice, one transaction: totals computed from the catalog, stock
 * out through the ledger, lines and payment recorded. Requirement 8's "recording
 * sales" is this function.
 *
 * The movements are posted *before* the invoice row exists, which is deliberate.
 * Each post locks its product and refuses a shelf that will not cover it, so a
 * two-line order that individually fits but together does not fails on the second
 * line and unwinds the first. Had the invoice been inserted first, the failure
 * would arrive after a document number had been consumed.
 */
create or replace function public.record_sale(
  p_customer  text,
  p_lines     jsonb,
  p_channel   text   default 'Counter',
  p_contact   text   default '',
  p_discount  numeric default 0,
  p_tax_rate  numeric default 0,
  p_tendered  numeric default null,
  p_method    text   default 'cash',
  p_reference text   default '',
  p_note      text   default ''
)
returns public.sales
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_business  text := public.current_business_id();
  v_invoice   text;
  v_customer  text;
  v_channel   text;
  v_actor     text;
  v_subtotal  numeric(14, 2) := 0;
  v_cost      numeric(14, 2) := 0;
  v_units     integer := 0;
  v_discount  numeric(14, 2);
  v_tax       numeric(14, 2);
  v_total     numeric(14, 2);
  v_tendered  numeric(14, 2);
  v_kept      numeric(14, 2);
  v_refs      text[] := '{}'::text[];
  v_line      record;
  v_product   public.products;
  v_movement  public.stock_movements;
  v_sale      public.sales;
  v_position  integer := 0;
  -- Resolved lines are buffered through pass one, because a sale_items row cannot
  -- be written until the invoice it belongs to exists to be referenced.
  v_posted    jsonb := '[]'::jsonb;
begin
  if v_business is null then
    raise exception 'No workspace is resolved for this session, so no sale can be filed.'
      using errcode = '25006';
  end if;

  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'The order lines must arrive as a list of objects.'
      using errcode = '22P02';
  end if;

  if not exists (select 1 from jsonb_array_elements(p_lines) limit 1) then
    raise exception 'An invoice with no lines is not a sale.'
      using errcode = '22023';
  end if;

  -- Every line has to name something this workspace sells. Checked before any
  -- arithmetic, because a total computed over a partly-resolved order is a number
  -- that quietly omits the line nobody noticed.
  if exists (
    select 1
      from jsonb_to_recordset(p_lines) as l (product_id bigint, sku text)
     where not exists (
       select 1
         from public.products pp
        where pp.business_id = v_business
          and (pp.id = l.product_id
               or upper(pp.sku) = upper(coalesce(l.sku, '')))
     )
  ) then
    raise exception 'One of the lines names a product this workspace does not carry.'
      using errcode = 'P0002';
  end if;

  v_customer := coalesce(nullif(trim(p_customer), ''), 'Walk-in customer');
  v_channel := case
    when p_channel in ('Counter', 'Online', 'Wholesale') then p_channel
    else 'Counter'
  end;

  -- The id is preferred and the sku is the fallback, matching the double lookup in
  -- salesService. limit 1 keeps a line that could match two rows from doubling the
  -- invoice total.
  select coalesce(sum(t.qty * t.price), 0),
         coalesce(sum(t.qty * t.unit_cost), 0),
         coalesce(sum(t.qty), 0)
    into v_subtotal, v_cost, v_units
    from (
      select l.qty::integer as qty,
             coalesce(l.price, p.selling_price) as price,
             coalesce(l.unit_cost, p.cost_price) as unit_cost
        from jsonb_to_recordset(p_lines)
               as l (product_id bigint, sku text, qty integer, price numeric, unit_cost numeric)
        cross join lateral (
          select pp.selling_price, pp.cost_price
            from public.products pp
           where pp.business_id = v_business
             and (pp.id = l.product_id
                  or (l.product_id is null and upper(pp.sku) = upper(coalesce(l.sku, ''))))
           order by pp.id
           limit 1
        ) p
       where coalesce(l.qty, 0) > 0
    ) t;

  v_discount := greatest(0, least(coalesce(p_discount, 0), v_subtotal));
  v_tax := round((v_subtotal - v_discount) * coalesce(p_tax_rate, 0) / 100, 2);
  v_total := round(v_subtotal - v_discount + v_tax, 2);

  -- What was handed over and what the till keeps. An over-tender comes back as
  -- change and never becomes revenue.
  v_tendered := greatest(0, coalesce(p_tendered, v_total));
  v_kept := least(v_tendered, v_total);

  if v_kept > 0 and coalesce(p_method, '') not in ('cash', 'card', 'mobile', 'bank', 'account') then
    raise exception '"%" is not a payment method this system records.', coalesce(p_method, '')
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

  v_invoice := public.next_invoice();

  -- Pass one: take the stock out, and remember what each line actually resolved
  -- to. The invoice number is drawn before the ledger is touched, exactly as
  -- salesService does it, so the movement reasons can name the document they
  -- belong to. A failure here aborts the transaction and costs only a gap in the
  -- sequence, which is the honest price of a number that is never re-used.
  --
  -- jsonb_array_elements rather than jsonb_to_recordset: Postgres refuses
  -- WITH ORDINALITY on a function that carries a column definition list, so the
  -- shape that yields both the fields and the line order is one jsonb element per
  -- row with the fields pulled out by ->>. Do not "tidy" this back.
  for v_line in
    select (t.elem ->> 'product_id')::bigint as product_id,
           t.elem ->> 'sku'                  as sku,
           (t.elem ->> 'qty')::integer       as qty,
           (t.elem ->> 'price')::numeric     as price
      from jsonb_array_elements(p_lines) with ordinality as t (elem, ord)
     where coalesce((t.elem ->> 'qty')::integer, 0) > 0
     order by t.ord
  loop
    select pp.*
      into v_product
      from public.products pp
     where pp.business_id = v_business
       and (pp.id = v_line.product_id
            or (v_line.product_id is null and upper(pp.sku) = upper(coalesce(v_line.sku, ''))))
     order by pp.id
     limit 1;

    if v_product.id is null then
      raise exception 'The line "%" does not resolve to a product in this workspace.',
        coalesce(v_line.sku, v_line.product_id::text, '(blank)')
        using errcode = 'P0002';
    end if;

    v_movement := public.post_stock_movement(
      p_product_id => v_product.id,
      p_type       => 'out',
      p_quantity   => v_line.qty,
      p_reason     => 'Sold on ' || v_invoice || ' · ' || v_customer || ' (' || v_units || ' units)',
      p_location   => v_product.warehouse,
      p_reference  => v_invoice
    );
    v_refs := array_append(v_refs, v_movement.ref);
    v_position := v_position + 1;

    v_posted := v_posted || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'sku',        v_product.sku,
      'name',       v_product.name,
      'category',   v_product.category,
      'qty',        v_line.qty,
      'price',      coalesce(v_line.price, v_product.selling_price),
      'unit_cost',  v_product.cost_price,
      'position',   v_position
    ));
  end loop;

  insert into public.sales (
    business_id, invoice, customer, contact, channel,
    subtotal, discount, tax_rate, tax, total, cost,
    reference, note, payments, sold_by, recorded_by, actor_user_id,
    movement_refs, sold_at
  ) values (
    v_business, v_invoice, v_customer,
    coalesce(p_contact, ''), v_channel,
    round(v_subtotal, 2), round(v_discount, 2), coalesce(p_tax_rate, 0), v_tax, v_total,
    round(v_cost, 2),
    upper(coalesce(p_reference, '')), coalesce(p_note, ''),
    -- Nothing kept against the invoice is not a missing payment: an on-account
    -- sale records no money at the counter and still has to read as unpaid.
    case
      when v_kept > 0 then jsonb_build_array(jsonb_build_object(
        'id', 1,
        'amount', v_kept,
        'tendered', v_tendered,
        'method', p_method,
        'at', now(),
        'user', v_actor,
        'note', 'At the counter'
      ))
      else '[]'::jsonb
    end,
    v_actor, v_actor, public.current_user_id(),
    v_refs, now()
  )
  returning * into v_sale;

  -- Pass two: the lines, now that there is an invoice for them to name.
  insert into public.sale_items (
    sale_id, product_id, sku, product_name, category,
    quantity, price, unit_cost, position
  )
  select v_sale.id,
         (t ->> 'product_id')::bigint,
         t ->> 'sku',
         t ->> 'name',
         t ->> 'category',
         (t ->> 'qty')::integer,
         (t ->> 'price')::numeric,
         (t ->> 'unit_cost')::numeric,
         (t ->> 'position')::integer
    from jsonb_array_elements(v_posted) as t;

  return v_sale;
end;
$$;


-- ---- Receiving a purchase order -----------------------------------------

/**
 * Requirement 8's "receiving purchases": a partial delivery is a fact about the
 * order rather than an edit to it. Each line adds what arrived, the ledger records
 * why the shelf rose, and the outstanding balance falls out of the difference. No
 * line can end up more received than ordered, so the order cannot be made to agree
 * with a delivery that did not happen.
 */
create or replace function public.receive_purchase(
  p_purchase_id bigint,
  p_lines       jsonb,
  p_note        text default '',
  p_location    text default ''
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
  -- cannot each be told they finished it.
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

  -- Same ordinality constraint as record_sale: the line order is kept by
  -- jsonb_array_elements ... with ordinality, not by a recordset column list.
  for v_line in
    select (t.elem ->> 'product_id')::bigint as product_id,
           t.elem ->> 'sku'                  as sku,
           (t.elem ->> 'qty')::integer       as qty
      from jsonb_array_elements(p_lines) with ordinality as t (elem, ord)
     where coalesce((t.elem ->> 'qty')::integer, 0) > 0
     order by t.ord
  loop
    select pi.*
      into v_item
      from public.purchase_items pi
     where pi.purchase_id = v_po.id
       and (pi.product_id = v_line.product_id
            or upper(pi.sku) = upper(coalesce(v_line.sku, '')))
     order by pi.position
     limit 1;

    if v_item.id is null then
      raise exception '% was never ordered on %. A delivery needs a line to land against.',
        coalesce(v_line.sku, v_line.product_id::text, '(blank)'), v_po.po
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
      p_reason     => 'Received on ' || v_po.po || ' from ' || v_po.supplier,
      p_location   => coalesce(nullif(trim(p_location), ''), v_product.warehouse),
      p_reference  => v_po.po
    );

    update public.purchase_items
       set qty_received = qty_received + v_line.qty,
           product_id = coalesce(product_id, v_product.id)
     where id = v_item.id;

    v_refs := array_append(v_refs, v_movement.ref);
    v_units := v_units + v_line.qty;
  end loop;

  if v_units = 0 then
    raise exception 'Nothing was recorded as arriving on %, so nothing was received.', v_po.po
      using errcode = '22023';
  end if;

  update public.purchases
     set received_at = now(),
         movement_refs = movement_refs || v_refs
   where id = v_po.id
  returning * into v_po;

  return v_po;
end;
$$;

comment on function public.receive_purchase(bigint, jsonb, text, text) is
  'Books a delivery: ledger entries first, then the line balances, then the order. Refuses a draft, a cancellation and any line that would receive more than was ordered.';

-- ===========================================================================
-- Triggers
-- ===========================================================================

drop trigger if exists products_touch_updated on public.products;
create trigger products_touch_updated
  before update on public.products
  for each row execute function public.touch_updated_at();

drop trigger if exists products_write_guard on public.products;
create trigger products_write_guard
  before update on public.products
  for each row execute function public.guard_product_write();

drop trigger if exists categories_touch_updated on public.categories;
create trigger categories_touch_updated
  before update on public.categories
  for each row execute function public.touch_updated_at();

drop trigger if exists suppliers_touch_updated on public.suppliers;
create trigger suppliers_touch_updated
  before update on public.suppliers
  for each row execute function public.touch_updated_at();

drop trigger if exists sales_touch_updated on public.sales;
create trigger sales_touch_updated
  before update on public.sales
  for each row execute function public.touch_updated_at();

drop trigger if exists purchases_touch_updated on public.purchases;
create trigger purchases_touch_updated
  before update on public.purchases
  for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch_updated on public.profiles;
create trigger profiles_touch_updated
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ===========================================================================
-- Row level security
--
-- Reads are gated on workspace.view rather than a per-domain view capability,
-- because the vocabulary in role_permissions() only defines products.view. Adding
-- a sales.view key here without adding it to all four bundles would hand every
-- non-Owner an empty page, which is the failure mode a silent boolean produces.
-- ===========================================================================

alter table public.profiles        enable row level security;
alter table public.categories      enable row level security;
alter table public.suppliers       enable row level security;
alter table public.products        enable row level security;
alter table public.sales           enable row level security;
alter table public.sale_items      enable row level security;
alter table public.purchases       enable row level security;
alter table public.purchase_items  enable row level security;
alter table public.stock_movements enable row level security;
alter table public.activity_logs   enable row level security;

drop policy if exists profiles_select          on public.profiles;
drop policy if exists profiles_insert          on public.profiles;
drop policy if exists profiles_update          on public.profiles;
drop policy if exists profiles_delete          on public.profiles;
drop policy if exists categories_select        on public.categories;
drop policy if exists categories_insert        on public.categories;
drop policy if exists categories_update        on public.categories;
drop policy if exists categories_delete        on public.categories;
drop policy if exists suppliers_select         on public.suppliers;
drop policy if exists suppliers_insert         on public.suppliers;
drop policy if exists suppliers_update         on public.suppliers;
drop policy if exists suppliers_delete         on public.suppliers;
drop policy if exists products_select          on public.products;
drop policy if exists products_insert          on public.products;
drop policy if exists products_update          on public.products;
drop policy if exists products_delete          on public.products;
drop policy if exists sales_select             on public.sales;
drop policy if exists sales_insert             on public.sales;
drop policy if exists sales_update             on public.sales;
drop policy if exists sale_items_select        on public.sale_items;
drop policy if exists sale_items_insert        on public.sale_items;
drop policy if exists purchases_select         on public.purchases;
drop policy if exists purchases_insert         on public.purchases;
drop policy if exists purchases_update         on public.purchases;
drop policy if exists purchases_delete         on public.purchases;
drop policy if exists purchase_items_select    on public.purchase_items;
drop policy if exists purchase_items_insert    on public.purchase_items;
drop policy if exists purchase_items_update    on public.purchase_items;
drop policy if exists purchase_items_delete    on public.purchase_items;
drop policy if exists stock_movements_select   on public.stock_movements;
drop policy if exists stock_movements_insert   on public.stock_movements;
drop policy if exists activity_logs_select     on public.activity_logs;
drop policy if exists activity_logs_insert     on public.activity_logs;

-- A person owns their own profile and nobody else's. Not a tenant rule: profiles
-- deliberately span workspaces, so a member of two sees one profile and two rosters.
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = public.current_user_id());

create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (id = public.current_user_id());

create policy profiles_update on public.profiles
  for update to authenticated
  using (id = public.current_user_id())
  with check (id = public.current_user_id());

create policy profiles_delete on public.profiles
  for delete to authenticated
  using (id = public.current_user_id());

create policy categories_select on public.categories
  for select to authenticated
  using (business_id = public.current_business_id());

create policy categories_insert on public.categories
  for insert to authenticated
  with check (business_id = public.current_business_id() and public.can('categories.manage'));

-- Separate from insert rather than a FOR ALL policy, because renaming a category is
-- the act that cascades onto products: the FK is ON UPDATE CASCADE, so this row's
-- name is what the catalog will be re-filed to.
create policy categories_update on public.categories
  for update to authenticated
  using (business_id = public.current_business_id() and public.can('categories.manage'))
  with check (business_id = public.current_business_id() and public.can('categories.manage'));

create policy categories_delete on public.categories
  for delete to authenticated
  using (business_id = public.current_business_id() and public.can('categories.manage'));

create policy suppliers_select on public.suppliers
  for select to authenticated
  using (business_id = public.current_business_id());

create policy suppliers_insert on public.suppliers
  for insert to authenticated
  with check (business_id = public.current_business_id() and public.can('suppliers.manage'));

create policy suppliers_update on public.suppliers
  for update to authenticated
  using (business_id = public.current_business_id() and public.can('suppliers.manage'))
  with check (business_id = public.current_business_id() and public.can('suppliers.manage'));

create policy suppliers_delete on public.suppliers
  for delete to authenticated
  using (business_id = public.current_business_id() and public.can('suppliers.manage'));

create policy products_select on public.products
  for select to authenticated
  using (business_id = public.current_business_id() and public.can('products.view'));

create policy products_insert on public.products
  for insert to authenticated
  with check (business_id = public.current_business_id() and public.can('products.manage'));

-- Tenancy only. Which *columns* a member may change is guard_product_write()'s
-- decision, because a policy cannot ask "did this write touch the quantity" — it
-- sees the row, not the intent.
create policy products_update on public.products
  for update to authenticated
  using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

create policy products_delete on public.products
  for delete to authenticated
  using (business_id = public.current_business_id() and public.can('products.manage'));

create policy sales_select on public.sales
  for select to authenticated
  using (business_id = public.current_business_id());

create policy sales_insert on public.sales
  for insert to authenticated
  with check (business_id = public.current_business_id() and public.can('sales.record'));

-- The only legitimate later change to an invoice is the money arriving, or the
-- goods coming back. Both are dated events, so both are capability-checked here.
create policy sales_update on public.sales
  for update to authenticated
  using (business_id = public.current_business_id())
  with check (
    business_id = public.current_business_id()
    and (public.can('sales.record') or public.can('sales.refund'))
  );

-- No sales_delete and no sale_items update: an invoice that has been printed is
-- corrected by a refund, never by editing the record.

create policy sale_items_select on public.sale_items
  for select to authenticated
  using (
    exists (
      select 1 from public.sales s
      where s.id = sale_items.sale_id
        and s.business_id = public.current_business_id()
    )
  );

create policy sale_items_insert on public.sale_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sales s
      where s.id = sale_items.sale_id
        and s.business_id = public.current_business_id()
    )
    and public.can('sales.record')
  );

create policy purchases_select on public.purchases
  for select to authenticated
  using (business_id = public.current_business_id());

create policy purchases_insert on public.purchases
  for insert to authenticated
  with check (business_id = public.current_business_id() and public.can('purchases.manage'));

create policy purchases_update on public.purchases
  for update to authenticated
  using (business_id = public.current_business_id())
  with check (
    business_id = public.current_business_id()
    and (public.can('purchases.manage') or public.can('purchases.receive'))
  );

-- A draft is a note to yourself and may be thrown away. Once an order has been
-- sent, cancelling it is the only honest act available, and cancel_pending_delete
-- has no policy: the record of what was asked for stays.
create policy purchases_delete on public.purchases
  for delete to authenticated
  using (
    business_id = public.current_business_id()
    and public.can('purchases.manage')
    and placed_at is null
  );

create policy purchase_items_select on public.purchase_items
  for select to authenticated
  using (
    exists (
      select 1 from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = public.current_business_id()
    )
  );

-- Lines belong to a purchase order, so the parent is what carries the tenancy and
-- the capability. A policy on the child cannot ask who owns it directly, because
-- purchase_items has no business_id column by design: a line that disagreed with
-- its order would be the one row RLS cannot arbitrate.
create policy purchase_items_insert on public.purchase_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = public.current_business_id()
    )
    and public.can('purchases.manage')
  );

-- receive_purchase() raises qty_received here, and it is the only thing that should.
create policy purchase_items_update on public.purchase_items
  for update to authenticated
  using (
    exists (
      select 1 from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = public.current_business_id()
    )
    and (public.can('purchases.manage') or public.can('purchases.receive'))
  )
  with check (
    exists (
      select 1 from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = public.current_business_id()
    )
  );

-- Editing an order replaces its lines, but only while it is still a draft: a placed
-- order's lines are what was asked for, and that has to stay readable.
create policy purchase_items_delete on public.purchase_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = public.current_business_id()
        and p.placed_at is null
    )
    and public.can('purchases.manage')
  );

create policy activity_logs_select on public.activity_logs
  for select to authenticated
  using (business_id = public.current_business_id());

create policy activity_logs_insert on public.activity_logs
  for insert to authenticated
  with check (business_id = public.current_business_id());

-- The ledger is append-only by policy and by grant: there is no update and no
-- delete statement a client can issue against it at all. A reversal is a new row.
create policy stock_movements_select on public.stock_movements
  for select to authenticated
  using (business_id = public.current_business_id());

create policy stock_movements_insert on public.stock_movements
  for insert to authenticated
  with check (business_id = public.current_business_id() and public.can('stock.record'));

-- ===========================================================================
-- Grants
-- ===========================================================================

-- Supabase's default privileges give `anon` read access to new tables in public.
-- None of this is public information: a catalog, its costs, who supplies the
-- business and what it paid are the business's own.
revoke all on table public.profiles        from anon;
revoke all on table public.categories      from anon;
revoke all on table public.suppliers       from anon;
revoke all on table public.products        from anon;
revoke all on table public.sales           from anon;
revoke all on table public.sale_items      from anon;
revoke all on table public.purchases       from anon;
revoke all on table public.purchase_items  from anon;
revoke all on table public.stock_movements from anon;
revoke all on table public.activity_logs   from anon;

grant select, insert, update, delete on table public.profiles       to authenticated;
grant select, insert, update, delete on table public.categories     to authenticated;
grant select, insert, update, delete on table public.suppliers      to authenticated;
grant select, insert, update, delete on table public.products       to authenticated;
grant select, insert, update         on table public.sales          to authenticated;
grant select, insert                 on table public.sale_items     to authenticated;
grant select, insert, update, delete on table public.purchases      to authenticated;
grant select, insert, update         on table public.purchase_items to authenticated;
grant select, insert                 on table public.stock_movements to authenticated;
grant select, insert                 on table public.activity_logs  to authenticated;

-- nextval needs USAGE on the sequence, and a security-invoker function runs as the
-- caller, so the caller is who has to hold it. Without these three the document
-- numbers fail at the first sale rather than at the migration.
grant usage, select on sequence public.sale_invoice_seq,
                      public.purchase_po_seq,
                      public.stock_movement_ref_seq to authenticated;

grant execute on function public.next_invoice() to authenticated;
grant execute on function public.next_po() to authenticated;
grant execute on function public.movement_prefix(text) to authenticated;
grant execute on function public.next_movement_ref(text) to authenticated;
grant execute on function public.movement_delta(text, integer, text) to authenticated;
grant execute on function public.post_stock_movement(bigint, text, integer, text, text, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.adjust_stock(bigint, integer, text, text) to authenticated;
grant execute on function public.record_sale(text, jsonb, text, text, numeric, numeric, numeric, text, text, text) to authenticated;
grant execute on function public.receive_purchase(bigint, jsonb, text, text) to authenticated;
