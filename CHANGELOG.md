# Changelog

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
