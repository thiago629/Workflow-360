# WORKFLOW 360

**Workforce Management Platform** — Una plataforma. Todas tus empresas. Todo organizado.

Aplicación del trabajador (jornada, agenda, ubicaciones, tareas, recordatorios) y panel de
administración multiempresa, sobre Next.js 16 + Supabase.

## Documentación

* [ARCHITECTURE.md](ARCHITECTURE.md) — tecnologías, estructura, fases, servicios y riesgos
* [DATABASE.md](DATABASE.md) — tablas, funciones, conservación y pruebas
* [SECURITY.md](SECURITY.md) — modelo de seguridad y pendientes
* [CHANGELOG.md](CHANGELOG.md)

## Puesta en marcha (desarrollo local)

Requisitos: Node 22+, Docker Desktop en marcha.

```bash
npm install
npx supabase start          # Postgres, Auth, Storage y Mailpit en Docker; aplica las migraciones
npx supabase status         # muestra la URL y las claves locales
cp .env.example .env.local  # pegar API URL, Publishable key y Secret key de `status`
npm run seed:dev            # datos ficticios de prueba (solo funciona contra localhost)
npm run push:configure      # opcional: conecta pg_cron con /api/cron/push (notificaciones push)
npm run dev                 # http://localhost:3000
```

* **Cuentas de prueba:** `superadmin@`, `admin@`, `responsable@`, `trabajador@` y
  `trabajador2@demo.test`. La contraseña de desarrollo está en `scripts/seed-dev.mts`.
  Son personas inventadas: no se usan datos de trabajadores reales.
* **Correo:** todo lo que envía la app (invitaciones, recuperación de contraseña) llega a
  Mailpit, en <http://127.0.0.1:54324>. Nada sale a Internet.
* **Studio** (ver tablas): <http://127.0.0.1:54323>.
* `npm run db:reset` borra la base local, reaplica migraciones; después repetir `seed:dev`.

### Conectar Supabase en la nube (más adelante)

1. Crear un proyecto en <https://supabase.com/dashboard> (región **UE**, p. ej. Frankfurt).
2. *Project Settings → API Keys*: copiar la **Project URL** y la **Publishable key** en `.env.local`.
3. Aplicar las migraciones de `supabase/migrations/`, en orden (con la CLI:
   `npx supabase link` y `npx supabase db push`). En *Database → Extensions* activar
   `pg_cron` y `pg_net` **antes** para que se programen las automatizaciones.
4. Configurar SMTP propio (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`)
   y, en Auth, desactivar el registro público y usar las plantillas de `supabase/templates/`.
   En *Authentication → Multi-Factor* activar **TOTP** (en local ya está en `supabase/config.jsonc`).
5. Generar claves VAPID nuevas (`npx web-push generate-vapid-keys`) y un `CRON_SECRET`
   largo; ponerlos en las variables del servidor (Vercel) y ejecutar
   `PUSH_DISPATCH_URL=https://tu-dominio/api/cron/push npm run push:configure` con las
   variables de producción para que la base de datos dispare los envíos.
6. Nombrar al primer superadministrador (SQL Editor, tras registrarse):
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
| `npm run seed:dev` | Datos ficticios en el Supabase **local** |
| `npm run db:reset` | Reinicia la base de datos local |
| `npm run push:configure` | Guarda en Vault la URL y el secreto del envío push |
| `npm run icons` | Regenera los iconos de la PWA desde el logotipo |
