-- =============================================================================
--  member_permissions(): return a set, not a multiset
--  Supersedes a line inside 20261213120000_team_and_settings.sql, which stays
--  exactly as it was applied. This is a new file because that one is history.
-- =============================================================================
/**
 * WHY
 *
 * The role bundle for Owner already begins with 'workspace.view'. The function
 * then appends array['workspace.view'] as its "cannot be withheld" guarantee, and
 * rebuilds the array with plain array_agg, which does not deduplicate. The result
 * is 18 elements carrying 17 distinct capabilities, with 'workspace.view' twice.
 *
 * Nothing authorises wrongly: every policy reaches the array through can(), which
 * asks `= any (...)` and is indifferent to a repeat. What breaks is any consumer
 * that treats the array as a set, and there is one.
 *
 *   src/router/ProtectedRoute.jsx  ->  "Your row holds {capabilities.length} of
 *                                        the workspace's capabilities"
 *
 * fed by sessionService's raw RPC result through teamService.getActor(). So the
 * refusal screen quotes 18 against a vocabulary of 17 — a count that cannot be
 * true, on the one panel whose job is to explain limits credibly.
 *
 * The mirror in src/utils/team.js has never had this fault: effectivePermissions()
 * builds a Set first, so its list is already distinct. This change makes the
 * database agree with the client it claims to match rather than the other way
 * round.
 *
 * HOW
 *
 * One word: array_agg(distinct p). The signature is untouched — same three
 * defaulted arguments, same text[] return — so this is an in-place replacement.
 * That matters: can() and holds() call this function from inside row level
 * security policies, and a drop would raise 2BP01, while the HINT's suggested
 * DROP ... CASCADE would take those policies with it and leave the workspace
 * readable-but-empty rather than reporting anything wrong.
 *
 * No ORDER BY is added. array_agg was already unordered here, and no caller
 * depends on the sequence; adding one would be a second, unrelated change.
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

  -- distinct: the bundle and the guarantee below overlap on 'workspace.view', and
  -- a caller counting this array is counting capabilities, not occurrences.
  select coalesce(array_agg(distinct p), '{}'::text[]) into v_perms
  from unnest(v_perms) as p
  where (p <> all (coalesce(v_row.restrictions, '{}'::text[])))
     or p = 'workspace.view';

  return v_perms;
end;
$$;

comment on function public.member_permissions(text, uuid, text) is
  'The capability set of one membership row, derived on read and deduplicated. Empty for a suspended, invited or absent membership.';


-- -----------------------------------------------------------------------------
--  Read it back. "Success" on the run above is not the answer; these four
--  numbers are. Expect 17 / 17 / 0 / yes.
--
--  Note what is NOT here: can('workspace.view'). With no session in the SQL
--  editor, current_business_id() is null, member_permissions() short-circuits to
--  '{}', and can() answers false for a correctly working function. So every
--  argument is passed explicitly from the owner's own membership row.
--
--  Row 4 reads the stored body rather than trusting the run, because the failure
--  mode this file has is the old definition still being in place.
-- -----------------------------------------------------------------------------
-- with perms as (
--   select public.member_permissions(m.business_id, m.user_id, lower(m.email)) as p
--     from public.business_members m
--    where m.role = 'owner' and m.status = 'active'
--    limit 1
-- ),
-- listed as (
--   select u.key from perms cross join lateral unnest(perms.p) as u (key)
-- )
-- select '1 owner capabilities' as what,
--        (select array_length(p, 1)::text from perms) as found,
--        '17' as expected
-- union all
-- select '2 distinct',          (select count(distinct key)::text from listed), '17'
-- union all
-- select '3 duplicates',        (select (count(*) - count(distinct key))::text from listed), '0'
-- union all
-- select '4 new body is stored',
--        (select case when prosrc like '%array_agg(distinct p)%' then 'yes' else 'no' end
--           from pg_proc where proname = 'member_permissions' limit 1), 'yes';
