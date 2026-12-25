-- OpenRouter can charge for a request that fails, such as a text that breaks off halfway. Failed requests were recorded
-- without a cost, so the daily budget did not see them.

-- Records how a granted request ended, saves its text and charges its credits, all or nothing. Returns the credits
-- charged. Only a text that is now saved costs credits. A second call for the same claim changes nothing.
-- p_usage: cost_usd, and for a request that succeeded also model, input_tokens and output_tokens. Without a model the
-- request counts as failed.
-- p_text is null when the request failed or when there is no event to save the text in.
create or replace function public.finish_ai_request(p_claim_id bigint, p_usage jsonb, p_text text)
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
  if v_cost_usd is null then
    raise exception 'The cost of a request must be given';
  end if;
  if v_model is null and p_text is not null then
    raise exception 'The model that wrote the text must be given';
  end if;

  select * into v_claim from public.usage_ledger where id = p_claim_id for update;
  if not found then
    raise exception 'AI request not found' using errcode = 'PT404';
  end if;
  if v_claim.finished_at is not null then
    return 0;
  end if;

  if p_text <> '' then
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
      outcome = case when v_model is null then 'failed' else 'saved' end,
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
    case when v_model is null then 0 else 1 end,
    case when v_model is null then 1 else 0 end,
    coalesce(v_input_tokens, 0),
    coalesce(v_output_tokens, 0),
    v_cost_usd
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
