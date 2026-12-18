-- ---------------------------------------------------------------------------
-- Team, settings and business-level access control (step 14).
--
-- Two tables and the functions that decide who may touch them. The tables mirror
-- `src/services/settingsService.js` and `src/services/teamService.js` column for
-- column (camelCase there, snake_case here) so a read needs no translation beyond
-- `fromDb()`.
--
-- The reason this file exists at all: a permission checked only in React is a
-- loading state. The client hides a button, and that is *courtesy*. What makes it
-- a control is that the same rules are repeated here, so a request built by hand
-- against the REST endpoint with a valid JWT and no membership — or with one — is
-- refused by PostgreSQL rather than by a component that happened to render first.
-- Three layers, one rulebook:
--
--   src/utils/team.js   ROLE_BUNDLES + the can* guards      (what the UI shows)
--   teamService / settingsService  PermissionError          (what a write does)
--   this file           policies + guard triggers           (what is true)
--
-- `role_permissions()` below is the database's copy of ROLE_BUNDLES. If the two
-- ever disagree, the trigger is the stricter one and the UI is merely wrong — it
-- cannot grant anything the row level policy will accept.
--
-- It also keeps the promise filed in 20261213000000_notifications.sql:
-- `current_business_id()` was reading a claim off the JWT, which is a *statement*
-- about a tenant rather than proof of belonging to one. Redefined here, it now
-- resolves through an active membership row. Every policy written against it — the
-- notifications inbox included — becomes a real membership check on redefinition,
-- with no other change to those tables.
--
-- The helper functions are `security definer` on purpose. A policy that asks "is
-- the actor a member?" must read `business_members` without first passing the
-- `business_members` policy, or the whole scheme deadlocks into emptiness. The
-- function owner bypasses RLS, `search_path` is pinned so nothing can be shadowed
-- by another schema, and the functions read exactly one row about the caller.
-- ---------------------------------------------------------------------------

-- ---- Who is acting --------------------------------------------------------

create or replace function public.current_user_id()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_raw text;
  v_id  uuid;
begin
  v_raw := coalesce(
    nullif(current_setting('app.user_id', true), ''),
    (auth.jwt() ->> 'sub')
  );

  if v_raw is null or v_raw = '' then
    return null;
  end if;

  begin
    v_id := v_raw::uuid;
  exception when invalid_text_representation then
    -- A service role token or a non-uuid subject owns no membership row. Null,
    -- which every policy below reads as "nobody is acting".
    return null;
  end;

  return v_id;
end;
$$;

comment on function public.current_user_id() is
  'The auth user behind this request, or null. The client never sends it: it comes from the JWT, so it cannot be claimed.';

create or replace function public.current_member_email()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select lower(nullif(coalesce(
    nullif(current_setting('app.member_email', true), ''),
    (auth.jwt() ->> 'email')
  ), ''));
$$;

comment on function public.current_member_email() is
  'The address an invitation can already answer for. A person invited by email holds a membership row before they hold an auth user, so `user_id` alone cannot resolve every membership.';

-- ---- Which business the actor belongs to ---------------------------------
--
-- Redefinition of the helper written in step 13. The old version trusted the
-- request's own claim; this one honours a requested business only when the caller
-- actually holds an active membership there, and otherwise falls back to the one
-- business their membership is unambiguous about.

create or replace function public.current_business_id()
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user      uuid := public.current_user_id();
  v_email     text := public.current_member_email();
  v_requested text := nullif(current_setting('app.business_id', true), '');
  v_only      text;
  v_count     int;
begin
  if v_user is null and v_email is null then
    -- No actor. A server-side job that needs a business runs as the service role
    -- (which bypasses RLS entirely) and sets app.business_id for its own queries;
    -- nothing that reaches a policy gets a tenant handed to it for the asking.
    return null;
  end if;

  -- A workspace switcher sets app.business_id. It is a request, not a credential.
  if v_requested is not null and exists (
    select 1
    from public.business_members m
    where m.business_id = v_requested
      and m.status = 'active'
      and (m.user_id = v_user or (m.user_id is null and lower(m.email) = v_email))
  ) then
    return v_requested;
  end if;

  -- Otherwise the session's business is the one they belong to — and only when
  -- there is exactly one, because guessing between two tenants is how the wrong
  -- ledger gets opened.
  select count(*) into v_count
  from public.business_members m
  where m.status = 'active'
    and (m.user_id = v_user or (m.user_id is null and lower(m.email) = v_email));

  if v_count <> 1 then
    return null;
  end if;

  select m.business_id into v_only
  from public.business_members m
  where m.status = 'active'
    and (m.user_id = v_user or (m.user_id is null and lower(m.email) = v_email))
  limit 1;

  return v_only;
end;
$$;

comment on function public.current_business_id() is
  'The tenant this request may read and write, resolved through an active membership row rather than taken from a claim. Null when nobody is acting or when their membership is ambiguous.';

-- ---- What a role means, and what a member holds --------------------------

/**
 * The database's copy of ROLE_BUNDLES in src/utils/team.js. IMMUTABLE: a pure
 * lookup, and also the vocabulary every `business_members` key constraint reads.
 */
create or replace function public.role_permissions(p_role text)
returns text[]
language sql
immutable
as $$
  select case p_role
    -- Owner and Administrator reach the same capabilities. What separates them is
    -- who may change whom, which the guard trigger enforces — not a longer list.
    when 'owner' then array[
      'workspace.view', 'products.view', 'products.manage', 'categories.manage',
      'stock.record', 'sales.record', 'sales.refund', 'purchases.manage',
      'purchases.receive', 'suppliers.manage', 'reports.view', 'reports.export',
      'notifications.acknowledge', 'settings.manage', 'team.invite', 'team.manage',
      'team.remove'
    ]::text[]
    when 'administrator' then array[
      'workspace.view', 'products.view', 'products.manage', 'categories.manage',
      'stock.record', 'sales.record', 'sales.refund', 'purchases.manage',
      'purchases.receive', 'suppliers.manage', 'reports.view', 'reports.export',
      'notifications.acknowledge', 'settings.manage', 'team.invite', 'team.manage',
      'team.remove'
    ]::text[]
    when 'manager' then array[
      'workspace.view', 'products.view', 'products.manage', 'categories.manage',
      'stock.record', 'sales.record', 'sales.refund', 'purchases.manage',
      'purchases.receive', 'suppliers.manage', 'reports.view', 'reports.export',
      'notifications.acknowledge'
    ]::text[]
    when 'staff' then array[
      'workspace.view', 'products.view', 'stock.record', 'sales.record',
      'purchases.receive', 'notifications.acknowledge'
    ]::text[]
    -- An unknown role is the least privileged one, never the widest.
    else array['workspace.view']::text[]
  end;
$$;

comment on function public.role_permissions(text) is
  'Capabilities a role carries on its own. Mirrors ROLE_BUNDLES; a Manager has no settings and no team reach, a Staff member records stock and sales only.';

-- ---- Workspaces ----------------------------------------------------------

create table if not exists public.businesses (
  -- Business ids are the app's own (a workspace exists before its row does, and a
  -- demo tenant has a readable id rather than a generated one), so text is the
  -- honest type. It is the tenant key of every other table.
  id                 text primary key,
  name               text        not null check (length(trim(name)) between 1 and 80),
  legal_id           text        check (legal_id is null or length(legal_id) <= 40),
  industry           text,
  email              text        check (email is null or email ~ '^[^@]+@[^@]+\.[^@]{2,}$'),
  phone              text        check (phone is null or phone ~ '^[+()][0-9 () .+-]{5,20}$'),
  website            text,
  address            text        check (address is null or length(address) <= 240),

  -- The app does not sell plans yet, so no list is asserted here: a check on this
  -- column would be a pricing decision smuggled into a schema.
  plan               text,

  -- Null means *nobody chose*. The app then prints its system default and says
  -- that is what it is doing, which is the difference between a preference and an
  -- assumption. Any three-letter code is storable; whether it can be printed is
  -- `isKnownCurrency`'s decision, made against the same Intl the formatters use.
  currency           text        check (currency is null or currency ~ '^[A-Z]{3}$'),
  locale             text        check (locale is null or locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  -- An IANA zone id. Not constrained to a list on purpose: `TIMEZONES` is a picker,
  -- and a zone this runtime does not know is a read-time problem, not a reason to
  -- lose a stored choice.
  time_zone          text,
  date_format        text        not null default 'll' check (date_format in ('ll', 'iso', 'full')),

  -- Kept with the profile rather than in a Storage bucket until the file step: a
  -- header tile has to survive a reload, and 250 000 characters is the base64 of
  -- the 160 kB the client accepts.
  logo               text        check (logo is null or length(logo) <= 250000),
  notification_prefs jsonb       not null default '{}'::jsonb check (jsonb_typeof(notification_prefs) = 'object'),

  created_at         timestamptz not null default now(),
  updated_at         timestamptz
);

comment on table public.businesses is
  'The workspace: profile, regional format, logo and alert routing. One row per tenant; every other table is scoped by its id.';
comment on column public.businesses.currency is
  'What every figure in the app prints in. Null = not chosen, which sessionService reports as `currencySource: system default`.';
comment on column public.businesses.notification_prefs is
  '{ type: { inApp: boolean } } for the six alert types. A type missing from the object is unedited, not disabled — withPreferenceDefaults fills it.';

create index if not exists businesses_name_idx on public.businesses (lower(name));

-- ---- Memberships ---------------------------------------------------------

create table if not exists public.business_members (
  id           text primary key default (gen_random_uuid())::text,
  business_id  text        not null references public.businesses (id) on delete cascade,
  -- Nullable: an invitation is addressed to an email and only acquires a user id
  -- when that address signs up. This is the row that decides what a session may
  -- do, so a person counted before they have an account is the normal case.
  user_id      uuid        references auth.users (id) on delete set null,
  email        text        not null check (email ~ '^[^@]+@[^@]+\.[^@]{2,}$'),
  full_name    text        not null check (length(trim(full_name)) between 1 and 80),
  role         text        not null check (role in ('owner', 'administrator', 'manager', 'staff')),
  status       text        not null default 'invited'
               check (status in ('active', 'invited', 'suspended', 'expired', 'revoked')),

  -- Per-person overrides on top of the role. Clamped to the vocabulary by a
  -- constraint that reads role_permissions(): a key nothing implements cannot be
  -- stored, and a seventh capability added to the app has to be added here too.
  grants       text[]      not null default '{}'
               check (grants <@ public.role_permissions('owner')),
  restrictions text[]      not null default '{}'
               check (restrictions <@ public.role_permissions('owner')),

  invited_at   timestamptz,
  -- Kept so an aged invitation can be reported as expired by a query. Whether one
  -- *is* expired is the clock's answer, derived on read by invitationState().
  expires_at   timestamptz,
  last_seen_at timestamptz,
  note         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz,

  -- An invitation with no date is an invitation nobody can age out.
  constraint business_members_invitations_are_dated
    check (status <> 'invited' or (invited_at is not null and expires_at is not null)),

  -- The same arithmetic the client refuses: without `workspace.view` the app is a
  -- blank page, so a half-disabled account is a bug, not a permission.
  constraint business_members_workspace_stays
    check (not ('workspace.view' = any (restrictions))),

  -- Only an active member can hold a linked account; an invitee has none yet.
  constraint business_members_link_is_active
    check (user_id is null or status = 'active')
);

comment on table public.business_members is
  'Who belongs to which workspace, at which role, with which overrides. The unit of every access decision on both sides of the wire.';
comment on column public.business_members.status is
  'active is the only status that carries reach. invited/suspended/expired/revoked rows exist so the roster can be honest about them, and hold no capabilities.';

-- One address per workspace, which is the client's "already on the roster" check
-- turned into something that cannot be raced past by two simultaneous invites. A
-- revoked offer is excluded: cancelling an invitation has to release the address so
-- the same person can be invited again next month.
create unique index if not exists business_members_one_row_per_email
  on public.business_members (business_id, lower(email))
  where status <> 'revoked';

-- Exactly one Owner. A workspace without one has nobody who can appoint an
-- Administrator; a workspace with two has no answer to "who overrules whom". A
-- revoked invitation to be Owner is not a holding of the role, so it is excluded by
-- the same `ownersOn()` the client counts with.
create unique index if not exists business_members_one_owner
  on public.business_members (business_id)
  where role = 'owner' and status <> 'revoked';

create index if not exists business_members_business_status_idx
  on public.business_members (business_id, status);

create index if not exists business_members_user_idx
  on public.business_members (user_id)
  where user_id is not null;

-- ---- Membership semantics, read after the table they need ----------------
--
-- These five sit below business_members rather than beside role_permissions above:
-- member_permissions() declares a business_members row variable and member_role()
-- queries the table, and both are resolved when the function is created, not when it
-- runs. role_permissions() stays ahead of the table because its CHECK constraints call it.

/**
 * A member's real capabilities: the role bundle, plus grants, minus restrictions,
 * with `workspace.view` impossible to withhold. The same arithmetic as
 * `effectivePermissions()`, and the same reason for deriving it on read: a stored
 * permission list is a stale one the moment a role changes.
 */
create or replace function public.member_permissions(
  p_business text default public.current_business_id(),
  p_user     uuid default public.current_user_id(),
  p_email    text default public.current_member_email()
)
returns text[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_row   public.business_members;
  v_perms text[];
begin
  if p_business is null then
    return '{}'::text[];
  end if;

  -- A linked row beats an email-only one: the same person invited and then signed
  -- in must not be read twice with different reach.
  select * into v_row
  from public.business_members m
  where m.business_id = p_business
    and m.status = 'active'
    and (m.user_id = p_user or (m.user_id is null and p_email is not null and lower(m.email) = p_email))
  order by (m.user_id is not null) desc
  limit 1;

  if not found then
    -- No active membership: no capabilities at all. Suspended, invited, expired and
    -- revoked rows hold nothing, which is why `status` is in this query rather than
    -- filtered out later.
    return '{}'::text[];
  end if;

  v_perms := public.role_permissions(v_row.role)
    || coalesce(v_row.grants, '{}'::text[])
    || array['workspace.view'];

  select coalesce(array_agg(p), '{}'::text[]) into v_perms
  from unnest(v_perms) as p
  where (p <> all (coalesce(v_row.restrictions, '{}'::text[])))
     or p = 'workspace.view';

  return v_perms;
end;
$$;

comment on function public.member_permissions(text, uuid, text) is
  'The capability set of one membership row, derived on read. Empty for a suspended, invited or absent membership.';

create or replace function public.can(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_permission = any (public.member_permissions());
$$;

comment on function public.can(text) is
  'The one question every policy asks. Answers for the acting session only.';

create or replace function public.holds(p_business text, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_permission = any (
    public.member_permissions(p_business, public.current_user_id(), public.current_member_email())
  );
$$;

comment on function public.holds(text, text) is
  'Same question, asked about a business other than the resolved one — which is what deciding whether you may join a workspace requires.';

/** The actor's role in a workspace, or null when they are not an active member. */
create or replace function public.member_role(
  p_business text default public.current_business_id(),
  p_user     uuid default public.current_user_id(),
  p_email    text default public.current_member_email()
)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.role
  from public.business_members m
  where m.business_id = p_business
    and m.status = 'active'
    and (m.user_id = p_user or (m.user_id is null and p_email is not null and lower(m.email) = p_email))
  order by (m.user_id is not null) desc
  limit 1;
$$;

comment on function public.member_role(text, uuid, text) is
  'A position, not a capability set. Owner and Administrator hold identical capabilities; this is what still distinguishes them.';

create or replace function public.is_owner_of(p_business text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.member_role(p_business) = 'owner', false);
$$;

comment on function public.is_owner_of(text) is
  'Owner is deliberately not a permission: it is the account the workspace belongs to, so it is asked for by name wherever deleting something irreversible is the effect.';

-- ---- Guard: the rules that are not a column check ------------------------

/**
 * The row-level counterpart of the `can*` guards in utils/team.js.
 *
 * A policy can ask "does the actor hold team.manage?". It cannot ask "may this
 * actor change *that* member?" — the answer depends on the row being written and
 * the row being changed at once. That is what this trigger is for, and it raises
 * rather than quietly filtering, so a client that skips its own check learns the
 * rule instead of believing the write succeeded.
 */
create or replace function public.guard_membership_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := public.current_user_id();
  v_email text := public.current_member_email();
  v_self  public.business_members;
  v_first boolean not null default false;
begin
  -- No JWT at all: a migration, a seed, or a service-role job. Those run as an
  -- owner that bypasses RLS, so an actor-less write is not an unguarded one.
  if v_user is null and v_email is null then
    return coalesce(new, old);
  end if;

  select * into v_self
  from public.business_members m
  where m.business_id = public.current_business_id()
    and m.status = 'active'
    and (m.user_id = v_user or (m.user_id is null and lower(m.email) = v_email))
  limit 1;

  if tg_op = 'INSERT' then
    -- The one write that has to be possible before any membership exists: somebody
    -- claiming ownership of a workspace that has nobody in it yet. Every rule below
    -- resolves the actor through an active membership row, so on an empty tenant they
    -- all fail no matter who is asking. Mirrors the bootstrap businesses_insert already
    -- grants, and is narrowed to the caller's own account taking the owner role.
    --
    -- coalesce is load bearing. `new.user_id = v_user` yields null when either side is
    -- null, which would make v_first null, and `if not null then` skips its body — the
    -- guards would be bypassed rather than enforced. An unknown must fall to false.
    v_first := coalesce(
      new.role = 'owner'
      and new.user_id is not null
      and new.user_id = v_user
      and not exists (
        select 1 from public.business_members m where m.business_id = new.business_id
      ),
      false
    );

    if not v_first then
      if not public.can('team.invite') then
        raise exception 'Your role does not include inviting staff'
          using errcode = '42501';
      end if;
      if new.business_id is distinct from public.current_business_id() then
        raise exception 'An invitation can only be written to the workspace you belong to'
          using errcode = '42501';
      end if;
      -- Only an Owner may put Owner or Administrator on anybody: an Administrator who
      -- can appoint Administrators is an Owner with extra steps.
      if new.role in ('owner', 'administrator')
         and coalesce(v_self.role, '') is distinct from 'owner' then
        raise exception 'Only the Owner can make somebody an Owner or an Administrator'
          using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.business_id is distinct from old.business_id then
      raise exception 'A membership cannot be moved between workspaces or re-keyed'
        using errcode = '42501';
    end if;
    if not public.can('team.manage') then
      raise exception 'Your role does not include changing members'
        using errcode = '42501';
    end if;

    -- Nobody edits their own reach. Even a Manager holding team.manage could
    -- otherwise promote themselves, so this is checked before the rank rules.
    if v_self.id is not null and new.id = v_self.id
       and (new.role is distinct from old.role
            or new.grants is distinct from old.grants
            or new.restrictions is distinct from old.restrictions
            or new.status is distinct from old.status) then
      raise exception 'Your own access is changed by somebody else, not from the roster'
        using errcode = '42501';
    end if;

    -- The Owner row is the workspace itself; an Administrator row is the person who
    -- could delete you. Only an Owner touches either, and the last Owner stays.
    if old.role in ('owner', 'administrator')
       and coalesce(v_self.role, '') is distinct from 'owner' then
      raise exception 'Only the Owner may change an Owner or an Administrator'
        using errcode = '42501';
    end if;
    if new.role in ('owner', 'administrator')
       and coalesce(v_self.role, '') is distinct from 'owner' then
      raise exception 'Only the Owner can make somebody an Owner or an Administrator'
        using errcode = '42501';
    end if;
    if new.role = 'owner' and old.role is distinct from 'owner' then
      -- A handover, not a second owner: the partial unique index would also refuse
      -- it, but that message would be about a constraint rather than a decision.
      if exists (
        select 1 from public.business_members o
        where o.business_id = new.business_id
          and o.role = 'owner'
          and o.status <> 'revoked'
          and o.id is distinct from new.id
      ) then
        raise exception 'This workspace already has an Owner. Hand the role over first'
          using errcode = '42501';
      end if;
    end if;
    if new.role is distinct from old.role and old.role = 'owner' then
      if not exists (
        select 1 from public.business_members o
        where o.business_id = old.business_id
          and o.role = 'owner'
          and o.status <> 'revoked'
          and o.id is distinct from old.id
      ) then
        raise exception 'A workspace must keep an Owner. Appoint the next one before handing over'
          using errcode = '42501';
      end if;
    end if;
    -- Suspension is a stop, not a way to lock a workspace out of itself.
    if new.status = 'suspended' and old.role = 'owner' then
      raise exception 'The Owner cannot be suspended. Hand the workspace over first'
        using errcode = '42501';
    end if;

    -- A seat is never turned back into an offer from the roster. 'invited', 'expired' and
    -- 'revoked' are written by the invitation flow; a member recorded as one of them would
    -- read as somebody who never joined, which is a different fact and a false one.
    if old.status = 'active' and new.status in ('invited', 'expired', 'revoked') then
      raise exception 'A member is suspended or reactivated from the roster, not turned back into an invitation'
        using errcode = '42501';
    end if;

    -- And an offer is never turned into a seat by writing the column: the linked account is
    -- the acceptance. Without this, team.manage alone would mint a member out of an address
    -- that never answered, and current_business_id() would start honouring it.
    if old.status in ('invited', 'expired', 'revoked')
       and new.status = 'active'
       and new.user_id is null then
      raise exception 'An invitation turns into a member when the account signs in, not when the status is written'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- tg_op = 'DELETE'
  if not public.can('team.remove') then
    raise exception 'Your role does not include removing members'
      using errcode = '42501';
  end if;
  if v_self.id is not null and old.id = v_self.id then
    raise exception 'You cannot remove your own account from the workspace'
      using errcode = '42501';
  end if;
  if old.role = 'owner' then
    raise exception 'Remove the Owner role from somebody else before removing this account'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

comment on function public.guard_membership_change() is
  'Enforces who may change whom: the rules that depend on the actor and the target together, which a policy expression cannot express.';

create trigger business_members_guard
  before insert or update or delete on public.business_members
  for each row execute function public.guard_membership_change();

/** The workspace row's own guard: a tenant cannot be re-keyed out from under its data. */
create or replace function public.guard_business_identity()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'A business id is the tenant key of every other table and cannot be changed'
      using errcode = '42501';
  end if;
  new.updated_at := coalesce(new.updated_at, now());
  return new;
end;
$$;

create trigger businesses_identity_guard
  before update on public.businesses
  for each row execute function public.guard_business_identity();

-- ---- Row level security --------------------------------------------------

alter table public.businesses enable row level security;
alter table public.business_members enable row level security;

drop policy if exists businesses_select on public.businesses;
drop policy if exists businesses_insert on public.businesses;
drop policy if exists businesses_update on public.businesses;
drop policy if exists businesses_delete on public.businesses;
drop policy if exists business_members_select on public.business_members;
drop policy if exists business_members_insert on public.business_members;
drop policy if exists business_members_update on public.business_members;
drop policy if exists business_members_delete on public.business_members;

-- You may read your own workspace, and you may read the membership row that says
-- so — otherwise the tenant could never be resolved in the first place.
create policy businesses_select on public.businesses
  for select
  to authenticated
  using (public.holds(id, 'workspace.view'));

-- A workspace is created by the person who will own it. Allowed while the tenant
-- has no members at all so a first sign-up can bootstrap itself; refused once any
-- membership exists, which is when joining becomes somebody else's decision.
create policy businesses_insert on public.businesses
  for insert
  to authenticated
  with check (
    public.holds(id, 'settings.manage')
    or not exists (
      select 1 from public.business_members m where m.business_id = id
    )
  );

-- Both halves are needed. `can()` answers a question about the *session*, so on its
-- own it would let an Administrator of one tenant edit the row of another tenant
-- they happened to reach: the row must be the caller's own business as well.
create policy businesses_update on public.businesses
  for update
  to authenticated
  using (id = public.current_business_id() and public.can('settings.manage'))
  with check (id = public.current_business_id() and public.can('settings.manage'));

-- Deleting a tenant is the Owner's act alone, not an Administrator's capability.
create policy businesses_delete on public.businesses
  for delete
  to authenticated
  using (public.is_owner_of(id));

-- Rosters are visible to members of that workspace: a team page that hides who is
-- on the team is a team page nobody trusts. Visibility is not editability.
create policy business_members_select on public.business_members
  for select
  to authenticated
  using (
    business_id = public.current_business_id()
    or user_id = public.current_user_id()
    or (user_id is null and lower(email) = public.current_member_email())
  );

-- A brand new workspace has no membership row to resolve through, so the rule above
-- can never be satisfied by the very person who created it. The exception is as narrow
-- as the deadlock: an empty workspace, the caller's own account, the owner role. Once
-- any member exists this branch is closed and inviting becomes the Owner's act.
create policy business_members_insert on public.business_members
  for insert
  to authenticated
  with check (
    (business_id = public.current_business_id() and public.can('team.invite'))
    or (
      business_members.role = 'owner'
      and business_members.user_id = public.current_user_id()
      and not exists (
        select 1 from public.business_members m
        where m.business_id = business_members.business_id
      )
    )
  );

create policy business_members_update on public.business_members
  for update
  to authenticated
  using (business_id = public.current_business_id() and public.can('team.manage'))
  with check (business_id = public.current_business_id() and public.can('team.manage'));

create policy business_members_delete on public.business_members
  for delete
  to authenticated
  using (business_id = public.current_business_id() and public.can('team.remove'));

-- ---- Notifications, tightened -------------------------------------------
--
-- The inbox's own policies were written before a roster existed. Redefining
-- `current_business_id()` already scopes them to members; the update policy gains
-- the capability check too, so acknowledging an alert is a permission rather than
-- a privilege of anyone who can open the page. `notifications.acknowledge` is in
-- all four bundles, so this changes nothing for a real member — and everything for
-- a row that has been restricted or suspended.

drop policy if exists notifications_update on public.notifications;

create policy notifications_update on public.notifications
  for update
  to authenticated
  using (business_id = public.current_business_id() and public.can('notifications.acknowledge'))
  with check (business_id = public.current_business_id() and public.can('notifications.acknowledge'));

-- The link step 13 promised and could not write: `notifications` was created before
-- `businesses` existed, so its business_id was a bare word. Without this, an alert can
-- belong to a workspace that never existed or outlive the one that owned it, and every
-- table added after this one inherits the same mistake as its template.
alter table public.notifications
  drop constraint if exists notifications_business_id_fkey,
  add constraint notifications_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;

-- ---- Grants -------------------------------------------------------------
--
-- Supabase's default privileges hand `anon` read access to new tables in public.
-- Neither of these is public information: a workspace profile and its staff list
-- are the business's own. Revoke first, then grant only what the client does.

revoke all on table public.businesses from anon;
revoke all on table public.business_members from anon;

grant select, insert, update, delete on table public.businesses to authenticated;
grant select, insert, update, delete on table public.business_members to authenticated;

grant execute on function public.current_user_id() to authenticated, service_role;
grant execute on function public.current_member_email() to authenticated, service_role;
grant execute on function public.current_business_id() to authenticated, service_role;
grant execute on function public.role_permissions(text) to authenticated, service_role;
grant execute on function public.member_permissions(text, uuid, text) to authenticated, service_role;
grant execute on function public.can(text) to authenticated, service_role;
grant execute on function public.holds(text, text) to authenticated, service_role;
grant execute on function public.member_role(text, uuid, text) to authenticated, service_role;
grant execute on function public.is_owner_of(text) to authenticated, service_role;
