import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createDb, createUser, type Db } from "./harness";

let db: Db;
let admin: string, manager: string, worker: string, worker2: string, company: string;
let workerEmp: string, worker2Emp: string;

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, "admin@demo.test", "Admin Demo");
  manager = await createUser(db, "resp@demo.test", "Resp Demo");
  worker = await createUser(db, "worker@demo.test", "Trabajador Demo");
  worker2 = await createUser(db, "worker2@demo.test", "Trabajadora Dos");
  const org = (await db.query<{ id: string }>(`insert into organizations (name) values ('Org') returning id`)).rows[0].id;
  company = (await db.query<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa') returning id`, [org])).rows[0].id;
  await db.query(`insert into employees (company_id, user_id, role) values ($1, $2, 'admin')`, [company, admin]);
  const mgr = (await db.query<{ id: string }>(`insert into employees (company_id, user_id, role) values ($1, $2, 'manager') returning id`, [company, manager])).rows[0].id;
  workerEmp = (await db.query<{ id: string }>(
    `insert into employees (company_id, user_id, role, manager_id) values ($1, $2, 'worker', $3) returning id`, [company, worker, mgr])).rows[0].id;
  worker2Emp = (await db.query<{ id: string }>(
    `insert into employees (company_id, user_id, role) values ($1, $2, 'worker') returning id`, [company, worker2])).rows[0].id;
});

describe("solicitudes de corrección", () => {
  it("no permite pedir corrección de la jornada de otra persona", async () => {
    const s = await asUser(db, worker2, () => db.query<{ id: string }>(`select (clock_in($1)).id`, [company]));
    await asUser(db, worker2, () => db.query(`select clock_out($1)`, [s.rows[0].id]));
    await expect(
      asUser(db, worker, () =>
        db.query(
          `insert into correction_requests (company_id, employee_id, session_id, requested_started_at, requested_ended_at, reason)
           values ($1, $2, $3, now() - interval '3 hours', now() - interval '1 hour', 'Me equivoqué')`,
          [company, workerEmp, s.rows[0].id])),
    ).rejects.toThrow(/no pertenece/);
  });

  it("avisa al responsable directo y a los administradores, no a otros", async () => {
    await asUser(db, worker, () =>
      db.query(
        `insert into correction_requests (company_id, employee_id, requested_started_at, requested_ended_at, reason)
         values ($1, $2, now() - interval '9 hours', now() - interval '1 hour', 'Olvidé fichar ayer')`,
        [company, workerEmp]));
    const r = await db.query<{ user_id: string }>(
      `select user_id from notifications where type = 'request_pending' order by user_id`);
    expect(r.rows.map((x) => x.user_id).sort()).toEqual([admin, manager].sort());
  });

  it("solo una solicitud pendiente por jornada", async () => {
    const s = await asUser(db, worker, () => db.query<{ id: string }>(`select (clock_in($1)).id`, [company]));
    await asUser(db, worker, () => db.query(`select clock_out($1)`, [s.rows[0].id]));
    const insert = () =>
      asUser(db, worker, () =>
        db.query(
          `insert into correction_requests (company_id, employee_id, session_id, requested_started_at, requested_ended_at, reason)
           values ($1, $2, $3, now() - interval '5 hours', now() - interval '1 hour', 'Salí más tarde')`,
          [company, workerEmp, s.rows[0].id]));
    await insert();
    await expect(insert()).rejects.toThrow(/pendiente/);
  });
});

describe("recordatorios", () => {
  it("se convierten en notificación una vez y avanzan si son periódicos", async () => {
    await asUser(db, worker, () =>
      db.query(`insert into reminders (title, remind_at, recurrence, company_id) values
        ('Único', now() + interval '1 second', 'none', $1),
        ('Diario', now() + interval '1 second', 'daily', $1),
        ('Futuro', now() + interval '2 days', 'none', $1)`, [company]));
    // Simula que ya han vencido.
    await db.query(`update reminders set next_run_at = now() - interval '1 minute' where title in ('Único', 'Diario')`);
    const sent = await db.query<{ n: number }>(`select dispatch_due_reminders() as n`);
    expect(sent.rows[0].n).toBe(2);
    const again = await db.query<{ n: number }>(`select dispatch_due_reminders() as n`);
    expect(again.rows[0].n).toBe(0);

    const n = await db.query<{ title: string }>(`select title from notifications where user_id = $1 and type = 'reminder' order by title`, [worker]);
    expect(n.rows.map((x) => x.title)).toEqual(["Diario", "Único"]);
    const r = await db.query<{ title: string; future: boolean | null }>(
      `select title, next_run_at > now() as future from reminders order by title`);
    expect(r.rows).toEqual([
      { title: "Diario", future: true },
      { title: "Futuro", future: true },
      { title: "Único", future: null },
    ]);
  });

  it("un usuario no puede ejecutar el envío ni ver recordatorios ajenos", async () => {
    await expect(asUser(db, worker, () => db.query(`select dispatch_due_reminders()`))).rejects.toThrow(/permission denied/);
    const r = await asUser(db, worker2, () => db.query(`select * from reminders`));
    expect(r.rows).toHaveLength(0);
  });
});

describe("notificaciones", () => {
  it("marcar todas como leídas solo afecta a las propias", async () => {
    const before = await db.query<{ n: number }>(`select count(*)::int as n from notifications where read_at is null and user_id <> $1`, [worker]);
    const r = await asUser(db, worker, () => db.query<{ n: number }>(`select mark_all_notifications_read() as n`));
    expect(r.rows[0].n).toBeGreaterThan(0);
    const after = await db.query<{ n: number }>(`select count(*)::int as n from notifications where read_at is null and user_id <> $1`, [worker]);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("el trabajador no ve tareas ni ubicaciones de un compañero", async () => {
    await asUser(db, worker2, () =>
      db.query(`insert into work_locations (company_id, employee_id, label, source) values ($1, $2, 'Obra B', 'manual')`, [company, worker2Emp]));
    const r = await asUser(db, worker, () => db.query(`select * from work_locations`));
    expect(r.rows).toHaveLength(0);
  });
});
