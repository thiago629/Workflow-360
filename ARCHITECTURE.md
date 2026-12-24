# WORKFLOW 360 — Arquitectura

> Estado: Etapa 1 (auditoría y arquitectura) completada el 24/12/2026.

## 1. Auditoría inicial

| Elemento | Resultado |
|---|---|
| Proyecto existente | **No había código.** Carpeta vacía; no se encontró ningún proyecto WORKFLOW 360 en Escritorio, Documentos u OneDrive. Se parte de cero. |
| Node.js / npm | v24.22.1 / 11.19.1 |
| Git | 2.56 (repositorio aún sin inicializar) |
| Docker | Instalado pero detenido → las pruebas de base de datos usan PGlite (PostgreSQL 17 embebido) |
| Framework | Next.js **16.5** (App Router, Turbopack, Cache Components, `proxy.ts` sustituye a `middleware.ts`) |

## 2. Tecnologías

| Capa | Elección | Motivo |
|---|---|---|
| Frontend | Next.js 16 + React 19 + TypeScript estricto | SSR, Server Actions, un solo despliegue |
| Estilos | Tailwind CSS v4 + tokens propios (`globals.css`) | Identidad coherente, modo claro/oscuro |
| Iconos / tipografía | Lucide · Inter | Requisito de diseño |
| Validación | Zod 4 (cliente y servidor) | Un esquema por formulario, reutilizado |
| Backend | Supabase (PostgreSQL 17, Auth, Storage, Edge Functions, Cron) | RLS nativo, gestionado, exportable |
| Sesiones | `@supabase/ssr` con cookies httpOnly | Sin tokens en `localStorage` |
| Mapas | Leaflet + teselas configurables (OpenStreetMap por defecto) | Sin dependencia de proveedor, sin coste inicial |
| Push | Web Push estándar (VAPID) | Funciona en Android, escritorio e iOS ≥16.4 instalado |
| Exportaciones | ExcelJS (XLSX/CSV) y PDF generado en servidor | Fase E |
| PWA | Manifest + Service Worker (Serwist) | Fase F |
| Pruebas | Vitest + PGlite (BD/RLS) · Playwright (E2E, Fase G) | |
| Hosting | Vercel (app) + Supabase (datos, región UE) | |

## 3. Estructura de la aplicación

```
src/
  app/
    (auth)/login, recuperar, invitacion/[token]     ← Fase B
    app/                 ← Aplicación del trabajador (mobile-first, barra inferior)
      page.tsx           Inicio / Mi día
      jornada/           Control horario
      agenda/            Calendario y tareas
      alertas/           Recordatorios y notificaciones
      perfil/
    admin/               ← Panel de administración (sidebar azul marino)
      page.tsx           Dashboard
      empresas/ trabajadores/ control-horario/ ubicaciones/
      tareas/ calendario/ informes/ notificaciones/ configuracion/
    api/                 Route handlers (exportaciones, push, cron)
  components/
    ui/                  Sistema de diseño (botones, tarjetas, badges, tema…)
    brand/               Logotipo
  features/<módulo>/     Lógica por módulo: queries, actions, schemas, componentes
  lib/                   env, supabase (server/client), utilidades
  proxy.ts               Refresco de sesión y protección de /app y /admin
supabase/migrations/     Migraciones SQL versionadas (fuente de verdad del esquema)
tests/db/                Pruebas de RLS y reglas de negocio sobre PostgreSQL real
```

Cada módulo futuro (vacaciones, QR, documentos, chat, IA…) se añade como
`features/<módulo>` + migración nueva, sin tocar los existentes.

## 4. Modelo multiempresa y permisos

```
organizations (cliente SaaS: plan y límites)
  └── companies (zona horaria, configuración propia)
        ├── departments (responsable opcional)
        └── employees  = persona ↔ empresa con rol (admin | manager | worker)
platform_admins = superadministradores de la plataforma
```

* Una persona puede pertenecer a varias empresas con roles distintos → el selector
  de empresa del panel cambia de contexto sin cerrar sesión.
* **Responsable** gestiona a quien tenga como `manager_id` o a los miembros del
  departamento que dirige.
* Toda la autorización vive en PostgreSQL (RLS + funciones `SECURITY DEFINER`).
  El frontend solo oculta lo que el usuario no puede usar.

Detalle de tablas y reglas: [DATABASE.md](DATABASE.md). Seguridad: [SECURITY.md](SECURITY.md).

## 5. Módulos y plan por fases

| Fase | Contenido | Estado |
|---|---|---|
| A | Auditoría, arquitectura, esquema base, RLS, pruebas de aislamiento, sistema visual base | ✅ Hecho |
| B | Login, recuperación de contraseña, invitaciones por email, onboarding, selector de empresa | Siguiente |
| C | App del trabajador: Mi día, jornada (fichar/pausas/historial/correcciones), agenda, recordatorios, ubicaciones, perfil | |
| D | Panel: dashboard, empresas, trabajadores, control horario, tareas, revisión de correcciones | |
| E | Centro de notificaciones, solicitudes generales, documentos, informes PDF/Excel/CSV | |
| F | PWA (manifest, iconos, service worker, instalación guiada, push), dominio y despliegue | |
| G | Seguridad, E2E, carga (10/100/500 trabajadores), accesibilidad, rendimiento medido | |
| H | Motor de automatizaciones y preparación de WORKFLOW AI | |

## 6. Servicios externos necesarios

| Servicio | Para qué | Cuándo | Coste orientativo |
|---|---|---|---|
| **Supabase** (región UE, p. ej. Frankfurt) | BD, Auth, Storage, cron | Fase B (imprescindible) | Free para pruebas; Pro ~25 $/mes para producción (copias diarias) |
| **Vercel** | Hosting de la app | Fase F | Hobby no admite uso comercial → Pro ~20 $/mes |
| **Dominio** (p. ej. workflow360.es) | `app.<dominio>` con HTTPS | Fase F | ~10–15 €/año |
| **Proveedor SMTP** (Resend, Brevo, SES…) | Invitaciones y recuperación de contraseña | Fase B | El SMTP de pruebas de Supabase tiene límites muy bajos; capa gratuita suficiente al inicio |
| **Claves VAPID** | Push web | Fase F | Gratis (se generan localmente) |
| **Teselas de mapa** | Mapas | Fase C | OSM gratis con uso moderado; para volumen, MapTiler/Stadia |
| **Sentry** (opcional) | Monitorización de errores | Fase G | Capa gratuita |

Ninguna credencial se ha inventado ni simulado. Sin Supabase configurado la app
lo indica explícitamente y no permite acceder a rutas privadas.

## 7. Riesgos técnicos y cómo se resuelven

| Riesgo | Mitigación |
|---|---|
| Fuga de datos entre empresas | `company_id` + FKs compuestas + RLS en todas las tablas + pruebas automáticas de aislamiento |
| Manipulación del registro horario | Escritura solo por RPC con hora del servidor; sin UPDATE/DELETE directos; trigger que impide borrar; historial `work_session_revisions` |
| Fichajes duplicados o "confirmados" sin conexión | `client_request_id` idempotente; la UI solo confirma tras respuesta del servidor (cola local en Fase F) |
| Push en iPhone | Solo funciona con la PWA instalada (iOS ≥16.4) y tras gesto del usuario → la UI lo explicará |
| Zonas horarias | Todo en `timestamptz` (UTC); la zona de cada empresa define el "día" en informes |
| Cumplimiento legal (registro horario, RGPD, geolocalización) | Herramientas técnicas preparadas; **requiere revisión jurídica antes de usar con trabajadores reales**. Vigilar el desarrollo reglamentario del registro horario digital |
| Escalabilidad | Índices por empresa/trabajador/fecha, paginación por cursor, agregados en SQL; colas (pg_cron/Edge Functions) solo cuando hagan falta |
| Dependencia de proveedor | PostgreSQL estándar + migraciones SQL versionadas → exportable a cualquier Postgres |
| Next.js 16 introduce cambios (proxy, Cache Components) | Se consulta la documentación incluida en `node_modules/next/dist/docs` antes de cada patrón nuevo |
