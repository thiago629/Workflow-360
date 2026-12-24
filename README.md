# WORKFLOW 360

**Workforce Management Platform** — Una plataforma. Todas tus empresas. Todo organizado.

Aplicación del trabajador (jornada, agenda, ubicaciones, tareas, recordatorios) y panel de
administración multiempresa, sobre Next.js 16 + Supabase.

## Documentación

* [ARCHITECTURE.md](ARCHITECTURE.md) — tecnologías, estructura, fases, servicios y riesgos
* [DATABASE.md](DATABASE.md) — tablas, funciones, conservación y pruebas
* [SECURITY.md](SECURITY.md) — modelo de seguridad y pendientes
* [CHANGELOG.md](CHANGELOG.md)

## Puesta en marcha (desarrollo)

```bash
npm install
cp .env.example .env.local   # rellenar con los datos de Supabase
npm run dev                  # http://localhost:3000
```

### Conectar Supabase

1. Crear un proyecto en <https://supabase.com/dashboard> (región **UE**, p. ej. Frankfurt).
2. *Project Settings → API Keys*: copiar la **Project URL** y la **Publishable key** en `.env.local`.
3. Aplicar las migraciones: *SQL Editor* → pegar `supabase/migrations/20261224000001_core_schema.sql`
   (o, con la CLI: `npx supabase link` y `npx supabase db push`).
4. Nombrar al primer superadministrador (SQL Editor, tras registrarse):
   `insert into platform_admins (user_id) select id from auth.users where email = 'tu@email';`

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm run typecheck` | Comprobación de tipos |
| `npm run lint` | ESLint |
| `npm test` | Todas las pruebas |
| `npm run test:db` | Pruebas de RLS y reglas de negocio en PostgreSQL |
