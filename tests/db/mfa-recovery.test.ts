import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createDb, createUser, type Db } from "./harness";

let db: Db;
let admin: string, worker: string, manager: string, other: string;
let company: string, workerEmp: string, adminEmp: string, otherEmp: string;

const verifiedFactor = (u: string) => db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [u]);
const codes = (u: string) => asUser(db, u, () => db.query<{ c: string[] }>(`select generate_mfa_recovery_codes() as c`), "aal2").then((r) => r.rows[0].c);
const use = (u: string, code: string) => asUser(db, u, () => db.query<{ ok: boolean }>(`select use_mfa_recovery_code($1) as ok`, [code])).then((r) => r.rows[0].ok);

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, "admin@r.test", "Admin");
  worker = await createUser(db, "worker@r.test", "Worker");
  manager = await createUser(db, "manager@r.test", "Manager");
  other = await createUser(db, "other@r.test", "Other");
  const org = (await db.query<{ id: string }>(`insert into organizations (name) values ('Org') returning id`)).rows[0].id;
  company = (await db.query<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa A') returning id`, [org])).rows[0].id;
  const other_co = (await db.query<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa B') returning id`, [org])).rows[0].id;
  const ids = await db.query<{ id: string; user_id: string }>(
    `insert into employees (company_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'worker'), ($1, $4, 'manager'), ($5, $6, 'worker') returning id, user_id`,
    [company, admin, worker, manager, other_co, other],
  );
  const byUser = Object.fromEntries(ids.rows.map((r) => [r.user_id, r.id]));
  adminEmp = byUser[admin]; workerEmp = byUser[worker]; otherEmp = byUser[other];
});

describe("códigos de recuperación", () => {
  it("no se pueden generar sin doble factor ni con sesión aal1", async () => {
    await expect(codes(worker)).rejects.toThrow(/Activa el doble factor/);
    await verifiedFactor(worker);
    await expect(asUser(db, worker, () => db.query(`select generate_mfa_recovery_codes()`))).rejects.toThrow(/Activa el doble factor/);
  });

  it("genera 10 códigos únicos y no expone el hash", async () => {
    const c = await codes(worker);
    expect(c).toHaveLength(10);
    expect(new Set(c).size).toBe(10);
    expect(c[0]).toMatch(/^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/);
    await expect(asUser(db, worker, () => db.query(`select code_hash from mfa_recovery_codes`))).rejects.toThrow(/permission denied/);
    const r = await asUser(db, worker, () => db.query(`select id, used_at from mfa_recovery_codes`));
    expect(r.rows).toHaveLength(10);
    const others = await asUser(db, admin, () => db.query(`select id from mfa_recovery_codes`));
    expect(others.rows).toHaveLength(0);
  });

  it("cada código sirve una sola vez, sin importar mayúsculas ni guiones", async () => {
    const c = await codes(worker);
    expect(await use(worker, c[0].toUpperCase().replace(/-/g, " "))).toBe(true);
    expect(await use(worker, c[0])).toBe(false);
    // Generar de nuevo invalida los anteriores.
    await codes(worker);
    expect(await use(worker, c[1])).toBe(false);
  });

  it("el código de otra persona no vale", async () => {
    await verifiedFactor(admin);
    const c = await codes(admin);
    expect(await use(worker, c[0])).toBe(false);
  });

  it("bloquea tras 5 fallos en 15 minutos", async () => {
    await db.query(`delete from mfa_recovery_failures`);
    const c = await codes(manager).catch(async () => { await verifiedFactor(manager); return codes(manager); });
    for (let i = 0; i < 5; i++) expect(await use(manager, `0000-0000-0000-000${i}`)).toBe(false);
    await expect(use(manager, c[0])).rejects.toThrow(/Demasiados intentos/);
  });

  it("al quitar el último factor se borran los códigos", async () => {
    await db.query(`delete from auth.mfa_factors where user_id = $1`, [admin]);
    const r = await db.query(`select 1 from mfa_recovery_codes where user_id = $1`, [admin]);
    expect(r.rows).toHaveLength(0);
  });
});

describe("restablecer el doble factor", () => {
  it("un administrador puede autorizarlo para alguien de su empresa", async () => {
    const r = await asUser(db, admin, () => db.query<{ u: string }>(`select authorize_mfa_reset($1) as u`, [workerEmp]));
    expect(r.rows[0].u).toBe(worker);
    const left = await db.query(`select 1 from mfa_recovery_codes where user_id = $1`, [worker]);
    expect(left.rows).toHaveLength(0);
    const log = await db.query<{ action: string }>(`select action from audit_logs where action = 'auth.mfa_reset'`);
    expect(log.rows).toHaveLength(1);
  });

  it("no para sí mismo, ni otra empresa, ni sin ser administrador", async () => {
    await verifiedFactor(admin);
    await expect(asUser(db, admin, () => db.query(`select authorize_mfa_reset($1)`, [adminEmp]), "aal2")).rejects.toThrow(/tu perfil/);
    await verifiedFactor(other);
    await expect(asUser(db, admin, () => db.query(`select authorize_mfa_reset($1)`, [otherEmp]), "aal2")).rejects.toThrow(/Solo un administrador/);
    await expect(asUser(db, manager, () => db.query(`select authorize_mfa_reset($1)`, [workerEmp]), "aal2")).rejects.toThrow(/Solo un administrador/);
  });

  it("un administrador con doble factor necesita sesión aal2", async () => {
    await expect(asUser(db, admin, () => db.query(`select authorize_mfa_reset($1)`, [workerEmp]))).rejects.toThrow(/Solo un administrador/);
  });

  it("el panel puede saber si alguien lo tiene activado", async () => {
    const r = await asUser(db, admin, () => db.query<{ on: boolean }>(`select employee_mfa_enabled($1) as on`, [workerEmp]), "aal2");
    expect(r.rows[0].on).toBe(true);
    await expect(asUser(db, worker, () => db.query(`select employee_mfa_enabled($1)`, [adminEmp]))).rejects.toThrow(/No autorizado/);
  });
});
