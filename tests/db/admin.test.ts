import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createDb, createUser, type Db } from "./harness";

let db: Db;
let admin: string, manager: string, worker: string, worker2: string, outsider: string;
let company: string, adminEmp: string, mgrEmp: string, workerEmp: string;

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, "admin@demo.test", "Admin");
  manager = await createUser(db, "resp@demo.test", "Resp");
  worker = await createUser(db, "w1@demo.test", "W1");
  worker2 = await createUser(db, "w2@demo.test", "W2");
  outsider = await createUser(db, "x@otra.test", "X");
  const org = (await db.query<{ id: string }>(`insert into organizations (name) values ('Org') returning id`)).rows[0].id;
  company = (await db.query<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa') returning id`, [org])).rows[0].id;
  adminEmp = (await db.query<{ id: string }>(`insert into employees (company_id, user_id, role) values ($1, $2, 'admin') returning id`, [company, admin])).rows[0].id;
  mgrEmp = (await db.query<{ id: string }>(`insert into employees (company_id, user_id, role) values ($1, $2, 'manager') returning id`, [company, manager])).rows[0].id;
  workerEmp = (await db.query<{ id: string }>(
    `insert into employees (company_id, user_id, role, manager_id) values ($1, $2, 'worker', $3) returning id`, [company, worker, mgrEmp])).rows[0].id;
  await db.query(`insert into employees (company_id, user_id, role) values ($1, $2, 'worker')`, [company, worker2]);
});

describe("personas", () => {
  it("el último administrador no puede quitarse el rol ni desactivarse", async () => {
    await expect(
      asUser(db, admin, () => db.query(`update employees set role = 'worker' where id = $1`, [adminEmp])),
    ).rejects.toThrow(/al menos un administrador/);
    await expect(
      asUser(db, admin, () => db.query(`update employees set status = 'inactive' where id = $1`, [adminEmp])),
    ).rejects.toThrow(/al menos un administrador/);
  });

  it("no se puede mover a una persona a otra empresa ni cambiar su cuenta", async () => {
    await expect(
      asUser(db, admin, () => db.query(`update employees set user_id = $1 where id = $2`, [outsider, workerEmp])),
    ).rejects.toThrow(/permission denied/);
  });

  it("los cambios quedan auditados con antes y después", async () => {
    await asUser(db, admin, () => db.query(`update employees set job_title = 'Oficial' where id = $1`, [workerEmp]));
    const r = await db.query<{ metadata: { changes: Record<string, { from: unknown; to: unknown }> }; actor_id: string }>(
      `select metadata, actor_id from audit_logs where action = 'employees.update' order by id desc limit 1`);
    expect(r.rows[0].actor_id).toBe(admin);
    expect(r.rows[0].metadata.changes.job_title).toEqual({ from: null, to: "Oficial" });
  });

  it("un responsable no puede cambiar roles", async () => {
    const r = await asUser(db, manager, () => db.query(`update employees set role = 'admin' where id = $1 returning id`, [workerEmp]));
    expect(r.rows).toHaveLength(0);
  });
});

describe("empresas", () => {
  it("el admin edita datos pero no el estado; la zona horaria se valida", async () => {
    await asUser(db, admin, () => db.query(`update companies set legal_name = 'Empresa SL' where id = $1`, [company]));
    await expect(
      asUser(db, admin, () => db.query(`update companies set status = 'inactive' where id = $1`, [company])),
    ).rejects.toThrow(/superadministrador/);
    await expect(
      asUser(db, admin, () => db.query(`update companies set timezone = 'Marte/Olympus' where id = $1`, [company])),
    ).rejects.toThrow(/Zona horaria/);
  });
});

describe("comunicados", () => {
  it("el admin llega a toda la empresa; el responsable solo a su equipo", async () => {
    const a = await asUser(db, admin, () => db.query<{ n: number }>(`select send_announcement($1, 'Cierre por festivo', 'El lunes cerramos') as n`, [company]));
    expect(a.rows[0].n).toBe(3);
    const m = await asUser(db, manager, () => db.query<{ n: number }>(`select send_announcement($1, 'Reunión de equipo') as n`, [company]));
    expect(m.rows[0].n).toBe(1);
    const w2 = await db.query(`select title from notifications where user_id = $1 and type = 'announcement'`, [worker2]);
    expect(w2.rows.map((x) => (x as { title: string }).title)).toEqual(["Cierre por festivo"]);
  });

  it("un trabajador no puede enviar comunicados", async () => {
    await expect(
      asUser(db, worker, () => db.query(`select send_announcement($1, 'Hola a todos')`, [company])),
    ).rejects.toThrow(/permiso/);
  });
});

describe("exportaciones", () => {
  it("admin y responsable dejan constancia; un trabajador no puede", async () => {
    await asUser(db, admin, () => db.query(`select record_report_export($1, '2026-12', 10)`, [company]));
    await asUser(db, manager, () => db.query(`select record_report_export($1, '2026-12', 3, $2)`, [company, workerEmp]));
    const r = await db.query(`select count(*)::int as n from audit_logs where action = 'report.exported'`);
    expect((r.rows[0] as { n: number }).n).toBe(2);
    await expect(asUser(db, worker, () => db.query(`select record_report_export($1, '2026-12', 1)`, [company]))).rejects.toThrow(/permiso/);
    await expect(asUser(db, manager, () => db.query(`select record_report_export($1, '2026-12', 1, $2)`, [company, adminEmp]))).rejects.toThrow(/permiso/);
  });
  it("los usuarios no pueden escribir en la auditoría directamente", async () => {
    await expect(asUser(db, admin, () => db.query(`select log_audit('x', 'y', 'z')`))).rejects.toThrow(/permission denied/);
  });
});
