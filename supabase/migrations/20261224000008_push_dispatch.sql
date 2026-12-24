-- =============================================================================
-- WORKFLOW 360 — Disparador de notificaciones push
-- Cada minuto pg_cron llama (pg_net) a /api/cron/push de la app web, que es quien
-- tiene la clave VAPID privada y envía los avisos. La URL y el secreto se guardan
-- cifrados en Supabase Vault (nunca en texto plano en una tabla).
-- Si pg_net o Vault no están disponibles (p. ej. en las pruebas), no se programa nada.
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_extension where extname = 'supabase_vault') then
    create extension if not exists pg_net;

    -- Guarda (o actualiza) la URL y el secreto. Solo service_role.
    execute $f$
      create or replace function public.configure_push_dispatch(p_url text, p_secret text)
      returns void language plpgsql security definer set search_path = '' as $b$
      declare v_id uuid;
      begin
        if p_url !~ '^https?://[^ ]+/api/cron/push$' then
          raise exception 'URL no válida' using errcode = '22023';
        end if;
        if length(coalesce(p_secret, '')) < 32 then
          raise exception 'El secreto debe tener al menos 32 caracteres' using errcode = '22023';
        end if;
        select id into v_id from vault.secrets where name = 'w360_push_url';
        if v_id is null then perform vault.create_secret(p_url, 'w360_push_url');
        else perform vault.update_secret(v_id, p_url); end if;
        select id into v_id from vault.secrets where name = 'w360_cron_secret';
        if v_id is null then perform vault.create_secret(p_secret, 'w360_cron_secret');
        else perform vault.update_secret(v_id, p_secret); end if;
      end $b$
    $f$;

    -- Llama a la app solo si hay avisos sin enviar y está configurado.
    execute $f$
      create or replace function public.trigger_push_dispatch()
      returns void language plpgsql security definer set search_path = '' as $b$
      declare v_url text; v_secret text;
      begin
        if not exists (select 1 from public.notifications
                       where pushed_at is null and created_at > now() - interval '1 hour') then
          return;
        end if;
        select decrypted_secret into v_url from vault.decrypted_secrets where name = 'w360_push_url';
        select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'w360_cron_secret';
        if v_url is null or v_secret is null then return; end if;
        perform net.http_get(url := v_url, headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
                             timeout_milliseconds := 20000);
      end $b$
    $f$;

    revoke all on function public.configure_push_dispatch(text, text), public.trigger_push_dispatch()
      from public, anon, authenticated;
    grant execute on function public.configure_push_dispatch(text, text) to service_role;

    if exists (select 1 from pg_extension where extname = 'pg_cron') then
      perform cron.schedule('w360-push', '* * * * *', 'select public.trigger_push_dispatch()');
    end if;
  end if;
end $$;
