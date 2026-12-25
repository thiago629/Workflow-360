import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Rutas que requieren sesión. La autorización real la hace RLS en la base de datos. */
const PROTECTED_PREFIXES = ["/app", "/admin", "/documentos", "/doble-factor", "/verificar"];

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const isProtected = PROTECTED_PREFIXES.some(
    (p) => request.nextUrl.pathname === p || request.nextUrl.pathname.startsWith(`${p}/`),
  );

  // Sin Supabase configurado no hay sesiones: las rutas protegidas no son accesibles.
  if (!url || !key) {
    return isProtected ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // Refresca el token y valida la sesión contra Supabase Auth (no solo la cookie).
  const { data } = await supabase.auth.getClaims();

  if (isProtected && !data?.claims) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(login);
  }

  // Doble factor: con un factor verificado, la sesión debe estar verificada (aal2) para entrar.
  if (isProtected && data?.claims?.aal !== "aal2" && !request.nextUrl.pathname.startsWith("/verificar")) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      const verify = new URL("/verificar", request.url);
      verify.searchParams.set("next", request.nextUrl.pathname);
      const redirect = NextResponse.redirect(verify);
      for (const c of response.cookies.getAll()) redirect.cookies.set(c);
      return redirect;
    }
  }
  return response;
}

export const config = {
  matcher: [
    // Todo salvo estáticos, imágenes y ficheros de la PWA.
    "/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sw.js|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
