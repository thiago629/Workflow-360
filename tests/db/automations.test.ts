import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createDb, createUser, type Db } from "./harness";

let db: Db;
let admin: string, manager: string, worker: string, worker2: string;
let company: string, otherCompany: string, mgrEmp: string, workerEmp: string, worker2Emp: string;

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, "admin@demo.test", "Admin");
  manager = await createUser(db, "resp@demo.test", "Resp");
  worker = await createUser(db, "w1@demo.test", "W1");
  worker2 = await createUser(db, "w2@demo.test", "W2");
  const org = (await db.query<{ id: string }>(`insert into organizations (name) values ('Org') returning id`)).rows[0].id;
  company = (await db.query<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa') returning id`, [org])).rows[0].id;
  otherCompany = (await db.query<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Otra') returning id`, [org])).rows[0].id;
  await db.query(`insert into employees (company_id, user_id, role) values ($1, $2, 'admin')`, [company, admin]);
  mgrEmp = (await db.query<{ id: string }>(`insert into employees (company_id, user_id, role) values ($1, $2, 'manager') returning id`, [company, manager])).rows[0].id;
  workerEmp = (await db.query<{ id: string }>(
    `insert into employees (company_id, user_id, role, manager_id) values ($1, $2, 'worker', $3) returning id`, [company, worker, mgrEmp])).rows[0].id;
  worker2Emp = (await db.query<{ id: string }>(`insert into employees (company_id, user_id, role) values ($1, $2, 'worker') returning id`, [company, worker2])).rows[0].id;
});

const doc = (emp: string | null, title: string, path?: string) =>
  db.query<{ id: string }>(
    `insert into documents (company_id, employee_id, title, storage_path, mime_type, size_bytes) values ($1, $2, $3, $4, 'application/pdf', 1000) returning id`,
    [company, emp, title, path ?? `${company}/${crypto.randomUUID()}/f.pdf`],
  );

describe("documentos", () => {
  it("un documento personal solo lo ven la persona y quien la gestiona", async () => {
    await asUser(db, manager, () => doc(workerEmp, "Nómina diciembre"));
    const own = await asUser(db, worker, () => db.query(`select title from documents`));
    const other = await asUser(db, worker2, () => db.query(`select title from documents`));
    expect(own.rows).toHaveLength(1);
    expect(other.rows).toHaveLength(0);
    const n = await db.query(`select 1 from notifications where user_id = $1 and link = '/app/documentos'`, [worker]);
    expect(n.rows).toHaveLength(1);
  });

  it("un responsable no sube documentos a personas que no gestiona ni a toda la empresa", async () => {
    await expect(asUser(db, manager, () => doc(worker2Emp, "Contrato"))).rejects.toThrow(/row-level security/);
    await expect(asUser(db, manager, () => doc(null, "Política"))).rejects.toThrow(/row-level security/);
  });

  it("un trabajador no puede subir ni borrar, y la ruta debe estar en la carpeta de su empresa", async () => {
    await expect(asUser(db, worker, () => doc(workerEmp, "Falso"))).rejects.toThrow(/row-level security/);
    await expect(asUser(db, admin, () => doc(null, "Ruta ajena", `${otherCompany}/x/f.pdf`))).rejects.toThrow(/check constraint/);
    const d = await asUser(db, admin, () => doc(null, "Plan de igualdad"));
    const del = await asUser(db, worker, () => db.query(`delete from documents where id = $1 returning id`, [d.rows[0].id]));
    expect(del.rows).toHaveLength(0);
  });
});

describe("automatizaciones", () => {
  it("avisa una sola vez de jornadas abiertas demasiado tiempo", async () => {
    await db.query(
      `insert into work_sessions (company_id, employee_id, started_at) values ($1, $2, now() - interval '13 hours')`,
      [company, workerEmp],
    );
    expect((await db.query<{ n: number }>(`select notify_open_sessions() as n`)).rows[0].n).toBe(1);
    await db.query(`select notify_open_sessions()`);
    const w = await db.query(`select 1 from notifications where user_id = $1 and type = 'session_notice'`, [worker]);
    const m = await db.query(`select 1 from notifications where user_id = $1 and type = 'session_notice'`, [manager]);
    expect(w.rows).toHaveLength(1);
    expect(m.rows).toHaveLength(1);
  });

  it("respeta el umbral configurado por la empresa", async () => {
    await db.query(`update companies set settings = '{"open_session_alert_hours": 16}' where id = $1`, [company]);
    await db.query(`delete from notifications where type = 'session_notice'`);
    expect((await db.query<{ n: number }>(`select notify_open_sessions() as n`)).rows[0].n).toBe(0);
  });

  it("avisa de tareas que vencen en la próxima hora", async () => {
    await db.query(
      `insert into tasks (company_id, assignee_employee_id, title, due_at, created_by) values ($1, $2, 'Entregar parte', now() + interval '30 minutes', $3)`,
      [company, workerEmp, admin],
    );
    await db.query(`select notify_due_tasks()`);
    await db.query(`select notify_due_tasks()`);
    const r = await db.query(`select 1 from notifications where user_id = $1 and dedupe_key like 'task_due:%'`, [worker]);
    expect(r.rows).toHaveLength(1);
  });

  it("las automatizaciones y el lote push no se pueden ejecutar desde la app", async () => {
    for (const fn of ["notify_open_sessions()", "notify_due_tasks()", "purge_old_notifications()", "claim_push_batch(10)"]) {
      await expect(asUser(db, admin, () => db.query(`select ${fn}`))).rejects.toThrow(/permission denied/);
    }
  });

  it("el lote push reclama cada aviso una sola vez", async () => {
    const a = await db.query(`select * from claim_push_batch(500)`);
    const b = await db.query(`select * from claim_push_batch(500)`);
    expect(a.rows.length).toBeGreaterThan(0);
    expect(b.rows).toHaveLength(0);
  });
});
