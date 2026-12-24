-- =============================================================================
-- WORKFLOW 360 — Fase B: flujos de acceso
--   * Vista previa de una invitación a partir del token (sin sesión).
--   * Registro de inicio y cierre de sesión en auditoría.
--   * Revocación de invitaciones auditada.
-- =============================================================================

-- Datos mínimos para mostrar la pantalla de invitación. No revela nada sin el token.
create or replace function public.get_invitation_preview(p_token text)
returns table (
  company_name text,
  email        text,
  role         text,
  role_label   text,
  expires_at   timestamptz,
  state        text
)
language sql stable security definer set search_path = '' as $$
  select c.name, i.email, i.role, r.label, i.expires_at,
         case
           when i.revoked_at is not null then 'revoked'
           when i.accepted_at is not null then 'accepted'
           when i.expires_at < now() then 'expired'
           when c.status <> 'active' then 'company_inactive'
           else 'valid'
         end
  from public.invitations i
  join public.companies c on c.id = i.company_id
  join public.roles r on r.key = i.role
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

-- Eventos de sesión: solo los dos tipos permitidos, siempre a nombre del usuario actual.
create or replace function public.record_auth_event(p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if p_action not in ('auth.login', 'auth.logout') then
    raise exception 'Evento no permitido' using errcode = '22023';
  end if;
  perform public.log_audit(p_action, 'user', auth.uid()::text, null, '{}'::jsonb);
end $$;

-- Revocar invitación (solo administradores de la empresa).
create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_company uuid;
begin
  select company_id into v_company from public.invitations
    where id = p_invitation_id and accepted_at is null and revoked_at is null;
  if v_company is null or not public.has_company_role(v_company, array['admin']) then
    raise exception 'Invitación no encontrada' using errcode = '42501';
  end if;
  update public.invitations set revoked_at = now() where id = p_invitation_id;
  perform public.log_audit('invitation.revoked', 'invitation', p_invitation_id::text, v_company);
end $$;

-- La revocación pasa a hacerse solo por RPC (queda auditada).
drop policy if exists invitations_revoke on public.invitations;
revoke update on public.invitations from authenticated;

-- El trabajador marca su bienvenida como completada (único campo de sistema editable).
create or replace function public.complete_onboarding()
returns void language sql security definer set search_path = '' as $$
  update public.profiles set onboarding_completed_at = coalesce(onboarding_completed_at, now())
  where id = auth.uid();
$$;

revoke all on function public.get_invitation_preview(text), public.record_auth_event(text),
  public.revoke_invitation(uuid), public.complete_onboarding() from public;
grant execute on function public.get_invitation_preview(text) to anon, authenticated;
grant execute on function public.record_auth_event(text), public.revoke_invitation(uuid),
  public.complete_onboarding() to authenticated;

-- Los perfiles no pueden falsear la fecha de bienvenida ni otros campos de sistema.
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_path, phone, locale, theme, notification_preferences)
  on public.profiles to authenticated;

-- -----------------------------------------------------------------------------
-- Email visible en perfiles (copia de auth.users, gestionada solo por el sistema).
-- -----------------------------------------------------------------------------
alter table public.profiles add column email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(left(new.raw_user_meta_data ->> 'full_name', 160), ''), lower(new.email))
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;

create or replace function public.sync_profile_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.sync_profile_email();

revoke all on function public.sync_profile_email(), public.handle_new_user() from public, anon, authenticated;
