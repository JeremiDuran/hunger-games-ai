-- How long guests and usage records are kept.

-- The old function was callable by every signed-in user, deleted by account age even if the guest was still playing,
-- and also matched registered accounts without an email address.
drop function public.cleanup_stale_anonymous_users(interval);

-- SECURITY DEFINER because only the owner role may delete from auth.users. Games go with their user by cascade.
create function public.purge_inactive_guests(p_inactive_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz := now() - make_interval(days => p_inactive_days);
  v_deleted integer;
begin
  if p_inactive_days is null or p_inactive_days < 7 then
    raise exception 'Guests must be kept for at least 7 days';
  end if;

  delete from auth.users
  where id in (
    select u.id
    from auth.users u
    where u.is_anonymous
      and greatest(u.created_at, u.last_sign_in_at) < v_cutoff
      and not exists (
        select 1 from auth.sessions s
        where s.user_id = u.id
          and greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc') >= v_cutoff
      )
      and not exists (
        select 1 from public.games g where g.user_id = u.id and g.last_played_at >= v_cutoff
      )
    -- Keeps each run short. The next one continues.
    limit 500
  );
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

comment on function public.purge_inactive_guests(integer) is
  'Deletes guest accounts, and their games, that have not been used for the given number of days. Returns how many.';

revoke execute on function public.purge_inactive_guests(integer) from public, anon, authenticated;
grant execute on function public.purge_inactive_guests(integer) to service_role;

-- The limits look back one day at most. Older rows only serve to investigate abuse and costs.
create function public.purge_usage_ledger()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.usage_ledger where created_at < now() - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function public.purge_usage_ledger() from public, anon, authenticated;

select cron.schedule('purge-usage-ledger', '27 4 * * *', 'select public.purge_usage_ledger()');

-- Prepared but switched off: it deletes accounts, so the owner decides when it starts and after how many days.
-- To start it: select cron.alter_job((select jobid from cron.job where jobname = 'purge-inactive-guests'), active := true);
select cron.schedule('purge-inactive-guests', '37 4 * * *', 'select public.purge_inactive_guests(90)');
select cron.alter_job((select jobid from cron.job where jobname = 'purge-inactive-guests'), active := false);
