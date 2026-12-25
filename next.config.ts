import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

/**
 * Política de seguridad de contenido.
 * - Solo scripts propios; sin eval en producción; sin objetos; no se puede incrustar en iframes.
 * - 'unsafe-inline' en scripts es necesario porque las páginas se prerenderizan (cacheComponents):
 *   los nonces no son compatibles con el prerenderizado parcial (ver la guía de CSP de Next.js).
 *   Para compensar: atributos de evento en línea (onclick="…") bloqueados con script-src-attr 'none'
 *   y SRI, que añade el hash de cada archivo JavaScript para que el navegador rechace uno modificado.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self'${supabaseUrl ? ` ${supabaseUrl}` : ""}${isDev ? " ws: wss:" : ""}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  ...(appUrl.startsWith("https://") ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // La ubicación solo la pide la propia app, cuando la persona pulsa el botón y da su consentimiento.
  { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=(), usb=(), interest-cohort=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Documentos de hasta 4 MB (+ margen del formulario). Vercel admite 4,5 MB por petición.
    serverActions: { bodySizeLimit: "4.4mb" },
    // Subresource Integrity: hash sha256 en los scripts generados (experimental en Next.js).
    sri: { algorithm: "sha256" },
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
