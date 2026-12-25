# WORKFLOW 360 — Seguridad

## Principios aplicados

1. **La base de datos decide.** RLS activado en todas las tablas; privilegios revocados
   por defecto y concedidos tabla a tabla y columna a columna.
2. **Sin escrituras directas en el registro horario.** Solo RPC con la hora del servidor.
3. **Aislamiento por empresa** con FKs compuestas `(id, company_id)`: es imposible
   asociar un fichaje, tarea o ubicación a un trabajador de otra empresa.
4. **Funciones `SECURITY DEFINER` con `search_path = ''`** y referencias cualificadas.
5. **Secretos:** solo la URL y la clave *publishable* llegan al navegador. La clave secreta
   (`SUPABASE_SECRET_KEY`) solo se usará en servidor y nunca con prefijo `NEXT_PUBLIC_`.
6. **Sesiones** en cookies gestionadas por `@supabase/ssr`; el `proxy` valida la sesión con
   `getClaims()` en cada petición a `/app` y `/admin`.
7. **Invitaciones:** token aleatorio de 128 bits ×2, guardado solo como hash, de un solo uso,
   con caducidad (máx. 30 días) y ligado al email invitado.
8. **Auditoría** inmutable de acciones administrativas.
9. **Acceso (Fase B):** registro público desactivado (solo por invitación); contraseñas de
   8–72 caracteres con letras y números; mensaje de error de acceso genérico (no revela si
   el correo existe); la recuperación responde igual exista o no la cuenta; cambiar la
   contraseña exige la actual; aviso por correo al cambiarla; redirecciones `next` limitadas
   a rutas internas; empresa activa en cookie `httpOnly` validada contra las pertenencias.
10. **Perfil:** el usuario solo puede modificar columnas no sensibles de su perfil
   (privilegios por columna); el email se sincroniza desde Auth por trigger.
11. **Clave secreta** (`SUPABASE_SECRET_KEY`): solo en `src/lib/supabase/admin.ts`
   (`server-only`), para crear la cuenta al aceptar una invitación.
12. **Ubicación:** nunca en segundo plano; el GPS del dispositivo exige consentimiento en el
   momento del registro (restricción en la base de datos).

## Añadido en las fases C–H

* **Cabeceras** (`next.config.ts`): CSP (solo scripts propios, sin `eval` en producción,
  `frame-ancestors 'none'`, `object-src 'none'`), HSTS, `nosniff`, `X-Frame-Options`,
  `Referrer-Policy` y `Permissions-Policy` (ubicación solo desde la propia app; cámara y
  micrófono desactivados). `script-src` incluye `'unsafe-inline'` porque las páginas se
  prerenderizan y Next.js inserta scripts sin nonce: mejora pendiente (SRI o nonces).
* **Documentos**: bucket privado, ruta obligatoria `empresa/…`, tipo comprobado por la firma
  real del archivo (no por la extensión), máximo 4 MB, descarga solo mediante URL firmada de
  60 s tras comprobar el acceso con RLS. Subir: admin o responsable de esa persona.
* **Exportaciones CSV**: celdas que empiezan por `= + - @` se neutralizan (inyección de
  fórmulas). Cada exportación del panel queda en auditoría. `log_audit` no es invocable por
  los usuarios (no se pueden falsificar entradas).
* **Push**: la clave VAPID privada solo está en el servidor; `/api/cron/push` exige
  `Authorization: Bearer CRON_SECRET` (comparación en tiempo constante). La URL y el secreto
  que usa pg_cron están cifrados en Supabase Vault.
* **Service worker**: no guarda en caché páginas con datos personales ni peticiones POST;
  sin conexión muestra una página que explica que no se puede fichar.
* **Panel**: el último administrador activo no puede quitarse el rol ni desactivarse; solo
  el superadministrador activa o desactiva empresas; cambios de empresa, departamentos y
  personas quedan auditados con valor anterior y nuevo.
* La clave secreta de Supabase solo se usa en servidor para: crear cuentas invitadas,
  deshacer un documento cuya subida falló, y la cola de notificaciones push.

## Doble factor y cabeceras (0.4.0)

* **Doble factor (TOTP)** con app de autenticación (Google/Microsoft Authenticator…), para
  cualquier persona desde *Perfil → Verificación en dos pasos*. No usa correo ni SMS.
  * Con un factor verificado, la app exige el código al entrar (`/verificar`) antes de
    cualquier página protegida.
  * En la base de datos (`mfa_ok()`): los permisos de **administrador y superadministrador**
    de quien tiene factor solo valen con sesión verificada (`aal2`). Con solo la contraseña,
    ni siquiera desde la API se ve o modifica nada de la empresa. Comprobado con pruebas
    automáticas y contra Supabase local.
  * Cada empresa puede **exigirlo a sus administradores** (*Configuración*): sin factor no
    entran al panel, y no pueden desactivarlo mientras la empresa lo exija. Para activarlo
    hay que tenerlo uno mismo antes.
  * Altas y bajas de factores quedan en auditoría (disparador en `auth.mfa_factors`).
  * **Códigos de recuperación** (propios: Supabase aún no los ofrece a los proyectos): 10
    códigos de un solo uso (64 bits cada uno), guardados como hash sha256 con sal; solo se
    muestran al generarlos y generar nuevos anula los anteriores. Exige sesión `aal2`.
    Usar uno quita el doble factor para volver a activarlo. Límite propio en la base de
    datos: 5 fallos cada 15 minutos por cuenta (este sí funciona también en local).
  * **Restablecer desde el panel** (móvil perdido): solo un administrador de la empresa,
    nunca para sí mismo; a un superadministrador solo lo restablece otro. Pide
    confirmación, queda en auditoría y borra también sus códigos de recuperación.
* **Límite de intentos**: lo aplica Supabase Auth (inicio de sesión y códigos, por IP).
  Comprobado en local que **no limita** porque no hay proxy delante
  (`GOTRUE_RATE_LIMIT_HEADER` sin definir): se aceptaron 60 códigos erróneos seguidos.
  **Antes de producción hay que comprobarlo en Supabase cloud** (probar códigos erróneos y
  ver que responde 429).
* **CSP**: los nonces no son compatibles con el prerenderizado parcial que usa la app
  (`cacheComponents`), por eso `'unsafe-inline'` sigue en `script-src`. Añadido:
  `script-src-attr 'none'` (bloquea `onclick="…"` y similares), `frame-src 'none'` y
  **SRI** (`experimental.sri`): los scripts del framework llevan hash sha256 y el navegador
  rechaza uno modificado. Comprobado en build de producción: hidratación y navegación sin
  errores de CSP ni de integridad.

## Pendiente

* Confirmar el límite de intentos en Supabase cloud; limitación de peticiones en las rutas
  públicas propias (necesita un almacén compartido, p. ej. Upstash, en Vercel).
* Copias de seguridad (Supabase Pro + PITR) y prueba de restauración documentada (Fase G).
* Revisión jurídica RGPD/LOPDGDD, registro horario y geolocalización **antes de usar con
  trabajadores reales**. Este software aporta herramientas técnicas; no certifica cumplimiento.

## Notificar una vulnerabilidad

Contactar con el responsable técnico del proyecto; no abrir incidencias públicas.
