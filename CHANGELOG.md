# Changelog

## [0.4.1] — 2026-12-25 · Recuperación del doble factor

### Añadido
- Códigos de recuperación: 10 de un solo uso, para copiar o descargar; entrar con uno quita
  el doble factor para volver a activarlo. Límite de 5 fallos cada 15 minutos.
- Botón «Restablecer doble factor» en la ficha de cada persona (administradores), con
  confirmación y auditoría.

### Corregido
- Tras quitar el doble factor, la sesión se renueva para no seguir pidiendo el código.
- El logo de la página de doble factor ya no se solapa con «Volver».

## [0.4.0] — 2026-12-25 · Doble factor y cabeceras

### Añadido
- Verificación en dos pasos (TOTP) con app de autenticación: activar con QR, pedir el código
  al entrar, desactivar. Enlaces en el perfil y en el panel.
- Opción por empresa para exigir el doble factor a los administradores.
- En la base de datos, los permisos de administrador exigen sesión verificada si la persona
  tiene doble factor; auditoría de altas, bajas y verificaciones.
- CSP con `script-src-attr 'none'` y `frame-src 'none'`; SRI en los scripts.

### Comprobado
- 66 pruebas, tipos, lint y build. Flujo completo en el navegador con cuentas ficticias.
- En Supabase local no hay límite de intentos de código (sin proxy): pendiente comprobarlo
  en la nube antes de producción.

## [0.3.0] — 2026-12-24 · Fases C–H

### Trabajador (C)
* Mi día con fichaje real: entrada, pausas (descanso/comida), salida con confirmación; solo
  se muestra como guardado lo que confirma el servidor; sin conexión los botones se bloquean.
* Mi jornada: horas por día (semana/mes), registros con pausas y lugar, solicitudes de
  corrección y descarga CSV del propio registro.
* Agenda (día/semana/mes), tareas, recordatorios con repetición, alertas, ubicaciones con
  consentimiento explícito (una sola lectura, sin seguimiento), Mis documentos.

### Panel (D)
* Control horario: quién trabaja ahora, horas por persona, detalle con historial de cambios,
  aprobar/rechazar correcciones.
* Ubicaciones, tareas y calendario del equipo; edición de personas; configuración de empresa,
  departamentos y registro de actividad; empresas (superadministrador).

### Notificaciones, documentos e informes (E)
* Comunicados, documentos privados, informes mensuales con CSV e impresión/PDF.

### App instalable y sin conexión (F)
* Manifiesto, iconos, service worker, aviso de instalación (Android/escritorio e
  instrucciones para iPhone), página sin conexión y notificaciones push (Web Push + VAPID).

### Seguridad y pruebas (G)
* Cabeceras de seguridad; 60 pruebas automáticas (base de datos y unitarias).

### Automatizaciones (H)
* pg_cron: recordatorios (1 min), jornadas abiertas (15 min), tareas por vencer (5 min),
  limpieza de avisos leídos (diaria) y disparo del envío push (1 min).

## [0.2.0] — 2026-12-24 · Fase B: acceso, empresas y permisos

### Añadido
- Supabase local (Docker) con Mailpit; `npm run seed:dev` con datos ficticios.
- Inicio de sesión, cierre de sesión, recuperación y cambio de contraseña.
- Invitaciones: el admin invita por correo (o copia el enlace); la persona crea su cuenta
  y entra directamente a su empresa. Enlaces de un solo uso, caducidad y revocación.
- Selector de empresa activa para quien pertenece a varias.
- Redirección por rol: trabajadores a `/app`, administración y responsables a `/admin`.
- App del trabajador: Mi día (saludo, reloj, bienvenida inicial) y Perfil (datos, tema,
  contraseña). Panel: resumen con datos reales y Trabajadores (lista e invitaciones).
- Plantillas de correo en español (recuperación y aviso de cambio de contraseña).
- Migración `access_flows` y 5 pruebas nuevas (28 en total).

## [0.1.0] — 2026-12-24 · Fase A: auditoría y arquitectura

### Añadido
- Proyecto Next.js 16 + TypeScript estricto + Tailwind v4.
- Esquema de base de datos multiempresa con RLS, roles, registro horario inmutable con
  historial, correcciones, tareas, recordatorios, notificaciones, invitaciones y auditoría.
- 23 pruebas automáticas de seguridad y reglas de negocio sobre PostgreSQL 17 (PGlite).
- Sistema visual base: paleta oficial, Inter, modo claro/oscuro/sistema, logotipo, botones,
  tarjetas y badges.
- Clientes de Supabase (servidor/navegador) y `proxy` de protección de `/app` y `/admin`.
- Documentación: README, ARCHITECTURE, DATABASE, SECURITY.
