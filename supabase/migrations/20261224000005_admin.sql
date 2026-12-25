-- =============================================================================
-- WORKFLOW 360 — Fase D: panel de administración
--   * Auditoría automática de cambios en empresas, departamentos y personas.
--   * Columnas editables limitadas y reglas de seguridad (último administrador).
--   * Comunicados internos.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Auditoría automática (qué columnas cambiaron, antes y después)
-- -----------------------------------------------------------------------------
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb := '{}'::jsonb;
  k text;
  v_company uuid;
begin
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k not in ('updated_at') and (v_new -> k) is distinct from (v_old -> k) then
        v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('from', v_old -> k, 'to', v_new -> k));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then return new; end if;
  end if;

  v_company := case tg_table_name
    when 'companies' then (v_row ->> 'id')::uuid
    when 'organizations' then null
    else (v_row ->> 'company_id')::uuid
  end;

  perform public.log_audit(
    tg_table_name || '.' || lower(tg_op), tg_table_name, v_row ->> 'id', v_company,
    case when tg_op = 'UPDATE' then jsonb_build_object('changes', v_changes)
         when tg_op = 'INSERT' then jsonb_build_object('created', v_new - 'settings' - 'features')
         else jsonb_build_object('deleted', v_old) end);
  return coalesce(new, old);
end $$;

create trigger companies_audit after insert or update on public.companies
  for each row execute function public.audit_row_change();
create trigger organizations_audit after insert or update on public.organizations
  for each row execute function public.audit_row_change();
create trigger departments_audit after insert or update or delete on public.departments
  for each row execute function public.audit_row_change();
create trigger employees_audit after update on public.employees
  for each row execute function public.audit_row_change();

-- -----------------------------------------------------------------------------
-- 2. Personas: columnas editables y regla del último administrador
-- -----------------------------------------------------------------------------
revoke update on public.employees from authenticated;
grant update (role, department_id, manager_id, job_title, status) on public.employees to authenticated;

create or replace function public.employees_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (old.role = 'admin' and old.status = 'active')
     and (new.role <> 'admin' or new.status <> 'active')
     and not exists (
       select 1 from public.employees e
       where e.company_id = old.company_id and e.id <> old.id and e.role = 'admin' and e.status = 'active')
  then
    raise exception 'La empresa debe tener al menos un administrador activo' using errcode = 'P0001';
  end if;
  if new.manager_id = new.id then
    raise exception 'Una persona no puede ser su propio responsable' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger employees_guard before update on public.employees
  for each row execute function public.employees_guard();

-- -----------------------------------------------------------------------------
-- 3. Empresas: columnas editables; el estado solo lo cambia el superadministrador
-- -----------------------------------------------------------------------------
revoke update on public.companies from authenticated;
grant update (name, legal_name, tax_id, timezone, locale, logo_path, settings, status) on public.companies to authenticated;

create or replace function public.companies_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status and not public.is_superadmin() then
    raise exception 'Solo el superadministrador puede activar o desactivar empresas' using errcode = '42501';
  end if;
  begin
    perform now() at time zone new.timezone;
  exception when others then
    raise exception 'Zona horaria no válida' using errcode = '22023';
  end;
  return new;
end $$;
create trigger companies_guard before insert or update on public.companies
  for each row execute function public.companies_guard();

-- -----------------------------------------------------------------------------
-- 4. Comunicados: un aviso a toda la empresa (admin) o a su equipo (responsable)
-- -----------------------------------------------------------------------------
create or replace function public.send_announcement(
  p_company_id uuid, p_title text, p_body text default null, p_role text default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer := 0;
  v_id uuid := gen_random_uuid();
  r record;
begin
  if not public.has_company_role(p_company_id, array['admin', 'manager']) then
    raise exception 'No tienes permiso para enviar comunicados' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 3 and 160 then
    raise exception 'El título debe tener entre 3 y 160 caracteres' using errcode = '22023';
  end if;
  if p_body is not null and length(p_body) > 2000 then
    raise exception 'El mensaje no puede superar 2000 caracteres' using errcode = '22023';
  end if;
  if p_role is not null and p_role not in ('admin', 'manager', 'worker') then
    raise exception 'Rol no válido' using errcode = '22023';
  end if;

  for r in
    select e.user_id from public.employees e
    where e.company_id = p_company_id and e.status = 'active'
      and e.user_id <> auth.uid()
      and (p_role is null or e.role = p_role)
      and (public.has_company_role(p_company_id, array['admin']) or public.can_manage_employee(e.id))
  loop
    perform public.notify_user(r.user_id, p_company_id, 'announcement', trim(p_title), nullif(trim(p_body), ''),
      '/app/alertas', 'announcement:' || v_id || ':' || r.user_id);
    v_count := v_count + 1;
  end loop;

  perform public.log_audit('announcement.sent', 'announcement', v_id::text, p_company_id,
    jsonb_build_object('title', trim(p_title), 'recipients', v_count, 'role', p_role));
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Privilegios
-- -----------------------------------------------------------------------------
revoke all on function public.audit_row_change(), public.employees_guard(), public.companies_guard()
  from public, anon, authenticated;
revoke all on function public.send_announcement(uuid, text, text, text) from public, anon;
grant execute on function public.send_announcement(uuid, text, text, text) to authenticated;
