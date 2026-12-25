-- =============================================================================
-- WORKFLOW 360 — Fase C: funciones del trabajador
--   * Solicitudes de corrección coherentes y aviso a quien las revisa.
--   * Envío de recordatorios a notificaciones (lo ejecuta el programador de tareas).
--   * Marcar notificaciones como leídas en bloque.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Correcciones: la jornada referenciada debe ser del mismo trabajador.
--    (La FK compuesta solo garantiza la misma empresa.)
-- -----------------------------------------------------------------------------
create or replace function public.correction_requests_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.session_id is not null and not exists (
    select 1 from public.work_sessions s
    where s.id = new.session_id and s.employee_id = new.employee_id
  ) then
    raise exception 'La jornada no pertenece a este trabajador' using errcode = '42501';
  end if;
  if new.session_id is not null and tg_op = 'INSERT' and exists (
    select 1 from public.correction_requests r
    where r.session_id = new.session_id and r.status = 'pending'
  ) then
    raise exception 'Ya hay una solicitud pendiente para esta jornada' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger correction_requests_guard before insert or update on public.correction_requests
  for each row execute function public.correction_requests_guard();

-- Aviso a su responsable directo y a los administradores de la empresa.
create or replace function public.correction_requests_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  r record;
begin
  select coalesce(nullif(p.full_name, ''), p.email) into v_name
    from public.employees e join public.profiles p on p.id = e.user_id
    where e.id = new.employee_id;

  for r in
    select distinct e.user_id from public.employees e
    where e.company_id = new.company_id and e.status = 'active'
      and e.user_id is distinct from new.created_by
      and (e.role = 'admin'
           or e.id = (select manager_id from public.employees where id = new.employee_id))
  loop
    perform public.notify_user(r.user_id, new.company_id, 'request_pending',
      'Corrección de jornada pendiente', v_name || ': ' || left(new.reason, 140),
      '/admin/control-horario', 'correction_pending:' || new.id || ':' || r.user_id);
  end loop;
  return new;
end $$;
create trigger correction_requests_notify after insert on public.correction_requests
  for each row execute function public.correction_requests_notify();

-- -----------------------------------------------------------------------------
-- 2. Recordatorios
-- -----------------------------------------------------------------------------
-- Siguiente aparición manteniendo la hora local (cambios de horario incluidos).
create or replace function public.reminder_advance(p_at timestamptz, p_recurrence text, p_tz text)
returns timestamptz language sql immutable set search_path = '' as $$
  select case p_recurrence
    when 'daily'   then ((p_at at time zone p_tz) + interval '1 day')   at time zone p_tz
    when 'weekly'  then ((p_at at time zone p_tz) + interval '1 week')  at time zone p_tz
    when 'monthly' then ((p_at at time zone p_tz) + interval '1 month') at time zone p_tz
    else null
  end
$$;

-- Al reactivar o editar un recordatorio periódico, no disparar avisos atrasados.
create or replace function public.reminders_set_next_run()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.remind_at is distinct from old.remind_at
     or new.recurrence is distinct from old.recurrence
     or (new.enabled and not old.enabled) then
    new.next_run_at := new.remind_at;
    if new.recurrence <> 'none' then
      while new.next_run_at < now() - interval '1 minute' loop
        new.next_run_at := public.reminder_advance(new.next_run_at, new.recurrence, new.timezone);
      end loop;
    end if;
  end if;
  return new;
end $$;

-- Convierte los recordatorios vencidos en notificaciones. Idempotente gracias a dedupe_key.
create or replace function public.dispatch_due_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r public.reminders;
  v_next timestamptz;
  v_count integer := 0;
begin
  for r in
    select * from public.reminders
    where enabled and next_run_at is not null and next_run_at <= now()
    order by next_run_at
    limit 1000
    for update skip locked
  loop
    perform public.notify_user(r.user_id, r.company_id, 'reminder', r.title, r.notes,
      '/app/alertas', 'reminder:' || r.id || ':' || extract(epoch from r.next_run_at)::bigint);

    v_next := public.reminder_advance(r.next_run_at, r.recurrence, r.timezone);
    while v_next is not null and v_next <= now() loop
      v_next := public.reminder_advance(v_next, r.recurrence, r.timezone);
    end loop;

    update public.reminders
      set last_sent_at = now(), next_run_at = v_next
      where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Notificaciones: marcar todas como leídas
-- -----------------------------------------------------------------------------
create or replace function public.mark_all_notifications_read()
returns integer language sql security definer set search_path = '' as $$
  with u as (
    update public.notifications set read_at = now()
    where user_id = auth.uid() and read_at is null
    returning 1
  ) select count(*)::integer from u
$$;

-- -----------------------------------------------------------------------------
-- 4. Privilegios
-- -----------------------------------------------------------------------------
revoke all on function public.correction_requests_guard(), public.correction_requests_notify(),
  public.reminder_advance(timestamptz, text, text), public.dispatch_due_reminders(),
  public.mark_all_notifications_read()
  from public, anon, authenticated;
grant execute on function public.mark_all_notifications_read() to authenticated;
-- dispatch_due_reminders solo lo ejecuta el programador (postgres / service_role).
grant execute on function public.dispatch_due_reminders() to service_role;
