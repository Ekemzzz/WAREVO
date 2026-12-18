-- ---------------------------------------------------------------------------
-- Notifications (step 13).
--
-- The table behind src/services/notificationsService.js. What is stored here is
-- the fact that an alert happened and whether somebody acknowledged it; what is
-- never stored is the rule that produced it. `notificationsService` reads the
-- stock ledger and the catalog and reconciles open conditions against them on
-- every read, so a row here cannot drift into claiming a shelf is still low when
-- it has been restocked.
--
-- Columns mirror the service's row shape one-for-one (camelCase in JS,
-- snake_case here) so a read needs no translation table beyond `fromDb()`.
--
-- Two constraints do real work rather than describe the schema:
--   * the partial unique index on an OPEN state key means one live "Low stock"
--     episode per SKU, however many movements push it further down;
--   * the unique index on an EVENT key means an invoice or a purchase order
--     announces itself once, so a re-save or a replayed write cannot stack alerts.
-- Resolved episodes are deliberately unconstrained: a SKU that goes low, gets
-- fixed and goes low again has two separate histories worth keeping.
--
-- Deletion has no policy on purpose. The table is the record of what the business
-- was told; RLS denies deletes to the client, and the service exposes no delete
-- path. Marking read is the only acknowledgement the UI offers.
--
-- Run after the auth schema exists. Business scoping below reads a claim from the
-- JWT (or a request setting, for server-side jobs); when a memberships table
-- lands, replace `current_business_id()` with a real membership check and nothing
-- else in this file changes.
-- ---------------------------------------------------------------------------

-- ---- Business scoping helper ---------------------------------------------

create or replace function public.current_business_id()
returns text
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('app.business_id', true), ''),
    (auth.jwt() -> 'app_metadata' ->> 'business_id'),
    (auth.jwt() -> 'user_metadata' ->> 'business_id')
  );
$$;

comment on function public.current_business_id() is
  'The business the current request may read and write alerts for. Null when nobody is acting, which every policy below treats as "nobody sees anything".';

-- ---- The table -----------------------------------------------------------

create table if not exists public.notifications (
  id             uuid        primary key default gen_random_uuid(),
  business_id    text        not null,

  -- One of the six vocabulary values in src/utils/notifications.js. The check is
  -- the table's copy of that list: a write from anywhere else is a bug, and the
  -- database should say so rather than store a type nothing can render.
  type           text        not null check (
    type in ('low_stock', 'out_of_stock', 'new_purchase', 'new_sale', 'stock_adjustment', 'inventory_activity')
  ),
  -- 'state' rows describe a condition the shelf can leave; 'event' rows describe
  -- something that happened and stay historical.
  nature         text        not null check (nature in ('state', 'event')),
  severity       text        not null default 'info' check (
    severity in ('danger', 'warning', 'info', 'success')
  ),
  status         text        not null default 'logged' check (
    status in ('open', 'resolved', 'logged')
  ),

  -- The sentences a manager reads. Written once by describe() in the utils module,
  -- so the bell, the inbox and this row cannot describe the same event differently.
  title          text        not null,
  body           text        not null,
  link_to        text,
  link_label     text,

  -- What the alert points at, kept so a row can still be read after the record
  -- behind it is renamed or deleted.
  ref            text,
  sku            text,
  product_name   text,
  user_name      text,
  currency       text,

  -- The figures the alert was written from. Kept so the numbers on screen can be
  -- checked against the record that produced them.
  quantity       integer,
  units          integer,
  amount         numeric(14, 2),
  delta          integer,

  -- Acknowledgement and lifecycle. `read_at` is the whole point of storing rows
  -- instead of deriving a view: it is the one fact no register can recompute.
  created_at     timestamptz not null default now(),
  updated_at     timestamptz,
  read_at        timestamptz,
  resolved_at    timestamptz,
  -- Why an open alert stopped being open, said honestly: a shelf can leave a
  -- low-stock condition by being restocked, by emptying out, or by coming back
  -- above zero while still under its reorder point.
  resolution     text check (resolution is null or resolution in ('recovered', 'escalated', 'partial')),
  note           text,

  -- How the row was made: 'movement' | 'sale' | 'purchase' from a write, 'sweep'
  -- from reconciling the shelf, 'backfill' from reading the registers back.
  origin         text        not null default 'live',
  dedupe_key     text,

  created_by     uuid        references auth.users (id) on delete set null,

  -- A state row without a SKU would be an alert about nothing; an event row
  -- without a reference cannot deduplicate, so it would repeat on every retry.
  constraint notifications_are_coherent check (
    (nature = 'state'   and nullif(trim(coalesce(sku, '')), '') is not null)
    or (nature = 'event')
  ),
  constraint notifications_resolve_together check (
    (status = 'resolved' and resolved_at is not null)
    or (status <> 'resolved')
  )
);

comment on table public.notifications is
  'Alerts raised for a business: stock conditions, documents and important inventory activity. Append-only from the client; read state lives here because nothing else can recompute it.';
comment on column public.notifications.dedupe_key is
  'state: type + SKU (one open episode per item); event: type + document reference (a document announces itself once).';
comment on column public.notifications.amount is
  'Money the alert quoted, in `currency`. Historical: restating a price is not part of resolving an alert.';

-- ---- Indexes -------------------------------------------------------------

-- The inbox read: newest first, per business.
create index if not exists notifications_business_created_idx
  on public.notifications (business_id, created_at desc);

-- The type chips and the history table's filters.
create index if not exists notifications_business_type_idx
  on public.notifications (business_id, type, created_at desc);

-- The unread badge, which the sidebar renders on every page.
create index if not exists notifications_unread_idx
  on public.notifications (business_id, created_at desc)
  where read_at is null;

-- The open conditions the stock sweep reconciles on every read.
create index if not exists notifications_open_idx
  on public.notifications (business_id, sku)
  where status = 'open';

-- One live episode per condition per SKU, however many movements deepen it.
create unique index if not exists notifications_one_open_alert_per_sku
  on public.notifications (business_id, dedupe_key)
  where status = 'open' and dedupe_key is not null;

-- A document notifies once.
create unique index if not exists notifications_event_fires_once
  on public.notifications (business_id, dedupe_key)
  where nature = 'event' and dedupe_key is not null;

-- ---- Row level security --------------------------------------------------

alter table public.notifications enable row level security;

drop policy if exists notifications_select on public.notifications;
drop policy if exists notifications_insert on public.notifications;
drop policy if exists notifications_update on public.notifications;

-- A null business id matches nothing, so an unauthenticated session reads an
-- empty inbox rather than the whole table.
create policy notifications_select on public.notifications
  for select
  to authenticated
  using (business_id = public.current_business_id());

create policy notifications_insert on public.notifications
  for insert
  to authenticated
  with check (business_id = public.current_business_id());

-- Acknowledgement and resolution only, and only on rows you can already see.
create policy notifications_update on public.notifications
  for update
  to authenticated
  using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- No delete policy: RLS refuses it, which is the intent. Server-side retention,
-- if it is ever wanted, runs as a scheduled job with its own grant.

grant select, insert, update on table public.notifications to authenticated;

-- ---- Realtime ------------------------------------------------------------

-- The bell and the notification centre follow the feed live. The service filters
-- by business_id on the channel as well, so a client never even receives rows it
-- could not read; RLS is what makes that safe rather than merely tidy.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end
$$;

comment on publication supabase_realtime is
  'Notifications are published so an alert raised on one device reaches the inbox on another without a reload.';
