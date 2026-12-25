-- =============================================================================
-- WORKFLOW 360 — Programador de tareas (pg_cron)
-- Se activa solo si la extensión existe (Supabase la incluye; las pruebas en
-- PGlite no), así la migración es segura en cualquier entorno.
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- Recordatorios: cada minuto.
    perform cron.schedule('w360-dispatch-reminders', '* * * * *',
      'select public.dispatch_due_reminders()');
  end if;
end $$;
