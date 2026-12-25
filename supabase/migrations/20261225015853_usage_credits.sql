-- Players pay credits for the texts that the AI really wrote. `profiles.tokens_balance`, which nothing used, is gone.
-- The app must be updated together with this migration, because it calls `claim_ai_request` differently.

-- ==========================================
-- 1. PLANS, ACCOUNTS AND EXTRA CREDITS
-- ==========================================
create table public.credit_plans (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{0,29}$'),
  monthly_credits integer not null check (monthly_credits >= 0)
);

comment on table public.credit_plans is 'How many credits each plan gives per calendar month (UTC).';

insert into public.credit_plans (id, monthly_credits) values ('free', 100);

alter table public.credit_plans enable row level security;
revoke all on public.credit_plans from anon, authenticated;
grant select on public.credit_plans to authenticated;
grant select, insert, update on public.credit_plans to service_role;

create policy "Signed-in users can read the plans" on public.credit_plans
  for select to authenticated using (true);

create table public.credit_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_id text not null default 'free' references public.credit_plans(id),
  monthly_balance integer not null default 0 check (monthly_balance >= 0),
  -- First day of the month that monthly_balance belongs to. In an older month the balance counts as full again, so a
  -- new account needs no amount: this default is long ago.
  monthly_period date not null default '2000-01-01',
  extra_balance integer not null default 0 check (extra_balance >= 0)
);

comment on table public.credit_accounts is
  'Credits of each user. Monthly credits are used first and do not add up; extra credits do not expire. Written only by the server.';

create index credit_accounts_plan_idx on public.credit_accounts(plan_id);

alter table public.credit_accounts enable row level security;
revoke all on public.credit_accounts from anon, authenticated;
grant select on public.credit_accounts to authenticated;
grant select, insert, update on public.credit_accounts to service_role;

create policy "Users can read their own credits" on public.credit_accounts
  for select to authenticated using ((select auth.uid()) = user_id);

create table public.credit_grants (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  credits integer not null check (credits > 0),
  reference text not null unique check (char_length(reference) between 1 and 200),
  created_at timestamptz not null default now()
);

comment on table public.credit_grants is
  'Extra credits given to users. `reference` names the gift or payment, so the same one can never be added twice. Server only.';

create index credit_grants_user_idx on public.credit_grants(user_id);

alter table public.credit_grants enable row level security;
revoke all on public.credit_grants from anon, authenticated;
grant select, insert on public.credit_grants to service_role;

-- ==========================================
-- 2. WHAT THE AI COSTS
-- ==========================================
alter table public.usage_ledger
  add column credits integer not null default 0 check (credits >= 0),
  add column cost_usd numeric(12, 8) check (cost_usd >= 0);

comment on column public.usage_ledger.credits is
  'While the request runs: the credits held for it. Afterwards: the credits that were charged.';

create table public.ai_daily_usage (
  day date not null,
  model text not null check (char_length(model) <= 200),
  texts integer not null default 0,
  failed integer not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric(14, 8) not null default 0,
  primary key (day, model)
);

comment on table public.ai_daily_usage is
  'AI requests of all users together per day (UTC) and model, for the daily budget and long-term cost reports. Holds no personal data, so it is kept. Server only.';

alter table public.ai_daily_usage enable row level security;
revoke all on public.ai_daily_usage from anon, authenticated;
grant select, insert, update on public.ai_daily_usage to service_role;

-- ==========================================
-- 3. ACCOUNTS FOR EVERY USER
-- ==========================================
insert into public.credit_accounts (user_id) select id from auth.users;

alter table public.profiles drop column tokens_balance;

-- Same as before, and opens the credit account.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := btrim(regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'username', ''), '[[:space:][:cntrl:]]+', ' ', 'g'
  ));
begin
  if new.is_anonymous then
    raise exception 'Anonymous users are not allowed';
  end if;

  if char_length(v_username) not between 3 and 30 then
    v_username := 'Gamemaker-' || left(new.id::text, 8);
  end if;

  insert into public.profiles (id, username) values (new.id, v_username)
  on conflict (id) do nothing;
  insert into public.credit_accounts (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- ==========================================
-- 4. READING AND CHANGING A BALANCE
-- ==========================================
-- The credits of the signed-in user. Returns no row to anyone else.
create function public.get_my_credits()
returns table (monthly integer, extra integer, monthly_allowance integer, renews_on date)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    case when a.monthly_period < m.start then p.monthly_credits else a.monthly_balance end,
    a.extra_balance,
    p.monthly_credits,
    (m.start + interval '1 month')::date
  from public.credit_accounts a
  join public.credit_plans p on p.id = a.plan_id
  cross join (select date_trunc('month', now() at time zone 'utc')::date as start) m
  where a.user_id = (select auth.uid());
$$;

revoke execute on function public.get_my_credits() from public, anon;
grant execute on function public.get_my_credits() to authenticated;

-- Locks an account until the transaction ends, and fills its monthly credits when a new month has begun. Every change
-- of a balance starts here, so requests of one player wait for each other and those of other players do not.
create function public.lock_credit_account(p_user_id uuid)
returns public.credit_accounts
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_account public.credit_accounts;
begin
  select * into v_account from public.credit_accounts where user_id = p_user_id for update;
  if not found then
    raise exception 'Credit account not found' using errcode = 'PT404';
  end if;

  if v_account.monthly_period < v_month then
    update public.credit_accounts a
    set monthly_period = v_month, monthly_balance = p.monthly_credits
    from public.credit_plans p
    where a.user_id = p_user_id and p.id = a.plan_id
    returning a.* into v_account;
  end if;

  return v_account;
end;
$$;

revoke execute on function public.lock_credit_account(uuid) from public, anon, authenticated;
grant execute on function public.lock_credit_account(uuid) to service_role;

-- Adds extra credits. Returns false, and adds nothing, when p_reference was used before.
create function public.grant_credits(p_user_id uuid, p_credits integer, p_reference text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.lock_credit_account(p_user_id);

  insert into public.credit_grants (user_id, credits, reference) values (p_user_id, p_credits, p_reference)
  on conflict (reference) do nothing;
  if not found then
    return false;
  end if;

  update public.credit_accounts set extra_balance = extra_balance + p_credits where user_id = p_user_id;
  return true;
end;
$$;

revoke execute on function public.grant_credits(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.grant_credits(uuid, integer, text) to service_role;

-- ==========================================
-- 5. PERMISSION TO CALL THE AI
-- ==========================================
drop function public.claim_ai_request(uuid, uuid, integer, integer, integer, integer);

-- Asks for permission before one AI request, so parallel requests cannot pass a limit together. `status` is one of:
--   granted     the caller may send one request and then calls `finish_ai_request` with `claim_id`
--   saved       this event already has its text
--   busy        another request is writing the text of this event
--   limited     the player sent too many requests, the event failed too often, or the app has spent its daily budget
--   no_credits  the player cannot pay p_credits
-- A granted request holds its credits: they are not charged yet, but no other request can use them. `credits_left` is
-- what remains after it. A request that never reports back stops counting after two minutes, far longer than any takes.
-- p_event_id is null for the Cornucopia of a game that does not exist yet.
create function public.claim_ai_request(
  p_user_id uuid,
  p_event_id uuid,
  p_credits integer,
  p_user_hourly integer,
  p_event_attempts integer,
  p_app_daily_usd numeric
)
returns table (status text, claim_id bigint, credits_left integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account public.credit_accounts;
  v_saved_text text;
  v_available integer;
begin
  -- A comparison with null is never true, so a missing limit would count as no limit.
  if num_nulls(p_user_id, p_credits, p_user_hourly, p_event_attempts, p_app_daily_usd) > 0 then
    raise exception 'Only p_event_id may be null';
  end if;

  v_account := public.lock_credit_account(p_user_id);

  if p_event_id is not null then
    select e.narrative_text into v_saved_text
    from public.game_phase_events e
    join public.games g on g.id = e.game_id
    where e.id = p_event_id and g.user_id = p_user_id;

    if not found then
      raise exception 'Event not found' using errcode = 'PT404';
    end if;

    if v_saved_text <> '' then
      return query select 'saved', null::bigint, null::integer;
      return;
    end if;

    if exists (
      select 1 from public.usage_ledger l
      where l.event_id = p_event_id and l.finished_at is null and l.created_at > now() - interval '2 minutes'
    ) then
      return query select 'busy', null::bigint, null::integer;
      return;
    end if;
  end if;

  if (select count(*) from public.usage_ledger l
      where l.user_id = p_user_id and l.kind in ('cornucopia', 'narrative')
        and l.created_at > now() - interval '1 hour') >= p_user_hourly
    -- Per day, so an event can be tried again once a longer fault of the AI is over.
    or (select count(*) from public.usage_ledger l
      where l.event_id = p_event_id and l.created_at > now() - interval '1 day') >= p_event_attempts
    or (select coalesce(sum(d.cost_usd), 0) from public.ai_daily_usage d
      where d.day = (now() at time zone 'utc')::date) >= p_app_daily_usd
  then
    return query select 'limited', null::bigint, null::integer;
    return;
  end if;

  v_available := v_account.monthly_balance + v_account.extra_balance - (
    select coalesce(sum(l.credits), 0) from public.usage_ledger l
    where l.user_id = p_user_id and l.finished_at is null and l.created_at > now() - interval '2 minutes'
  );
  if v_available < p_credits then
    return query select 'no_credits', null::bigint, null::integer;
    return;
  end if;

  return query
    insert into public.usage_ledger as l (user_id, kind, event_id, credits)
    values (p_user_id, case when p_event_id is null then 'cornucopia' else 'narrative' end, p_event_id, p_credits)
    returning 'granted', l.id, v_available - p_credits;
end;
$$;

revoke execute on function public.claim_ai_request(uuid, uuid, integer, integer, integer, numeric)
  from public, anon, authenticated;
grant execute on function public.claim_ai_request(uuid, uuid, integer, integer, integer, numeric)
  to service_role;

-- Records how a granted request ended, saves its text and charges its credits, all or nothing. Returns the credits
-- charged. Only a text that is now saved costs credits. A second call for the same claim changes nothing.
-- p_usage: model, input_tokens, output_tokens and cost_usd, or null when the request failed.
-- p_text is null when there is no event to save it in.
create function public.finish_ai_request(p_claim_id bigint, p_usage jsonb, p_text text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_claim public.usage_ledger;
  v_account public.credit_accounts;
  v_model text := p_usage ->> 'model';
  v_input_tokens integer := (p_usage ->> 'input_tokens')::integer;
  v_output_tokens integer := (p_usage ->> 'output_tokens')::integer;
  v_cost_usd numeric := (p_usage ->> 'cost_usd')::numeric;
  v_charged integer := 0;
  v_monthly integer;
begin
  if p_usage is not null and num_nulls(v_model, v_cost_usd) > 0 then
    raise exception 'The model and the cost of a request must be given';
  end if;

  select * into v_claim from public.usage_ledger where id = p_claim_id for update;
  if not found then
    raise exception 'AI request not found' using errcode = 'PT404';
  end if;
  if v_claim.finished_at is not null then
    return 0;
  end if;

  if p_usage is not null and p_text <> '' then
    -- An event keeps its first text. Finds nothing when the game was deleted in the meantime.
    update public.game_phase_events
    set narrative_text = p_text, narrative_model = v_model
    where id = v_claim.event_id and narrative_text = '';

    if found and v_claim.credits > 0 then
      v_charged := v_claim.credits;
      v_account := public.lock_credit_account(v_claim.user_id);
      v_monthly := least(v_account.monthly_balance, v_charged);
      update public.credit_accounts
      set monthly_balance = monthly_balance - v_monthly,
          -- The hold makes sure there is enough, unless the request took longer than the hold lasts.
          extra_balance = greatest(extra_balance - (v_charged - v_monthly), 0)
      where user_id = v_claim.user_id;
    end if;
  end if;

  update public.usage_ledger
  set finished_at = now(),
      outcome = case when p_usage is null then 'failed' else 'saved' end,
      model = v_model,
      input_tokens = v_input_tokens,
      output_tokens = v_output_tokens,
      cost_usd = v_cost_usd,
      credits = v_charged
  where id = p_claim_id;

  insert into public.ai_daily_usage as d (day, model, texts, failed, input_tokens, output_tokens, cost_usd)
  values (
    (now() at time zone 'utc')::date,
    coalesce(v_model, 'unknown'),
    case when p_usage is null then 0 else 1 end,
    case when p_usage is null then 1 else 0 end,
    coalesce(v_input_tokens, 0),
    coalesce(v_output_tokens, 0),
    coalesce(v_cost_usd, 0)
  )
  on conflict (day, model) do update
  set texts = d.texts + excluded.texts,
      failed = d.failed + excluded.failed,
      input_tokens = d.input_tokens + excluded.input_tokens,
      output_tokens = d.output_tokens + excluded.output_tokens,
      cost_usd = d.cost_usd + excluded.cost_usd;

  return v_charged;
end;
$$;

revoke execute on function public.finish_ai_request(bigint, jsonb, text) from public, anon, authenticated;
grant execute on function public.finish_ai_request(bigint, jsonb, text) to service_role;

-- ==========================================
-- 6. ACCOUNT EXPORT
-- ==========================================
-- Same as before, and with the credits.
create or replace function public.get_account_records(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'createdAt', u.created_at,
    'emailConfirmedAt', u.email_confirmed_at,
    'lastSignInAt', u.last_sign_in_at,
    'sessions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'startedAt', s.created_at,
          'lastUsedAt', greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc'),
          'ipAddress', host(s.ip),
          'browser', s.user_agent
        ) order by s.created_at
      )
      from auth.sessions s where s.user_id = u.id
    ), '[]'::jsonb),
    'usage', coalesce((
      select jsonb_agg(to_jsonb(l) - 'user_id' order by l.created_at)
      from public.usage_ledger l where l.user_id = u.id
    ), '[]'::jsonb),
    'credits', (select to_jsonb(a) - 'user_id' from public.credit_accounts a where a.user_id = u.id),
    'extraCredits', coalesce((
      select jsonb_agg(to_jsonb(c) - 'user_id' order by c.created_at)
      from public.credit_grants c where c.user_id = u.id
    ), '[]'::jsonb)
  )
  from auth.users u
  where u.id = p_user_id;
$$;
