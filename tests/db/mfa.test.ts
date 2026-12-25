import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createDb, createUser, type Db } from "./harness";

let db: Db;
let admin: string, worker: string, superadmin: string, company: string;

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, "admin@demo.test", "Admin");
  worker = await createUser(db, "w@demo.test", "W");
  superadmin = await createUser(db, "super@demo.test", "Super");
  const org = (await db.query<{ id: string }>(`insert into organizations (name) values ('Org') returning id`)).rows[0].id;
  company = (await db.query<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa') returning id`, [org])).rows[0].id;
  await db.query(`insert into employees (company_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'worker')`, [company, admin, worker]);
  await db.query(`insert into platform_admins (user_id) values ($1)`, [superadmin]);
});

const canAdmin = (u: string, aal: "aal1" | "aal2" = "aal1") =>
  asUser(db, u, () => db.query<{ ok: boolean }>(`select has_company_role($1, array['admin']) as ok`, [company]), aal).then((r) => r.rows[0].ok);

describe("doble factor", () => {
  it("sin factor verificado, el admin funciona como siempre", async () => {
    expect(await canAdmin(admin)).toBe(true);
  });

  it("un factor sin verificar no cambia nada", async () => {
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'unverified')`, [admin]);
    expect(await canAdmin(admin)).toBe(true);
  });

  it("con factor verificado, el admin necesita sesión aal2", async () => {
    await db.query(`update auth.mfa_factors set status = 'verified' where user_id = $1`, [admin]);
    expect(await canAdmin(admin, "aal1")).toBe(false);
    expect(await canAdmin(admin, "aal2")).toBe(true);
    // Sin aal2 no puede ni editar la empresa.
    const r = await asUser(db, admin, () => db.query(`update companies set legal_name = 'X' where id = $1 returning id`, [company]));
    expect(r.rows).toHaveLength(0);
  });

  it("el superadministrador con factor también necesita aal2", async () => {
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [superadmin]);
    const a = await asUser(db, superadmin, () => db.query<{ ok: boolean }>(`select is_superadmin() as ok`));
    const b = await asUser(db, superadmin, () => db.query<{ ok: boolean }>(`select is_superadmin() as ok`), "aal2");
    expect(a.rows[0].ok).toBe(false);
    expect(b.rows[0].ok).toBe(true);
  });

  it("el acceso de trabajador no depende del doble factor", async () => {
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [worker]);
    const r = await asUser(db, worker, () => db.query<{ ok: boolean }>(`select is_company_member($1) as ok`, [company]));
    expect(r.rows[0].ok).toBe(true);
  });
});

describe("auditoría del doble factor", () => {
  it("activar y quitar un factor queda registrado", async () => {
    const u = await createUser(db, "audit@demo.test", "Audit");
    const f = await db.query<{ id: string }>(`insert into auth.mfa_factors (user_id) values ($1) returning id`, [u]);
    await db.query(`update auth.mfa_factors set status = 'verified' where id = $1`, [f.rows[0].id]);
    await db.query(`delete from auth.mfa_factors where id = $1`, [f.rows[0].id]);
    const r = await db.query<{ action: string }>(`select action from audit_logs where entity_id = $1 order by id`, [u]);
    expect(r.rows.map((x) => x.action)).toEqual(["auth.mfa_enabled", "auth.mfa_disabled"]);
  });
});
