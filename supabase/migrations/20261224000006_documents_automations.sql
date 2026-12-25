-- =============================================================================
-- WORKFLOW 360 — Fases E, F y H
--   * Documentos privados (tabla + bucket de Storage con políticas).
--   * Automatizaciones: aviso de jornadas sin cerrar y de tareas que vencen.
--   * Envío de notificaciones push (marca pushed_at; lo envía el servidor web).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Documentos
-- -----------------------------------------------------------------------------
create table public.documents (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete restrict,
  employee_id  uuid,                       -- null = documento para toda la empresa
  title        text not null check (length(trim(title)) between 2 and 160),
  category     text not null default 'other'
                 check (category in ('payroll', 'contract', 'policy', 'certificate', 'other')),
  storage_path text not null unique,
  mime_type    text not null,
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by  uuid not null default auth.uid() references auth.users(id),
  created_at   timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  check (storage_path like company_id::text || '/%')
);
create index documents_company_idx on public.documents (company_id, created_at desc);
create index documents_employee_idx on public.documents (employee_id, created_at desc);

alter table public.documents enable row level security;

create policy documents_read on public.documents for select to authenticated using (
  (employee_id is null and public.is_company_member(company_id))
  or (employee_id is not null and (public.is_my_employee(employee_id) or public.can_manage_employee(employee_id))));
create policy documents_insert on public.documents for insert to authenticated with check (
  uploaded_by = auth.uid() and (
    public.has_company_role(company_id, array['admin'])
    or (employee_id is not null and public.can_manage_employee(employee_id))));
create policy documents_delete on public.documents for delete to authenticated
  using (public.has_company_role(company_id, array['admin']));

grant select, insert, delete on public.documents to authenticated;

create or replace function public.documents_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select e.user_id from public.employees e
    where e.company_id = new.company_id and e.status = 'active' and e.user_id <> new.uploaded_by
      and (new.employee_id is null or e.id = new.employee_id)
  loop
    perform public.notify_user(r.user_id, new.company_id, 'admin_change', 'Nuevo documento: ' || new.title,
      null, '/app/documentos', 'document:' || new.id || ':' || r.user_id);
  end loop;
  return new;
end $$;
create trigger documents_notify after insert on public.documents
  for each row execute function public.documents_notify();
create trigger documents_audit after insert or delete on public.documents
  for each row execute function public.audit_row_change();

-- Storage (solo si existe el esquema de Supabase Storage).
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('documents', 'documents', false, 10485760, array[
      'application/pdf', 'image/png', 'image/jpeg',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
    on conflict (id) do nothing;

    -- Leer: solo si la fila del documento es visible para el usuario (RLS de documents).
    execute $p$
      create policy documents_object_read on storage.objects for select to authenticated using (
        bucket_id = 'documents' and exists (select 1 from public.documents d where d.storage_path = name))
    $p$;
    -- Subir: admin o responsable de la empresa de la carpeta.
    execute $p$
      create policy documents_object_insert on storage.objects for insert to authenticated with check (
        bucket_id = 'documents'
        and public.has_company_role(((storage.foldername(name))[1])::uuid, array['admin', 'manager']))
    $p$;
    execute $p$
      create policy documents_object_delete on storage.objects for delete to authenticated using (
        bucket_id = 'documents'
        and public.has_company_role(((storage.foldername(name))[1])::uuid, array['admin']))
    $p$;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Ajustes de empresa usados por las automatizaciones
-- -----------------------------------------------------------------------------
create or replace function public.company_setting_int(p_company_id uuid, p_key text, p_default integer)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select (c.settings ->> p_key)::integer from public.companies c where c.id = p_company_id), p_default);
$$;

-- -----------------------------------------------------------------------------
-- 3. Automatizaciones
-- -----------------------------------------------------------------------------
-- Jornadas abiertas más horas de las configuradas (por defecto 12): aviso a la persona y a su responsable.
create or replace function public.notify_open_sessions()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select s.id, s.company_id, s.started_at, e.user_id, e.manager_id, p.full_name
    from public.work_sessions s
    join public.employees e on e.id = s.employee_id
    left join public.profiles p on p.id = e.user_id
    where s.ended_at is null
      and s.started_at < now() - make_interval(hours => public.company_setting_int(s.company_id, 'open_session_alert_hours', 12))
  loop
    perform public.notify_user(r.user_id, r.company_id, 'session_notice', '¿Sigues trabajando?',
      'Tu jornada lleva abierta desde hace muchas horas. Si olvidaste ficharla, ciérrala o pide una corrección.',
      '/app', 'open_session:' || r.id);
    if r.manager_id is not null then
      perform public.notify_user(m.user_id, r.company_id, 'session_notice', 'Jornada sin cerrar',
        coalesce(nullif(r.full_name, ''), 'Una persona de tu equipo') || ' tiene la jornada abierta desde hace muchas horas.',
        '/admin/control-horario', 'open_session:' || r.id || ':' || m.user_id)
      from public.employees m where m.id = r.manager_id and m.status = 'active';
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Tareas que vencen en la próxima hora: aviso una sola vez a la persona asignada.
create or replace function public.notify_due_tasks()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select t.id, t.company_id, t.title, e.user_id
    from public.tasks t
    join public.employees e on e.id = t.assignee_employee_id and e.status = 'active'
    where t.status in ('pending', 'in_progress')
      and not t.all_day
      and t.due_at between now() and now() + interval '60 minutes'
  loop
    perform public.notify_user(r.user_id, r.company_id, 'task_assigned', 'Tarea a punto de vencer: ' || r.title,
      null, '/app/agenda', 'task_due:' || r.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Limpieza: avisos leídos con más de 180 días. Los registros horarios NO se borran nunca aquí.
create or replace function public.purge_old_notifications()
returns integer language sql security definer set search_path = '' as $$
  with d as (
    delete from public.notifications where read_at is not null and created_at < now() - interval '180 days' returning 1)
  select count(*)::integer from d;
$$;

-- -----------------------------------------------------------------------------
-- 4. Push: el servidor web pide los avisos pendientes y los marca como enviados
-- -----------------------------------------------------------------------------
alter table public.notifications add column pushed_at timestamptz;
create index notifications_push_idx on public.notifications (created_at) where pushed_at is null;

create or replace function public.claim_push_batch(p_limit integer default 100)
returns table (notification_id uuid, user_id uuid, title text, body text, link text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with c as (
    select n.id from public.notifications n
    where n.pushed_at is null and n.created_at > now() - interval '1 hour'
    order by n.created_at
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  )
  update public.notifications n set pushed_at = now()
  from c where n.id = c.id
  returning n.id, n.user_id, n.title, n.body, n.link;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Privilegios
-- -----------------------------------------------------------------------------
revoke all on function public.documents_notify(), public.company_setting_int(uuid, text, integer),
  public.notify_open_sessions(), public.notify_due_tasks(), public.purge_old_notifications(),
  public.claim_push_batch(integer)
  from public, anon, authenticated;
grant execute on function public.notify_open_sessions(), public.notify_due_tasks(),
  public.purge_old_notifications(), public.claim_push_batch(integer) to service_role;

-- -----------------------------------------------------------------------------
-- 6. Programación (pg_cron, si está disponible)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('w360-open-sessions', '*/15 * * * *', 'select public.notify_open_sessions()');
    perform cron.schedule('w360-due-tasks', '*/5 * * * *', 'select public.notify_due_tasks()');
    perform cron.schedule('w360-purge-notifications', '30 3 * * *', 'select public.purge_old_notifications()');
  end if;
end $$;
