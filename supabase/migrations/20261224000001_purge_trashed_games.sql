-- Games stay in the trash for 30 days, then a daily job deletes them for good.
-- The same number of days is shown to players: TRASH_RETENTION_DAYS in src/lib/archives/trash.ts.

create extension if not exists pg_cron with schema pg_catalog;

-- Tributes, phases, events and pacts go with their game by cascade.
create function public.purge_trashed_games()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.games where deleted_at < now() - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

comment on function public.purge_trashed_games() is
  'Deletes games that have been in the trash for more than 30 days. Returns how many. Run daily by pg_cron.';

revoke execute on function public.purge_trashed_games() from public, anon, authenticated;
grant execute on function public.purge_trashed_games() to service_role;

-- Every day at 04:17 UTC. Scheduling the same name again replaces the job.
select cron.schedule('purge-trashed-games', '17 4 * * *', 'select public.purge_trashed_games()');
