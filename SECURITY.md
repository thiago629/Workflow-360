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
9. **Ubicación:** nunca en segundo plano; el GPS del dispositivo exige consentimiento en el
   momento del registro (restricción en la base de datos).

## Pendiente (fases siguientes)

* Política de contraseñas, verificación de email y límites de intentos en Supabase Auth (Fase B).
* Cabeceras de seguridad (CSP, HSTS, Referrer-Policy) y limitación de peticiones (Fase F/G).
* Validación de archivos subidos y Storage privado con URLs firmadas (Fase E).
* Copias de seguridad (Supabase Pro + PITR) y prueba de restauración documentada (Fase G).
* Revisión jurídica RGPD/LOPDGDD, registro horario y geolocalización **antes de usar con
  trabajadores reales**. Este software aporta herramientas técnicas; no certifica cumplimiento.

## Notificar una vulnerabilidad

Contactar con el responsable técnico del proyecto; no abrir incidencias públicas.
