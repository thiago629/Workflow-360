# WORKFLOW 360 — Base de datos

Fuente de verdad: `supabase/migrations/*.sql` (nunca cambios manuales en producción).

## Tablas

| Tabla | Contenido | Notas |
|---|---|---|
| `roles` | Catálogo: superadmin, admin, manager, worker | Solo lectura |
| `organizations` | Cliente SaaS (plan, límites de trabajadores/almacenamiento, features) | Preparado para planes; sin pagos |
| `companies` | Empresas; zona horaria (`Europe/Madrid`), idioma, logo, estado | |
| `departments` | Departamentos con responsable opcional | |
| `profiles` | Datos personales 1:1 con `auth.users`; tema y preferencias de notificación | Se crea automáticamente al registrarse |
| `platform_admins` | Superadministradores | Solo se gestiona desde SQL |
| `employees` | Pertenencia persona↔empresa: rol, departamento, responsable, estado | No se borra: se desactiva |
| `work_sessions` | Jornadas (inicio, fin, ubicaciones opcionales, origen) | Escritura solo por RPC; prohibido borrar |
| `work_breaks` | Pausas de una jornada | Igual que las jornadas |
| `work_session_revisions` | Historial inmutable de cada alta o cambio, con motivo y solicitud de corrección | |
| `work_session_totals` (vista) | Horas brutas, pausas y horas efectivas | `security_invoker`: respeta RLS |
| `work_locations` | Ubicaciones registradas por el trabajador | GPS del dispositivo exige `consent_given` |
| `correction_requests` | Solicitudes de corrección (pendiente/aprobada/rechazada/cancelada) | |
| `tasks` | Tareas personales o asignadas | El asignatario solo cambia el estado |
| `reminders` | Recordatorios personales con repetición | Privados: nadie más los ve |
| `notifications` | Centro de notificaciones con `dedupe_key` | Sin duplicados |
| `push_subscriptions` | Suscripciones Web Push | Fase F |
| `audit_logs` | Acciones administrativas | Solo inserción |
| `invitations` | Invitaciones con caducidad | Solo se guarda el hash SHA-256 del token |

## Funciones (RPC)

| Función | Quién | Qué hace |
|---|---|---|
| `clock_in(company, location?, request_id?)` | Trabajador activo | Abre jornada con `now()` del servidor; idempotente |
| `clock_out(session, location?)` | Titular | Cierra pausas abiertas y la jornada |
| `start_break` / `end_break` | Titular | Pausas (una abierta como máximo) |
| `review_correction(request, approve, comment)` | Responsable/admin (no el propio) | Aplica la corrección, deja revisión, auditoría y notificación |
| `create_invitation(...)` | Admin | Devuelve el token una sola vez; respeta el límite del plan |
| `accept_invitation(token)` | Usuario con el mismo email | Crea la pertenencia a la empresa |
| `get_invitation_preview(token)` | Cualquiera con el enlace | Empresa, rol, email y estado (válida, caducada, usada, revocada) sin exponer otros datos |
| `revoke_invitation(id)` | Admin | Anula una invitación pendiente; auditado |
| `record_auth_event(action)` | Usuario autenticado | Deja `auth.login` / `auth.logout` en auditoría |
| `complete_onboarding()` | Usuario autenticado | Marca la bienvenida como vista |
| `mark_all_notifications_read()` | Usuario autenticado | Marca como leídos solo sus avisos |
| `send_announcement(company, title, body?, role?)` | Admin (empresa) / responsable (su equipo) | Comunicado como aviso; auditado |
| `record_report_export(company, period, rows, employee?)` | Admin / responsable | Deja constancia de una exportación |
| `dispatch_due_reminders()` | Solo `service_role` (pg_cron, cada minuto) | Convierte recordatorios vencidos en avisos y programa el siguiente |
| `notify_open_sessions()` | Solo `service_role` (cada 15 min) | Avisa de jornadas abiertas más horas de las configuradas (12 por defecto) |
| `notify_due_tasks()` | Solo `service_role` (cada 5 min) | Avisa de tareas que vencen en la próxima hora |
| `purge_old_notifications()` | Solo `service_role` (diario) | Borra avisos **leídos** de más de 180 días (nunca registros horarios) |
| `claim_push_batch(limit)` | Solo `service_role` | Entrega cada aviso pendiente de push una sola vez |
| `configure_push_dispatch(url, secret)` | Solo `service_role` | Guarda en Vault la URL y el secreto que usa pg_cron |

Migraciones (en orden):

1. `…01_core_schema.sql` — esquema, RLS, fichaje.
2. `…02_access_flows.sql` — acceso, invitaciones, privilegios por columna.
3. `…03_worker_features.sql` — correcciones (una pendiente por jornada, avisos), recordatorios.
4. `…04_scheduler.sql` — pg_cron para recordatorios.
5. `…05_admin.sql` — auditoría automática con antes/después, regla del último administrador,
   columnas editables de empresas y personas, comunicados.
6. `…06_documents_automations.sql` — tabla `documents` + bucket privado, automatizaciones, cola push.
7. `…07_report_audit.sql` — auditoría de exportaciones.
8. `…08_push_dispatch.sql` — pg_net + Vault para disparar el envío push (si están disponibles).
9. `…09_mfa.sql` — `mfa_ok()`: permisos de administrador solo con sesión `aal2` si hay doble
   factor; auditoría de altas y bajas de factores; evento `auth.mfa_verified`.
10. `…10_mfa_recovery.sql` — códigos de recuperación (hash con sal, un solo uso, 5 fallos /
   15 min) y autorización para que un administrador restablezca el doble factor.

## Conservación

* Registros horarios: **4 años mínimo** (art. 34.9 del Estatuto de los Trabajadores).
  La base de datos impide su borrado.
* Pendiente de definir con asesoría: plazos de ubicaciones, notificaciones y auditoría,
  y el procedimiento de supresión/anonimización al terminar la relación laboral.

## Pruebas

```bash
npm run test:db
```

Levanta PostgreSQL 17 en memoria con un `auth` compatible con Supabase, aplica las
migraciones y comprueba los escenarios de seguridad: aislamiento entre empresas, visibilidad
por rol, inmutabilidad del fichaje, idempotencia, correcciones, invitaciones, tareas,
consentimiento, documentos, comunicados, último administrador, automatizaciones, auditoría y
doble factor y su recuperación. `npm test` ejecuta además las pruebas unitarias (zonas horarias,
CSV): 76 en total.
