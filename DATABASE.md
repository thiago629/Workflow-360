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

Migraciones: `20261224000001_core_schema.sql` (esquema) y `20261224000002_access_flows.sql`
(acceso: email en `profiles`, privilegios por columna, funciones anteriores).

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
migraciones y comprueba 28 escenarios: aislamiento entre empresas, visibilidad por rol,
inmutabilidad del fichaje, idempotencia, correcciones, invitaciones, tareas y consentimiento.
