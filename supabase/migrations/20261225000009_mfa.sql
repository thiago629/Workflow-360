-- =============================================================================
-- WORKFLOW 360 — Doble factor (TOTP)
-- Si una persona tiene un segundo factor verificado, sus permisos de ADMINISTRADOR
-- (y de superadministrador) solo valen con una sesión verificada (aal2).
-- Así, robar solo la contraseña no da acceso de administración ni desde la API:
-- con sesión aal1, un administrador con factor no ve ni modifica nada de la empresa.
-- Los roles de responsable y trabajador no dependen de esta comprobación.
-- =============================================================================
create or replace function public.mfa_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified');
$$;

create or replace function public.is_superadmin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid()) and public.mfa_ok();
$$;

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
      and (e.role <> 'admin' or public.mfa_ok())
  );
$$;

revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

-- Auditoría de altas y bajas del segundo factor (no depende de la app).
create or replace function public.audit_mfa_factor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = 'verified' and old.status is distinct from 'verified' then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (new.user_id, 'auth.mfa_enabled', 'user', new.user_id::text, jsonb_build_object('factor_type', new.factor_type));
  elsif tg_op = 'DELETE' and old.status = 'verified' then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (coalesce(auth.uid(), old.user_id), 'auth.mfa_disabled', 'user', old.user_id::text, jsonb_build_object('factor_type', old.factor_type));
  end if;
  return coalesce(new, old);
end $$;
revoke all on function public.audit_mfa_factor() from public, anon, authenticated;

drop trigger if exists w360_audit_mfa_factor on auth.mfa_factors;
create trigger w360_audit_mfa_factor after update or delete on auth.mfa_factors
  for each row execute function public.audit_mfa_factor();

-- Eventos de sesión que la app puede registrar.
create or replace function public.record_auth_event(p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if p_action not in ('auth.login', 'auth.logout', 'auth.mfa_verified') then
    raise exception 'Evento no permitido' using errcode = '22023';
  end if;
  perform public.log_audit(p_action, 'user', auth.uid()::text, null, '{}'::jsonb);
end $$;
