-- =============================================================================
-- WORKFLOW 360 — Esquema base (multiempresa, roles, registro horario, RLS)
-- =============================================================================
-- Principios:
--   * Todo dato de empresa lleva company_id y FKs compuestas que impiden mezclar
--     filas de empresas distintas.
--   * RLS activado en todas las tablas. El frontend nunca es la barrera de seguridad.
--   * El registro horario solo se escribe mediante funciones (RPC) que usan la hora
--     del servidor. No hay UPDATE/DELETE directos: cada cambio deja una revisión.
--   * Funciones auxiliares SECURITY DEFINER con search_path vacío.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Utilidades
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.forbid_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Los registros de % no pueden eliminarse', tg_table_name
    using errcode = '42501';
end $$;

-- -----------------------------------------------------------------------------
-- 1. Catálogo de roles
-- -----------------------------------------------------------------------------
create table public.roles (
  key         text primary key,
  label       text not null,
  level       smallint not null unique,
  description text not null
);

insert into public.roles (key, label, level, description) values
  ('superadmin', 'Superadministrador', 100, 'Control global de la plataforma'),
  ('admin',      'Administrador',       80, 'Gestión de las empresas autorizadas'),
  ('manager',    'Responsable',         50, 'Gestión del equipo asignado'),
  ('worker',     'Trabajador',          10, 'Acceso a su información y funciones personales');

-- -----------------------------------------------------------------------------
-- 2. Organizaciones (cuenta cliente SaaS) y empresas
-- -----------------------------------------------------------------------------
create table public.organizations (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) between 2 and 160),
  plan             text not null default 'custom'
                     check (plan in ('small', 'medium', 'large', 'custom')),
  max_employees    integer check (max_employees is null or max_employees > 0),
  max_storage_mb   integer check (max_storage_mb is null or max_storage_mb > 0),
  features         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.companies (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete restrict,
  name             text not null check (length(trim(name)) between 2 and 160),
  legal_name       text,
  tax_id           text,
  timezone         text not null default 'Europe/Madrid',
  locale           text not null default 'es-ES',
  logo_path        text,
  status           text not null default 'active' check (status in ('active', 'inactive')),
  settings         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index companies_organization_idx on public.companies (organization_id);

-- -----------------------------------------------------------------------------
-- 3. Perfiles (1:1 con auth.users) y superadministradores
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                       uuid primary key references auth.users(id) on delete cascade,
  full_name                text not null default '' check (length(full_name) <= 160),
  avatar_path              text,
  phone                    text,
  locale                   text not null default 'es-ES',
  theme                    text not null default 'system' check (theme in ('light', 'dark', 'system')),
  notification_preferences jsonb not null default
    '{"in_app": true, "push": false, "email": true}'::jsonb,
  onboarding_completed_at  timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 4. Departamentos y pertenencia a empresa (employees)
--    "employees" representa la pertenencia de una persona a una empresa con un rol.
-- -----------------------------------------------------------------------------
create table public.departments (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies(id) on delete restrict,
  name                text not null check (length(trim(name)) between 2 and 120),
  manager_employee_id uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (company_id, name),
  unique (id, company_id)
);

create table public.employees (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete restrict,
  user_id       uuid not null references auth.users(id) on delete restrict,
  role          text not null references public.roles(key) check (role <> 'superadmin'),
  department_id uuid,
  manager_id    uuid,
  job_title     text,
  status        text not null default 'active' check (status in ('active', 'inactive')),
  joined_at     date not null default current_date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, user_id),
  unique (id, company_id),
  foreign key (department_id, company_id) references public.departments (id, company_id),
  foreign key (manager_id, company_id) references public.employees (id, company_id),
  check (manager_id is null or manager_id <> id)
);
create index employees_user_idx on public.employees (user_id) where status = 'active';
create index employees_company_idx on public.employees (company_id, status);
create index employees_manager_idx on public.employees (manager_id);
create index employees_department_idx on public.employees (department_id);

alter table public.departments
  add foreign key (manager_employee_id, company_id) references public.employees (id, company_id);

-- -----------------------------------------------------------------------------
-- 5. Funciones de autorización (usadas por las políticas RLS)
-- -----------------------------------------------------------------------------
create or replace function public.is_superadmin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

-- ¿Tiene el usuario actual alguno de estos roles activos en la empresa?
create or replace function public.has_company_role(p_company_id uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_superadmin() or exists (
    select 1 from public.employees e
    join public.companies c on c.id = e.company_id
    where e.company_id = p_company_id
      and e.user_id = auth.uid()
      and e.status = 'active'
      and c.status = 'active'
      and e.role = any (p_roles)
  );
$$;

create or replace function public.is_company_member(p_company_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_company_role(p_company_id, array['admin', 'manager', 'worker']);
$$;

create or replace function public.my_employee_id(p_company_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select e.id from public.employees e
  where e.company_id = p_company_id and e.user_id = auth.uid() and e.status = 'active';
$$;

-- ¿Puede el usuario actual gestionar a este trabajador?
--   superadmin, admin de su empresa, su responsable directo o el responsable de su departamento.
create or replace function public.can_manage_employee(p_employee_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.employees t
    where t.id = p_employee_id
      and (
        public.has_company_role(t.company_id, array['admin'])
        or (
          public.has_company_role(t.company_id, array['manager'])
          and (
            t.manager_id = public.my_employee_id(t.company_id)
            or exists (
              select 1 from public.departments d
              where d.id = t.department_id
                and d.manager_employee_id = public.my_employee_id(t.company_id)
            )
          )
        )
      )
  );
$$;

-- ¿Es este trabajador el usuario actual?
create or replace function public.is_my_employee(p_employee_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.employees e
    where e.id = p_employee_id and e.user_id = auth.uid()
  );
$$;

-- -----------------------------------------------------------------------------
-- 6. Auditoría (solo inserción)
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id    uuid references auth.users(id) on delete set null,
  company_id  uuid references public.companies(id) on delete set null,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  metadata    jsonb not null default '{}'::jsonb
);
create index audit_logs_company_idx on public.audit_logs (company_id, occurred_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, occurred_at desc);

create or replace function public.log_audit(
  p_action text, p_entity_type text, p_entity_id text,
  p_company_id uuid default null, p_metadata jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, company_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), p_company_id, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end $$;

-- -----------------------------------------------------------------------------
-- 7. Ubicaciones de trabajo (solo cuando el trabajador las registra)
-- -----------------------------------------------------------------------------
create table public.work_locations (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete restrict,
  employee_id   uuid not null,
  label         text not null check (length(trim(label)) between 1 and 160),
  address       text,
  latitude      double precision check (latitude between -90 and 90),
  longitude     double precision check (longitude between -180 and 180),
  accuracy_m    real check (accuracy_m is null or accuracy_m >= 0),
  source        text not null check (source in ('manual', 'map_pick', 'device_gps')),
  consent_given boolean not null default false,
  notes         text check (notes is null or length(notes) <= 2000),
  captured_at   timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  unique (id, company_id),
  check ((latitude is null) = (longitude is null)),
  -- La geolocalización del dispositivo exige consentimiento explícito en el momento.
  check (source <> 'device_gps' or consent_given)
);
create index work_locations_employee_idx on public.work_locations (employee_id, captured_at desc);

-- -----------------------------------------------------------------------------
-- 8. Registro horario
-- -----------------------------------------------------------------------------
create table public.work_sessions (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies(id) on delete restrict,
  employee_id       uuid not null,
  started_at        timestamptz not null,
  ended_at          timestamptz,
  start_location_id uuid,
  end_location_id   uuid,
  source            text not null default 'app' check (source in ('app', 'correction', 'qr')),
  client_request_id uuid unique,          -- idempotencia ante reintentos sin conexión
  created_by        uuid references auth.users(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (start_location_id, company_id) references public.work_locations (id, company_id),
  foreign key (end_location_id, company_id) references public.work_locations (id, company_id),
  unique (id, company_id),
  check (ended_at is null or ended_at > started_at)
);
-- Solo una jornada abierta por trabajador y empresa.
create unique index work_sessions_one_open_idx
  on public.work_sessions (employee_id) where ended_at is null;
create index work_sessions_employee_idx on public.work_sessions (employee_id, started_at desc);
create index work_sessions_company_idx on public.work_sessions (company_id, started_at desc);

create table public.work_breaks (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null,
  session_id        uuid not null,
  started_at        timestamptz not null,
  ended_at          timestamptz,
  kind              text not null default 'break' check (kind in ('break', 'meal', 'other')),
  client_request_id uuid unique,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (session_id, company_id) references public.work_sessions (id, company_id),
  check (ended_at is null or ended_at > started_at)
);
create unique index work_breaks_one_open_idx on public.work_breaks (session_id) where ended_at is null;
create index work_breaks_session_idx on public.work_breaks (session_id);

-- Historial inmutable de cualquier cambio sobre jornadas y pausas.
create table public.work_session_revisions (
  id                    bigint generated always as identity primary key,
  company_id            uuid not null references public.companies(id),
  session_id            uuid not null references public.work_sessions(id),
  entity                text not null check (entity in ('session', 'break')),
  entity_id             uuid not null,
  change_type           text not null check (change_type in ('insert', 'update')),
  before                jsonb,
  after                 jsonb not null,
  reason                text,
  correction_request_id uuid,
  changed_by            uuid references auth.users(id),
  changed_at            timestamptz not null default now()
);
create index work_session_revisions_session_idx on public.work_session_revisions (session_id, changed_at);

create or replace function public.record_work_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_session_id uuid;
  v_reason text := nullif(current_setting('workflow.change_reason', true), '');
  v_request uuid := nullif(current_setting('workflow.correction_request_id', true), '')::uuid;
begin
  if tg_table_name = 'work_sessions' then
    v_session_id := new.id;
  else
    v_session_id := new.session_id;
  end if;

  insert into public.work_session_revisions
    (company_id, session_id, entity, entity_id, change_type, before, after, reason,
     correction_request_id, changed_by)
  values
    (new.company_id, v_session_id,
     case when tg_table_name = 'work_sessions' then 'session' else 'break' end,
     new.id, lower(tg_op),
     case when tg_op = 'UPDATE' then to_jsonb(old) end,
     to_jsonb(new), v_reason, v_request, auth.uid());
  return new;
end $$;

create trigger work_sessions_revision after insert or update on public.work_sessions
  for each row execute function public.record_work_revision();
create trigger work_breaks_revision after insert or update on public.work_breaks
  for each row execute function public.record_work_revision();

-- Los registros horarios deben conservarse (art. 34.9 ET: 4 años). Nunca se borran.
create trigger work_sessions_no_delete before delete on public.work_sessions
  for each row execute function public.forbid_delete();
create trigger work_breaks_no_delete before delete on public.work_breaks
  for each row execute function public.forbid_delete();
create trigger work_session_revisions_no_change before update or delete on public.work_session_revisions
  for each row execute function public.forbid_delete();
create trigger audit_logs_no_change before update or delete on public.audit_logs
  for each row execute function public.forbid_delete();

-- Duraciones calculadas (respeta RLS de quien consulta).
create view public.work_session_totals with (security_invoker = true) as
select
  s.id as session_id,
  s.company_id,
  s.employee_id,
  s.started_at,
  s.ended_at,
  extract(epoch from (coalesce(s.ended_at, now()) - s.started_at))::bigint as gross_seconds,
  coalesce((
    select sum(extract(epoch from (coalesce(b.ended_at, now()) - b.started_at)))::bigint
    from public.work_breaks b where b.session_id = s.id
  ), 0) as break_seconds,
  extract(epoch from (coalesce(s.ended_at, now()) - s.started_at))::bigint - coalesce((
    select sum(extract(epoch from (coalesce(b.ended_at, now()) - b.started_at)))::bigint
    from public.work_breaks b where b.session_id = s.id
  ), 0) as effective_seconds
from public.work_sessions s;

-- -----------------------------------------------------------------------------
-- 9. Solicitudes de corrección de jornada
-- -----------------------------------------------------------------------------
create table public.correction_requests (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies(id),
  employee_id          uuid not null,
  session_id           uuid,
  requested_started_at timestamptz not null,
  requested_ended_at   timestamptz not null,
  reason               text not null check (length(trim(reason)) between 5 and 2000),
  status               text not null default 'pending'
                         check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by          uuid references auth.users(id),
  reviewed_at          timestamptz,
  review_comment       text check (review_comment is null or length(review_comment) <= 2000),
  created_by           uuid not null default auth.uid() references auth.users(id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (session_id, company_id) references public.work_sessions (id, company_id),
  check (requested_ended_at > requested_started_at),
  check (requested_ended_at <= created_at + interval '1 minute')
);
create index correction_requests_company_idx on public.correction_requests (company_id, status, created_at desc);
create index correction_requests_employee_idx on public.correction_requests (employee_id, created_at desc);

alter table public.work_session_revisions
  add foreign key (correction_request_id) references public.correction_requests(id);

-- -----------------------------------------------------------------------------
-- 10. Tareas y recordatorios
-- -----------------------------------------------------------------------------
create table public.tasks (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies(id),
  title                text not null check (length(trim(title)) between 1 and 200),
  description          text check (description is null or length(description) <= 5000),
  priority             text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status               text not null default 'pending'
                         check (status in ('pending', 'in_progress', 'done', 'cancelled')),
  starts_at            timestamptz,
  due_at               timestamptz,
  all_day              boolean not null default false,
  assignee_employee_id uuid not null,
  location_id          uuid,
  created_by           uuid not null default auth.uid() references auth.users(id),
  completed_at         timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (assignee_employee_id, company_id) references public.employees (id, company_id),
  foreign key (location_id, company_id) references public.work_locations (id, company_id),
  check (due_at is null or starts_at is null or due_at >= starts_at)
);
create index tasks_assignee_idx on public.tasks (assignee_employee_id, status, due_at);
create index tasks_company_idx on public.tasks (company_id, status, due_at);

create table public.reminders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id  uuid references public.companies(id),
  task_id     uuid references public.tasks(id) on delete set null,
  title       text not null check (length(trim(title)) between 1 and 200),
  notes       text check (notes is null or length(notes) <= 2000),
  remind_at   timestamptz not null,
  recurrence  text not null default 'none' check (recurrence in ('none', 'daily', 'weekly', 'monthly')),
  timezone    text not null default 'Europe/Madrid',
  enabled     boolean not null default true,
  next_run_at timestamptz,
  last_sent_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index reminders_due_idx on public.reminders (next_run_at) where enabled;
create index reminders_user_idx on public.reminders (user_id, remind_at);

create or replace function public.reminders_set_next_run()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.remind_at is distinct from old.remind_at
     or new.recurrence is distinct from old.recurrence then
    new.next_run_at := new.remind_at;
  end if;
  return new;
end $$;
create trigger reminders_next_run before insert or update on public.reminders
  for each row execute function public.reminders_set_next_run();

-- -----------------------------------------------------------------------------
-- 11. Notificaciones y suscripciones push
-- -----------------------------------------------------------------------------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  company_id uuid references public.companies(id),
  type       text not null check (type in (
               'task_assigned', 'reminder', 'schedule_change', 'session_notice',
               'request_pending', 'request_resolved', 'admin_change', 'incident', 'announcement')),
  title      text not null,
  body       text,
  link       text check (link is null or link like '/%'),   -- solo rutas internas
  dedupe_key text,
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint   text not null unique check (endpoint like 'https://%'),
  p256dh     text not null,
  auth_key   text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create or replace function public.notify_user(
  p_user_id uuid, p_company_id uuid, p_type text, p_title text,
  p_body text default null, p_link text default null, p_dedupe_key text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, company_id, type, title, body, link, dedupe_key)
  values (p_user_id, p_company_id, p_type, p_title, p_body, p_link, p_dedupe_key)
  on conflict (user_id, dedupe_key) do nothing;
end $$;

-- -----------------------------------------------------------------------------
-- 12. Invitaciones (token aleatorio; solo se guarda su hash)
-- -----------------------------------------------------------------------------
create table public.invitations (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id),
  email         text not null check (email = lower(trim(email)) and email like '%_@_%'),
  role          text not null references public.roles(key) check (role <> 'superadmin'),
  department_id uuid,
  manager_id    uuid,
  token_hash    text not null unique,
  expires_at    timestamptz not null,
  invited_by    uuid not null references auth.users(id),
  accepted_at   timestamptz,
  accepted_by   uuid references auth.users(id),
  revoked_at    timestamptz,
  created_at    timestamptz not null default now(),
  foreign key (department_id, company_id) references public.departments (id, company_id),
  foreign key (manager_id, company_id) references public.employees (id, company_id),
  check (expires_at > created_at)
);
create unique index invitations_one_pending_idx on public.invitations (company_id, email)
  where accepted_at is null and revoked_at is null;

-- -----------------------------------------------------------------------------
-- 13. Triggers updated_at y alta de perfil
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['organizations', 'companies', 'profiles', 'departments', 'employees',
    'work_locations', 'work_sessions', 'work_breaks', 'correction_requests', 'tasks', 'reminders']
  loop
    execute format('create trigger %I_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(left(new.raw_user_meta_data ->> 'full_name', 160), ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Notificar al asignar una tarea a otra persona.
create or replace function public.tasks_notify_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if tg_op = 'INSERT' or new.assignee_employee_id is distinct from old.assignee_employee_id then
    select user_id into v_user from public.employees where id = new.assignee_employee_id;
    if v_user is not null and v_user is distinct from auth.uid() then
      perform public.notify_user(v_user, new.company_id, 'task_assigned',
        'Nueva tarea asignada', new.title, '/app/agenda',
        'task_assigned:' || new.id || ':' || new.assignee_employee_id);
    end if;
  end if;
  return new;
end $$;
create trigger tasks_assignment_notify after insert or update on public.tasks
  for each row execute function public.tasks_notify_assignment();

-- Quien solo es asignatario puede cambiar el estado, no el contenido de la tarea.
create or replace function public.tasks_guard_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_superadmin()
     or old.created_by = auth.uid()
     or public.can_manage_employee(old.assignee_employee_id) then
    return new;
  end if;
  if (new.title, new.description, new.priority, new.starts_at, new.due_at, new.all_day,
      new.assignee_employee_id, new.location_id, new.company_id, new.created_by)
     is distinct from
     (old.title, old.description, old.priority, old.starts_at, old.due_at, old.all_day,
      old.assignee_employee_id, old.location_id, old.company_id, old.created_by) then
    raise exception 'Solo puedes cambiar el estado de esta tarea' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tasks_guard before update on public.tasks
  for each row execute function public.tasks_guard_update();

create or replace function public.tasks_set_completed_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end $$;
create trigger tasks_completed_at before insert or update on public.tasks
  for each row execute function public.tasks_set_completed_at();

-- =============================================================================
-- 14. RPC de registro horario (hora del servidor, idempotentes)
-- =============================================================================
create or replace function public.clock_in(
  p_company_id uuid, p_location_id uuid default null, p_client_request_id uuid default null
) returns public.work_sessions
language plpgsql security definer set search_path = '' as $$
declare
  v_employee uuid := public.my_employee_id(p_company_id);
  v_session public.work_sessions;
begin
  if v_employee is null or not public.is_company_member(p_company_id) then
    raise exception 'No perteneces a esta empresa o tu cuenta está desactivada' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select * into v_session from public.work_sessions where client_request_id = p_client_request_id;
    if found then
      if v_session.employee_id <> v_employee then
        raise exception 'Identificador de petición no válido' using errcode = '42501';
      end if;
      return v_session;
    end if;
  end if;

  if exists (select 1 from public.work_sessions where employee_id = v_employee and ended_at is null) then
    raise exception 'Ya tienes una jornada iniciada' using errcode = 'P0001';
  end if;

  if p_location_id is not null and not exists (
    select 1 from public.work_locations where id = p_location_id and employee_id = v_employee
  ) then
    raise exception 'Ubicación no válida' using errcode = '42501';
  end if;

  perform set_config('workflow.change_reason', 'clock_in', true);
  insert into public.work_sessions (company_id, employee_id, started_at, start_location_id,
                                    client_request_id, created_by)
  values (p_company_id, v_employee, now(), p_location_id, p_client_request_id, auth.uid())
  returning * into v_session;
  return v_session;
end $$;

create or replace function public.clock_out(
  p_session_id uuid, p_location_id uuid default null
) returns public.work_sessions
language plpgsql security definer set search_path = '' as $$
declare v_session public.work_sessions;
begin
  select * into v_session from public.work_sessions where id = p_session_id for update;
  if not found or not public.is_my_employee(v_session.employee_id) then
    raise exception 'Jornada no encontrada' using errcode = '42501';
  end if;
  if v_session.ended_at is not null then
    return v_session;  -- idempotente: ya estaba cerrada
  end if;
  if p_location_id is not null and not exists (
    select 1 from public.work_locations where id = p_location_id and employee_id = v_session.employee_id
  ) then
    raise exception 'Ubicación no válida' using errcode = '42501';
  end if;

  perform set_config('workflow.change_reason', 'clock_out', true);
  update public.work_breaks set ended_at = now()
    where session_id = p_session_id and ended_at is null;
  update public.work_sessions
    set ended_at = now(), end_location_id = p_location_id
    where id = p_session_id
    returning * into v_session;
  return v_session;
end $$;

create or replace function public.start_break(
  p_session_id uuid, p_kind text default 'break', p_client_request_id uuid default null
) returns public.work_breaks
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.work_sessions;
  v_break public.work_breaks;
begin
  if p_client_request_id is not null then
    select * into v_break from public.work_breaks where client_request_id = p_client_request_id;
    if found then return v_break; end if;
  end if;
  select * into v_session from public.work_sessions where id = p_session_id for update;
  if not found or not public.is_my_employee(v_session.employee_id) then
    raise exception 'Jornada no encontrada' using errcode = '42501';
  end if;
  if v_session.ended_at is not null then
    raise exception 'La jornada ya está finalizada' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.work_breaks where session_id = p_session_id and ended_at is null) then
    raise exception 'Ya hay una pausa en curso' using errcode = 'P0001';
  end if;
  perform set_config('workflow.change_reason', 'break_start', true);
  insert into public.work_breaks (company_id, session_id, started_at, kind, client_request_id)
  values (v_session.company_id, p_session_id, now(), coalesce(p_kind, 'break'), p_client_request_id)
  returning * into v_break;
  return v_break;
end $$;

create or replace function public.end_break(p_session_id uuid)
returns public.work_breaks
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.work_sessions;
  v_break public.work_breaks;
begin
  select * into v_session from public.work_sessions where id = p_session_id;
  if not found or not public.is_my_employee(v_session.employee_id) then
    raise exception 'Jornada no encontrada' using errcode = '42501';
  end if;
  perform set_config('workflow.change_reason', 'break_end', true);
  update public.work_breaks set ended_at = now()
    where session_id = p_session_id and ended_at is null
    returning * into v_break;
  if not found then
    raise exception 'No hay ninguna pausa en curso' using errcode = 'P0001';
  end if;
  return v_break;
end $$;

-- Revisión de una solicitud de corrección por un responsable o administrador.
create or replace function public.review_correction(
  p_request_id uuid, p_approve boolean, p_comment text default null
) returns public.correction_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.correction_requests;
  v_session_id uuid;
  v_user uuid;
begin
  select * into v_req from public.correction_requests where id = p_request_id for update;
  if not found or not public.can_manage_employee(v_req.employee_id) then
    raise exception 'Solicitud no encontrada' using errcode = '42501';
  end if;
  if public.is_my_employee(v_req.employee_id) and not public.is_superadmin() then
    raise exception 'No puedes aprobar tus propias solicitudes' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'La solicitud ya fue resuelta' using errcode = 'P0001';
  end if;

  if p_approve then
    perform set_config('workflow.change_reason', 'correction: ' || v_req.reason, true);
    perform set_config('workflow.correction_request_id', v_req.id::text, true);
    if v_req.session_id is null then
      insert into public.work_sessions (company_id, employee_id, started_at, ended_at, source, created_by)
      values (v_req.company_id, v_req.employee_id, v_req.requested_started_at,
              v_req.requested_ended_at, 'correction', auth.uid())
      returning id into v_session_id;
    else
      update public.work_sessions
        set started_at = v_req.requested_started_at, ended_at = v_req.requested_ended_at
        where id = v_req.session_id;
      v_session_id := v_req.session_id;
    end if;
  end if;

  update public.correction_requests
    set status = case when p_approve then 'approved' else 'rejected' end,
        reviewed_by = auth.uid(), reviewed_at = now(), review_comment = p_comment,
        session_id = coalesce(session_id, v_session_id)
    where id = p_request_id
    returning * into v_req;

  perform public.log_audit(
    case when p_approve then 'correction.approved' else 'correction.rejected' end,
    'correction_request', v_req.id::text, v_req.company_id,
    jsonb_build_object('employee_id', v_req.employee_id, 'session_id', v_req.session_id));

  select user_id into v_user from public.employees where id = v_req.employee_id;
  perform public.notify_user(v_user, v_req.company_id, 'request_resolved',
    case when p_approve then 'Corrección aprobada' else 'Corrección rechazada' end,
    p_comment, '/app/jornada', 'correction:' || v_req.id);
  return v_req;
end $$;

-- =============================================================================
-- 15. RPC de invitaciones
-- =============================================================================
create or replace function public.create_invitation(
  p_company_id uuid, p_email text, p_role text,
  p_department_id uuid default null, p_manager_id uuid default null,
  p_valid_days integer default 7
) returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id uuid;
  v_expires timestamptz := now() + make_interval(days => least(greatest(p_valid_days, 1), 30));
  v_limit integer;
  v_count integer;
begin
  if not public.has_company_role(p_company_id, array['admin']) then
    raise exception 'No tienes permiso para invitar en esta empresa' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'manager', 'worker') then
    raise exception 'Rol no válido' using errcode = '22023';
  end if;

  select o.max_employees into v_limit
    from public.companies c join public.organizations o on o.id = c.organization_id
    where c.id = p_company_id;
  if v_limit is not null then
    select count(*) into v_count from public.employees e
      join public.companies c on c.id = e.company_id
      where c.organization_id = (select organization_id from public.companies where id = p_company_id)
        and e.status = 'active';
    if v_count >= v_limit then
      raise exception 'Se ha alcanzado el límite de trabajadores del plan' using errcode = 'P0001';
    end if;
  end if;

  insert into public.invitations (company_id, email, role, department_id, manager_id,
                                  token_hash, expires_at, invited_by)
  values (p_company_id, lower(trim(p_email)), p_role, p_department_id, p_manager_id,
          encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_expires, auth.uid())
  returning id into v_id;

  perform public.log_audit('invitation.created', 'invitation', v_id::text, p_company_id,
    jsonb_build_object('role', p_role));
  return query select v_id, v_token, v_expires;
end $$;

create or replace function public.accept_invitation(p_token text)
returns public.employees
language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.invitations;
  v_email text;
  v_emp public.employees;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión' using errcode = '42501';
  end if;
  select * into v_inv from public.invitations
    where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    for update;
  if not found or v_inv.revoked_at is not null or v_inv.accepted_at is not null
     or v_inv.expires_at < now() then
    raise exception 'La invitación no es válida o ha caducado' using errcode = 'P0001';
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is distinct from v_inv.email then
    raise exception 'Esta invitación pertenece a otra dirección de correo' using errcode = '42501';
  end if;

  insert into public.employees (company_id, user_id, role, department_id, manager_id)
  values (v_inv.company_id, auth.uid(), v_inv.role, v_inv.department_id, v_inv.manager_id)
  on conflict (company_id, user_id) do update
    set status = 'active', role = excluded.role,
        department_id = excluded.department_id, manager_id = excluded.manager_id
  returning * into v_emp;

  update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = v_inv.id;
  perform public.log_audit('invitation.accepted', 'invitation', v_inv.id::text, v_inv.company_id);
  return v_emp;
end $$;

-- =============================================================================
-- 16. Row Level Security
-- =============================================================================
alter table public.roles                  enable row level security;
alter table public.organizations          enable row level security;
alter table public.companies              enable row level security;
alter table public.profiles               enable row level security;
alter table public.platform_admins        enable row level security;
alter table public.departments            enable row level security;
alter table public.employees              enable row level security;
alter table public.audit_logs             enable row level security;
alter table public.work_locations         enable row level security;
alter table public.work_sessions          enable row level security;
alter table public.work_breaks            enable row level security;
alter table public.work_session_revisions enable row level security;
alter table public.correction_requests    enable row level security;
alter table public.tasks                  enable row level security;
alter table public.reminders              enable row level security;
alter table public.notifications          enable row level security;
alter table public.push_subscriptions     enable row level security;
alter table public.invitations            enable row level security;

-- Catálogo
create policy roles_read on public.roles for select to authenticated using (true);

-- Organizaciones
create policy organizations_read on public.organizations for select to authenticated using (
  public.is_superadmin() or exists (
    select 1 from public.companies c where c.organization_id = organizations.id
      and public.has_company_role(c.id, array['admin'])));
create policy organizations_write on public.organizations for all to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());

-- Empresas
create policy companies_read on public.companies for select to authenticated
  using (public.is_company_member(id));
create policy companies_insert on public.companies for insert to authenticated
  with check (public.is_superadmin());
create policy companies_update on public.companies for update to authenticated
  using (public.has_company_role(id, array['admin']))
  with check (public.has_company_role(id, array['admin']));

-- Perfiles: el propio, o quien gestiona a la persona en alguna empresa.
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid() or public.is_superadmin() or exists (
    select 1 from public.employees e where e.user_id = profiles.id
      and public.can_manage_employee(e.id)));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy platform_admins_read on public.platform_admins for select to authenticated
  using (user_id = auth.uid());

-- Departamentos
create policy departments_read on public.departments for select to authenticated
  using (public.is_company_member(company_id));
create policy departments_write on public.departments for all to authenticated
  using (public.has_company_role(company_id, array['admin']))
  with check (public.has_company_role(company_id, array['admin']));

-- Pertenencias
create policy employees_read on public.employees for select to authenticated using (
  user_id = auth.uid() or public.can_manage_employee(id));
create policy employees_insert on public.employees for insert to authenticated
  with check (public.has_company_role(company_id, array['admin']));
create policy employees_update on public.employees for update to authenticated
  using (public.has_company_role(company_id, array['admin']))
  with check (public.has_company_role(company_id, array['admin']));

-- Auditoría: lectura para administradores de la empresa.
create policy audit_logs_read on public.audit_logs for select to authenticated using (
  public.is_superadmin()
  or (company_id is not null and public.has_company_role(company_id, array['admin'])));

-- Ubicaciones
create policy work_locations_read on public.work_locations for select to authenticated using (
  public.is_my_employee(employee_id) or public.can_manage_employee(employee_id));
create policy work_locations_insert on public.work_locations for insert to authenticated
  with check (public.is_my_employee(employee_id) and public.is_company_member(company_id));
create policy work_locations_update on public.work_locations for update to authenticated
  using (public.is_my_employee(employee_id)) with check (public.is_my_employee(employee_id));
create policy work_locations_delete on public.work_locations for delete to authenticated
  using (public.is_my_employee(employee_id));

-- Registro horario: solo lectura vía RLS; escrituras exclusivamente por RPC.
create policy work_sessions_read on public.work_sessions for select to authenticated using (
  public.is_my_employee(employee_id) or public.can_manage_employee(employee_id));
create policy work_breaks_read on public.work_breaks for select to authenticated using (
  exists (select 1 from public.work_sessions s where s.id = work_breaks.session_id
    and (public.is_my_employee(s.employee_id) or public.can_manage_employee(s.employee_id))));
create policy work_session_revisions_read on public.work_session_revisions for select to authenticated using (
  exists (select 1 from public.work_sessions s where s.id = work_session_revisions.session_id
    and (public.is_my_employee(s.employee_id) or public.can_manage_employee(s.employee_id))));

-- Correcciones
create policy correction_requests_read on public.correction_requests for select to authenticated using (
  public.is_my_employee(employee_id) or public.can_manage_employee(employee_id));
create policy correction_requests_insert on public.correction_requests for insert to authenticated
  with check (public.is_my_employee(employee_id) and public.is_company_member(company_id)
              and status = 'pending' and reviewed_by is null and created_by = auth.uid());
-- El trabajador solo puede cancelar su solicitud pendiente.
create policy correction_requests_cancel on public.correction_requests for update to authenticated
  using (public.is_my_employee(employee_id) and status = 'pending')
  with check (public.is_my_employee(employee_id) and status = 'cancelled' and reviewed_by is null);

-- Tareas
create policy tasks_read on public.tasks for select to authenticated using (
  created_by = auth.uid() or public.is_my_employee(assignee_employee_id)
  or public.can_manage_employee(assignee_employee_id));
create policy tasks_insert on public.tasks for insert to authenticated with check (
  created_by = auth.uid() and public.is_company_member(company_id)
  and (public.is_my_employee(assignee_employee_id) or public.can_manage_employee(assignee_employee_id)));
create policy tasks_update on public.tasks for update to authenticated
  using (created_by = auth.uid() or public.is_my_employee(assignee_employee_id)
         or public.can_manage_employee(assignee_employee_id))
  with check (public.is_my_employee(assignee_employee_id) or public.can_manage_employee(assignee_employee_id)
              or created_by = auth.uid());
create policy tasks_delete on public.tasks for delete to authenticated using (
  (created_by = auth.uid() and public.is_company_member(company_id))
  or public.has_company_role(company_id, array['admin']));

-- Recordatorios: estrictamente personales.
create policy reminders_own on public.reminders for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (company_id is null or public.is_company_member(company_id)));

-- Notificaciones: lectura y marcado como leídas por su destinatario.
create policy notifications_read on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Invitaciones: gestión por administradores (creación vía RPC).
create policy invitations_read on public.invitations for select to authenticated
  using (public.has_company_role(company_id, array['admin']));
create policy invitations_revoke on public.invitations for update to authenticated
  using (public.has_company_role(company_id, array['admin']))
  with check (public.has_company_role(company_id, array['admin']));

-- =============================================================================
-- 17. Privilegios explícitos (no depender de los valores por defecto)
-- =============================================================================
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on public.roles, public.organizations, public.companies, public.platform_admins,
  public.audit_logs, public.work_sessions, public.work_breaks, public.work_session_revisions,
  public.work_session_totals, public.invitations
  to authenticated;
grant insert, update on public.organizations, public.companies to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.departments to authenticated;
grant select, insert, update on public.employees to authenticated;
grant select, insert, update, delete on public.work_locations, public.tasks, public.reminders,
  public.push_subscriptions to authenticated;
grant select, insert on public.correction_requests to authenticated;
grant update (status) on public.correction_requests to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant update (revoked_at) on public.invitations to authenticated;

-- Funciones que las políticas y la app pueden invocar.
grant execute on function
  public.is_superadmin(), public.has_company_role(uuid, text[]), public.is_company_member(uuid),
  public.my_employee_id(uuid), public.can_manage_employee(uuid), public.is_my_employee(uuid),
  public.clock_in(uuid, uuid, uuid), public.clock_out(uuid, uuid),
  public.start_break(uuid, text, uuid), public.end_break(uuid),
  public.review_correction(uuid, boolean, text),
  public.create_invitation(uuid, text, text, uuid, uuid, integer),
  public.accept_invitation(text)
  to authenticated;
