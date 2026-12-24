/**
 * Datos FICTICIOS para desarrollo local. Nunca ejecutar contra producción.
 *   node --env-file=.env.local scripts/seed-dev.mts
 *
 * Crea una organización de demostración con dos empresas y cuentas de prueba:
 *   superadmin@demo.test  · superadministrador de la plataforma
 *   admin@demo.test       · administrador de ambas empresas
 *   responsable@demo.test · responsable en Construcciones Demo
 *   trabajador@demo.test  · trabajador (equipo del responsable)
 *   trabajador2@demo.test · trabajador en Servicios Demo
 * Contraseña común de desarrollo: la constante DEV_PASSWORD de este archivo.
 */
import { createClient } from "@supabase/supabase-js";

const DEV_PASSWORD = "Workflow360dev";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
  console.error(`Abortado: este script solo se ejecuta contra Supabase local (URL actual: ${url || "vacía"}).`);
  process.exit(1);
}
if (!secret) {
  console.error("Falta SUPABASE_SECRET_KEY en .env.local");
  process.exit(1);
}

const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

async function must<T>(p: PromiseLike<{ data: T; error: unknown }>, what: string): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${JSON.stringify(error)}`);
  return data as NonNullable<T>;
}

async function ensureUser(email: string, fullName: string): Promise<string> {
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
  const existing = list?.users.find((u) => u.email === email);
  if (existing) return existing.id;
  const created = await db.auth.admin.createUser({
    email,
    password: DEV_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (created.error) throw created.error;
  return created.data.user.id;
}

async function main() {
  const { data: existingOrg } = await db.from("organizations").select("id").eq("name", "Grupo Demo").maybeSingle();
  if (existingOrg) {
    console.log("Los datos de demostración ya existen. Para empezar de cero: npx supabase db reset && npm run seed:dev");
    return;
  }

  const users = {
    superadmin: await ensureUser("superadmin@demo.test", "Sara Plataforma"),
    admin: await ensureUser("admin@demo.test", "Francisco Demo"),
    manager: await ensureUser("responsable@demo.test", "Marta Responsable"),
    worker: await ensureUser("trabajador@demo.test", "Javier Trabajador"),
    worker2: await ensureUser("trabajador2@demo.test", "Lucía Operaria"),
  };

  await must(db.from("platform_admins").upsert({ user_id: users.superadmin }), "superadmin");

  const org = await must(
    db.from("organizations").insert({ name: "Grupo Demo", plan: "medium", max_employees: 100 }).select("id").single(),
    "organización",
  );
  const companies = await must(
    db
      .from("companies")
      .insert([
        { organization_id: org.id, name: "Construcciones Demo", legal_name: "Construcciones Demo S.L." },
        { organization_id: org.id, name: "Servicios Demo", legal_name: "Servicios Demo S.L." },
      ])
      .select("id, name"),
    "empresas",
  );
  const construcciones = companies.find((c) => c.name === "Construcciones Demo")!.id;
  const servicios = companies.find((c) => c.name === "Servicios Demo")!.id;

  const dept = await must(
    db.from("departments").insert({ company_id: construcciones, name: "Obras" }).select("id").single(),
    "departamento",
  );

  const insertEmployee = (row: Record<string, unknown>) =>
    must(db.from("employees").insert(row).select("id").single(), "trabajador");

  await insertEmployee({ company_id: construcciones, user_id: users.admin, role: "admin", job_title: "Gerente" });
  await insertEmployee({ company_id: servicios, user_id: users.admin, role: "admin", job_title: "Gerente" });
  const manager = await insertEmployee({
    company_id: construcciones,
    user_id: users.manager,
    role: "manager",
    department_id: dept.id,
    job_title: "Jefa de obra",
  });
  await must(db.from("departments").update({ manager_employee_id: manager.id }).eq("id", dept.id), "responsable de departamento");
  await insertEmployee({
    company_id: construcciones,
    user_id: users.worker,
    role: "worker",
    department_id: dept.id,
    manager_id: manager.id,
    job_title: "Oficial de primera",
  });
  await insertEmployee({ company_id: servicios, user_id: users.worker2, role: "worker", job_title: "Técnica de mantenimiento" });

  console.log("Datos de demostración creados (ficticios). Cuentas: ver cabecera de scripts/seed-dev.mts");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
