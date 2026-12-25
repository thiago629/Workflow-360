-- =============================================================================
-- WORKFLOW 360 — Registro de exportaciones de informes
-- Los usuarios no pueden llamar a log_audit directamente (evita entradas falsas);
-- esta función solo deja constancia de una exportación que la persona puede hacer.
-- =============================================================================
create or replace function public.record_report_export(
  p_company_id uuid, p_period text, p_rows integer, p_employee_id uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_company_role(p_company_id, array['admin', 'manager']) then
    raise exception 'No tienes permiso para exportar informes' using errcode = '42501';
  end if;
  if p_period !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Periodo no válido' using errcode = '22023';
  end if;
  if p_employee_id is not null and not public.can_manage_employee(p_employee_id) then
    raise exception 'No tienes permiso para exportar a esta persona' using errcode = '42501';
  end if;
  perform public.log_audit('report.exported', 'work_sessions', p_period, p_company_id,
    jsonb_build_object('rows', greatest(coalesce(p_rows, 0), 0), 'employee_id', p_employee_id));
end $$;

revoke all on function public.record_report_export(uuid, text, integer, uuid) from public, anon;
grant execute on function public.record_report_export(uuid, text, integer, uuid) to authenticated;
