-- =============================================================================
-- WORKFLOW 360 — Recuperación del doble factor
-- 1) Códigos de recuperación propios (Supabase aún no los ofrece a los proyectos):
--    10 códigos de un solo uso, guardados como hash sha256 con sal. Solo se muestran
--    una vez, al generarlos. Usar uno quita el doble factor para volver a activarlo.
-- 2) Restablecimiento por un administrador de la empresa (móvil perdido).
-- La eliminación del factor la hace el servidor con la API de Auth tras estas
-- comprobaciones; aquí se autoriza, se limita y se audita.
-- =============================================================================

create table public.mfa_recovery_codes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  salt       text not null,
  code_hash  text not null,
  created_at timestamptz not null default now(),
  used_at    timestamptz
);
create index mfa_recovery_codes_user_idx on public.mfa_recovery_codes (user_id);
alter table public.mfa_recovery_codes enable row level security;
create policy mfa_recovery_codes_read on public.mfa_recovery_codes
  for select to authenticated using (user_id = auth.uid());
revoke all on public.mfa_recovery_codes from anon, authenticated;
-- Nunca se exponen la sal ni el hash.
grant select (id, created_at, used_at) on public.mfa_recovery_codes to authenticated;

-- Intentos fallidos de código de recuperación (para limitar la fuerza bruta).
create table public.mfa_recovery_failures (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at      timestamptz not null default now()
);
create index mfa_recovery_failures_user_idx on public.mfa_recovery_failures (user_id, at desc);
alter table public.mfa_recovery_failures enable row level security;
revoke all on public.mfa_recovery_failures from anon, authenticated;

create or replace function public.mfa_code_hash(p_salt text, p_code text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_salt || ':' || lower(regexp_replace(p_code, '[^0-9a-zA-Z]', '', 'g')), 'UTF8')), 'hex');
$$;
revoke all on function public.mfa_code_hash(text, text) from public, anon, authenticated;

create or replace function public.has_verified_mfa(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_factors where user_id = p_user and status = 'verified');
$$;
revoke all on function public.has_verified_mfa(uuid) from public, anon, authenticated;

-- Genera 10 códigos nuevos (invalida los anteriores). Exige sesión verificada (aal2).
create or replace function public.generate_mfa_recovery_codes()
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_codes text[] := '{}';
  v_code text;
  v_salt text;
begin
  if auth.uid() is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_verified_mfa(auth.uid()) or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Activa el doble factor y entra con tu código antes de generar códigos de recuperación' using errcode = '42501';
  end if;
  delete from public.mfa_recovery_codes where user_id = auth.uid();
  for i in 1..10 loop
    -- 16 caracteres hexadecimales de un UUID aleatorio (64 bits) → xxxx-xxxx-xxxx-xxxx
    v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    v_code := substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4) || '-' || substr(v_code, 13, 4);
    v_salt := gen_random_uuid()::text;
    insert into public.mfa_recovery_codes (user_id, salt, code_hash)
    values (auth.uid(), v_salt, public.mfa_code_hash(v_salt, v_code));
    v_codes := v_codes || v_code;
  end loop;
  perform public.log_audit('auth.mfa_recovery_generated', 'user', auth.uid()::text, null, '{}'::jsonb);
  return v_codes;
end $$;
revoke all on function public.generate_mfa_recovery_codes() from public, anon;
grant execute on function public.generate_mfa_recovery_codes() to authenticated;

-- Comprueba y consume un código. Devuelve false si no vale (sin lanzar error, para que el
-- intento fallido quede guardado). Máximo 5 fallos cada 15 minutos.
create or replace function public.use_mfa_recovery_code(p_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if (select count(*) from public.mfa_recovery_failures
      where user_id = auth.uid() and at > now() - interval '15 minutes') >= 5 then
    raise exception 'Demasiados intentos. Espera 15 minutos.' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  select id into v_id from public.mfa_recovery_codes
  where user_id = auth.uid() and used_at is null and code_hash = public.mfa_code_hash(salt, p_code)
  limit 1
  for update;
  if v_id is null then
    insert into public.mfa_recovery_failures (user_id) values (auth.uid());
    perform public.log_audit('auth.mfa_recovery_failed', 'user', auth.uid()::text, null, '{}'::jsonb);
    return false;
  end if;
  update public.mfa_recovery_codes set used_at = now() where id = v_id;
  delete from public.mfa_recovery_failures where user_id = auth.uid();
  perform public.log_audit('auth.mfa_recovery_used', 'user', auth.uid()::text, null, '{}'::jsonb);
  return true;
end $$;
revoke all on function public.use_mfa_recovery_code(text) from public, anon;
grant execute on function public.use_mfa_recovery_code(text) to authenticated;

-- ¿Tiene esta persona doble factor? Para el panel (administradores de su empresa).
create or replace function public.employee_mfa_enabled(p_employee_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_company uuid; v_user uuid;
begin
  select company_id, user_id into v_company, v_user from public.employees where id = p_employee_id;
  if v_company is null or not public.has_company_role(v_company, array['admin']) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return v_user is not null and public.has_verified_mfa(v_user);
end $$;
revoke all on function public.employee_mfa_enabled(uuid) from public, anon;
grant execute on function public.employee_mfa_enabled(uuid) to authenticated;

-- Autoriza que un administrador restablezca el doble factor de una persona de su empresa.
-- Devuelve el user_id para que el servidor borre los factores con la API de Auth.
create or replace function public.authorize_mfa_reset(p_employee_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid; v_user uuid;
begin
  select company_id, user_id into v_company, v_user from public.employees where id = p_employee_id;
  if v_company is null or not public.has_company_role(v_company, array['admin']) then
    raise exception 'Solo un administrador de la empresa puede restablecer el doble factor' using errcode = '42501';
  end if;
  if v_user is null then
    raise exception 'Esta persona aún no tiene cuenta' using errcode = '22023';
  end if;
  if v_user = auth.uid() then
    raise exception 'Tu propio doble factor se gestiona desde tu perfil' using errcode = '42501';
  end if;
  if exists (select 1 from public.platform_admins where user_id = v_user) and not public.is_superadmin() then
    raise exception 'Solo otro superadministrador puede restablecer este acceso' using errcode = '42501';
  end if;
  if not public.has_verified_mfa(v_user) then
    raise exception 'Esta persona no tiene el doble factor activado' using errcode = '22023';
  end if;
  delete from public.mfa_recovery_codes where user_id = v_user;
  perform public.log_audit('auth.mfa_reset', 'employee', p_employee_id::text, v_company,
    jsonb_build_object('user_id', v_user));
  return v_user;
end $$;
revoke all on function public.authorize_mfa_reset(uuid) from public, anon;
grant execute on function public.authorize_mfa_reset(uuid) to authenticated;

-- Sin ningún factor verificado, los códigos de recuperación dejan de tener sentido.
create or replace function public.audit_mfa_factor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = 'verified' and old.status is distinct from 'verified' then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (new.user_id, 'auth.mfa_enabled', 'user', new.user_id::text, jsonb_build_object('factor_type', new.factor_type));
  elsif tg_op = 'DELETE' and old.status = 'verified' then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (coalesce(auth.uid(), old.user_id), 'auth.mfa_disabled', 'user', old.user_id::text, jsonb_build_object('factor_type', old.factor_type));
    if not public.has_verified_mfa(old.user_id) then
      delete from public.mfa_recovery_codes where user_id = old.user_id;
    end if;
  end if;
  return coalesce(new, old);
end $$;
