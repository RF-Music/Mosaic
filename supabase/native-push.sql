-- NOT APPLIED YET: run this once in Supabase's SQL editor to switch on phone notifications for the iPhone app. (The push
-- function is already updated and does nothing different until this runs.)
--
-- Phone notifications for the Mosaic iPhone app. The app saves its Expo push token (kind 'expo') next to the website's web push
-- subscriptions (kind 'web'); push_take hands the push function both, and the function sends the app's through Expo.
-- Web push is unchanged: 'subs' still lists only kind 'web', and web subscriptions are checked exactly as before.

create or replace function public.save_push_sub(p_endpoint text, p_key text, p_auth text, p_kind text default 'web')
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_kind = 'expo' then
    -- the app: an Expo push token, ExponentPushToken[...]
    if p_endpoint !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$' then raise exception 'bad subscription'; end if;
  elsif p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|googleapis\.com|mozilla\.com|mozaws\.net|notify\.windows\.com)/'
     or length(p_endpoint) > 1000 or length(p_key) > 200 or length(p_auth) > 100 then raise exception 'bad subscription'; end if;
  insert into public.push_subs(endpoint, user_id, p256dh, auth, kind)
  values (p_endpoint, me, case when p_kind = 'expo' then coalesce(p_key, '') else p_key end,
          case when p_kind = 'expo' then coalesce(p_auth, '') else p_auth end, coalesce(p_kind, 'web'))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, kind = excluded.kind, created_at = now();
  delete from public.push_subs where user_id = me and endpoint not in
    (select endpoint from public.push_subs where user_id = me order by created_at desc limit 10);
end $function$;

create or replace function public.push_take(p_job bigint)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare j public.push_jobs; o jsonb;
begin
  delete from public.push_jobs where created_at < now() - interval '3 days';
  update public.push_jobs set taken_at = now() where id = p_job and taken_at is null returning * into j;
  if j.id is null then return null; end if;
  select jsonb_build_object('title', j.title, 'body', j.body, 'url', j.url, 'tag', j.tag, 'n', j.n,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                        from public.push_subs s where s.user_id = j.user_id and s.kind = 'web'), '[]'::jsonb),
    'expo', coalesce((select jsonb_agg(s.endpoint) from public.push_subs s where s.user_id = j.user_id and s.kind = 'expo'), '[]'::jsonb),
    'vapid', jsonb_build_object(
      'pub', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_public' limit 1),
      'priv', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private' limit 1),
      'sub', 'https://mosaicmusic.freddiepeyy.workers.dev')) into o;
  return o;
end $function$;
