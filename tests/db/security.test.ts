import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createDb, createUser, type Db } from "./harness";

/**
 * Escenario ficticio:
 *   Organización "Grupo Demo" → Empresa A y Empresa B (admin: owner)
 *   Empresa A: manager (responsable de worker1), worker1, worker2
 *   Organización "Otra" → Empresa C: outsider
 */
let db: Db;
const u = {} as Record<"owner" | "manager" | "worker1" | "worker2" | "outsider" | "invitee", string>;
const c = {} as Record<"A" | "B" | "C", string>;
const e = {} as Record<"manager" | "worker1" | "worker2" | "outsider", string>;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<T>(sql, params);
  return r.rows[0];
}

beforeAll(async () => {
  db = await createDb();
  u.owner = await createUser(db, "owner@demo.test", "Propietario Demo");
  u.manager = await createUser(db, "manager@demo.test", "Responsable Demo");
  u.worker1 = await createUser(db, "worker1@demo.test", "Trabajador Uno");
  u.worker2 = await createUser(db, "worker2@demo.test", "Trabajador Dos");
  u.outsider = await createUser(db, "outsider@otra.test", "Persona Externa");
  u.invitee = await createUser(db, "nuevo@demo.test", "Persona Invitada");

  const org = await one<{ id: string }>(`insert into organizations (name) values ('Grupo Demo') returning id`);
  const org2 = await one<{ id: string }>(`insert into organizations (name) values ('Otra') returning id`);
  c.A = (await one<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa A') returning id`, [org.id])).id;
  c.B = (await one<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa B') returning id`, [org.id])).id;
  c.C = (await one<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa C') returning id`, [org2.id])).id;

  const add = async (company: string, user: string, role: string, manager: string | null = null) =>
    (await one<{ id: string }>(
      `insert into employees (company_id, user_id, role, manager_id) values ($1, $2, $3, $4) returning id`,
      [company, user, role, manager],
    )).id;
  await add(c.A, u.owner, "admin");
  await add(c.B, u.owner, "admin");
  e.manager = await add(c.A, u.manager, "manager");
  e.worker1 = await add(c.A, u.worker1, "worker", e.manager);
  e.worker2 = await add(c.A, u.worker2, "worker");
  e.outsider = await add(c.C, u.outsider, "worker");
});

describe("perfiles", () => {
  it("crea el perfil automáticamente al registrarse", async () => {
    const p = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [u.worker1]);
    expect(p.full_name).toBe("Trabajador Uno");
  });
});

describe("registro horario", () => {
  let sessionId: string;

  it("inicia jornada con la hora del servidor", async () => {
    const s = await asUser(db, u.worker1, () =>
      one<{ id: string; ended_at: string | null }>(`select * from clock_in($1)`, [c.A]),
    );
    expect(s.ended_at).toBeNull();
    sessionId = s.id;
  });

  it("impide dos jornadas abiertas", async () => {
    await expect(asUser(db, u.worker1, () => db.query(`select clock_in($1)`, [c.A]))).rejects.toThrow(
      /Ya tienes una jornada iniciada/,
    );
  });

  it("es idempotente con client_request_id", async () => {
    const rid = "11111111-1111-4111-8111-111111111111";
    const a = await asUser(db, u.worker2, () => one<{ id: string }>(`select * from clock_in($1, null, $2)`, [c.A, rid]));
    const b = await asUser(db, u.worker2, () => one<{ id: string }>(`select * from clock_in($1, null, $2)`, [c.A, rid]));
    expect(a.id).toBe(b.id);
  });

  it("gestiona pausas y cierra la jornada", async () => {
    await asUser(db, u.worker1, () => db.query(`select start_break($1)`, [sessionId]));
    await expect(asUser(db, u.worker1, () => db.query(`select start_break($1)`, [sessionId]))).rejects.toThrow(
      /pausa en curso/,
    );
    const s = await asUser(db, u.worker1, () => one<{ ended_at: string | null }>(`select * from clock_out($1)`, [sessionId]));
    expect(s.ended_at).not.toBeNull();
    const open = await one<{ n: number }>(`select count(*)::int n from work_breaks where session_id = $1 and ended_at is null`, [sessionId]);
    expect(open.n).toBe(0); // la pausa abierta se cierra con la jornada
  });

  it("no permite modificar ni borrar jornadas directamente", async () => {
    await expect(
      asUser(db, u.worker1, () => db.query(`update work_sessions set started_at = now() - interval '9 hours' where id = $1`, [sessionId])),
    ).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u.worker1, () => db.query(`delete from work_sessions where id = $1`, [sessionId]))).rejects.toThrow(
      /permission denied/,
    );
    // Ni siquiera el propietario de la base de datos puede borrar un registro horario.
    await expect(db.query(`delete from work_sessions where id = $1`, [sessionId])).rejects.toThrow(/no pueden eliminarse/);
  });

  it("guarda historial de cada cambio", async () => {
    const r = await one<{ n: number }>(`select count(*)::int n from work_session_revisions where session_id = $1`, [sessionId]);
    expect(r.n).toBeGreaterThanOrEqual(4); // alta, pausa, fin de pausa, cierre
  });

  it("no permite cerrar la jornada de otra persona", async () => {
    await expect(asUser(db, u.worker2, () => db.query(`select clock_out($1)`, [sessionId]))).rejects.toThrow(/no encontrada/);
  });
});

describe("aislamiento y permisos", () => {
  const count = (user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, async () => (await db.query<{ n: number }>(sql, params)).rows[0].n);

  it("una empresa externa no ve nada de la empresa A", async () => {
    expect(await count(u.outsider, `select count(*)::int n from companies where id = $1`, [c.A])).toBe(0);
    expect(await count(u.outsider, `select count(*)::int n from employees where company_id = $1`, [c.A])).toBe(0);
    expect(await count(u.outsider, `select count(*)::int n from work_sessions where company_id = $1`, [c.A])).toBe(0);
    expect(await count(u.outsider, `select count(*)::int n from profiles where id <> $1`, [u.outsider])).toBe(0);
  });

  it("un externo no puede fichar en otra empresa", async () => {
    await expect(asUser(db, u.outsider, () => db.query(`select clock_in($1)`, [c.A]))).rejects.toThrow(/No perteneces/);
  });

  it("el trabajador solo ve sus jornadas", async () => {
    expect(await count(u.worker1, `select count(*)::int n from work_sessions where employee_id <> $1`, [e.worker1])).toBe(0);
  });

  it("el responsable ve a su equipo y no al resto", async () => {
    expect(await count(u.manager, `select count(*)::int n from work_sessions where employee_id = $1`, [e.worker1])).toBe(1);
    expect(await count(u.manager, `select count(*)::int n from work_sessions where employee_id = $1`, [e.worker2])).toBe(0);
  });

  it("el administrador ve sus empresas y no las ajenas", async () => {
    expect(await count(u.owner, `select count(*)::int n from companies`)).toBe(2);
    expect(await count(u.owner, `select count(*)::int n from work_sessions where company_id = $1`, [c.A])).toBe(2);
  });

  it("un trabajador no puede cambiar su propio rol", async () => {
    const res = await asUser(db, u.worker1, () => db.query(`update employees set role = 'admin' where id = $1`, [e.worker1]));
    expect(res.affectedRows ?? 0).toBe(0);
    const r = await one<{ role: string }>(`select role from employees where id = $1`, [e.worker1]);
    expect(r.role).toBe("worker");
  });

  it("los recordatorios son estrictamente personales", async () => {
    await asUser(db, u.worker1, () =>
      db.query(`insert into reminders (title, remind_at) values ('Llamar a un cliente', now() + interval '1 day')`),
    );
    expect(await count(u.manager, `select count(*)::int n from reminders`)).toBe(0);
    expect(await count(u.owner, `select count(*)::int n from reminders`)).toBe(0);
    expect(await count(u.worker1, `select count(*)::int n from reminders`)).toBe(1);
  });

  it("no se puede crear una tarea en una empresa ajena", async () => {
    await expect(
      asUser(db, u.outsider, () =>
        db.query(`insert into tasks (company_id, title, assignee_employee_id) values ($1, 'x', $2)`, [c.A, e.worker1]),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("solicitudes de corrección", () => {
  let requestId: string;

  it("el trabajador solicita y el responsable aprueba con trazabilidad", async () => {
    const r = await asUser(db, u.worker1, () =>
      one<{ id: string }>(
        `insert into correction_requests (company_id, employee_id, requested_started_at, requested_ended_at, reason)
         values ($1, $2, now() - interval '30 hours', now() - interval '22 hours', 'Olvidé fichar ayer')
         returning id`,
        [c.A, e.worker1],
      ),
    );
    requestId = r.id;

    await expect(asUser(db, u.worker1, () => db.query(`select review_correction($1, true)`, [requestId]))).rejects.toThrow(
      /no encontrada/,
    );
    await expect(asUser(db, u.worker2, () => db.query(`select review_correction($1, true)`, [requestId]))).rejects.toThrow(
      /no encontrada/,
    );

    const done = await asUser(db, u.manager, () =>
      one<{ status: string; session_id: string }>(`select * from review_correction($1, true, 'Correcto')`, [requestId]),
    );
    expect(done.status).toBe("approved");

    const rev = await one<{ n: number }>(
      `select count(*)::int n from work_session_revisions where correction_request_id = $1`,
      [requestId],
    );
    expect(rev.n).toBe(1);
    const notif = await one<{ n: number }>(
      `select count(*)::int n from notifications where user_id = $1 and type = 'request_resolved'`,
      [u.worker1],
    );
    expect(notif.n).toBe(1);
    const audit = await one<{ n: number }>(`select count(*)::int n from audit_logs where action = 'correction.approved'`);
    expect(audit.n).toBe(1);
  });

  it("no se puede resolver dos veces", async () => {
    await expect(asUser(db, u.manager, () => db.query(`select review_correction($1, false)`, [requestId]))).rejects.toThrow(
      /ya fue resuelta/,
    );
  });
});

describe("tareas", () => {
  it("el asignatario cambia el estado pero no el contenido", async () => {
    const t = await asUser(db, u.manager, () =>
      one<{ id: string }>(
        `insert into tasks (company_id, title, assignee_employee_id) values ($1, 'Visitar cliente', $2) returning id`,
        [c.A, e.worker1],
      ),
    );
    await asUser(db, u.worker1, () => db.query(`update tasks set status = 'done' where id = $1`, [t.id]));
    const row = await one<{ status: string; completed_at: string | null }>(`select status, completed_at from tasks where id = $1`, [t.id]);
    expect(row.status).toBe("done");
    expect(row.completed_at).not.toBeNull();
    await expect(asUser(db, u.worker1, () => db.query(`update tasks set title = 'Otra' where id = $1`, [t.id]))).rejects.toThrow(
      /Solo puedes cambiar el estado/,
    );
    const n = await one<{ n: number }>(`select count(*)::int n from notifications where user_id = $1 and type = 'task_assigned'`, [u.worker1]);
    expect(n.n).toBe(1);
  });
});

describe("invitaciones", () => {
  let token: string;

  it("solo un administrador puede invitar", async () => {
    await expect(
      asUser(db, u.manager, () => db.query(`select * from create_invitation($1, 'x@demo.test', 'worker')`, [c.A])),
    ).rejects.toThrow(/No tienes permiso/);
    const inv = await asUser(db, u.owner, () =>
      one<{ token: string }>(`select * from create_invitation($1, 'Nuevo@Demo.test', 'worker', null, $2)`, [c.A, e.manager]),
    );
    token = inv.token;
    expect(token).toHaveLength(64);
    const stored = await one<{ n: number }>(`select count(*)::int n from invitations where token_hash = $1`, [token]);
    expect(stored.n).toBe(0); // el token nunca se guarda en claro
  });

  it("otra persona no puede usar la invitación", async () => {
    await expect(asUser(db, u.worker2, () => db.query(`select accept_invitation($1)`, [token]))).rejects.toThrow(
      /otra dirección de correo/,
    );
  });

  it("la persona invitada se une a la empresa con su responsable", async () => {
    const emp = await asUser(db, u.invitee, () =>
      one<{ company_id: string; manager_id: string; role: string }>(`select * from accept_invitation($1)`, [token]),
    );
    expect(emp.company_id).toBe(c.A);
    expect(emp.manager_id).toBe(e.manager);
    expect(emp.role).toBe("worker");
    await expect(asUser(db, u.invitee, () => db.query(`select accept_invitation($1)`, [token]))).rejects.toThrow(/no es válida/);
  });
});

describe("ubicaciones", () => {
  it("la geolocalización del dispositivo exige consentimiento", async () => {
    await expect(
      asUser(db, u.worker1, () =>
        db.query(
          `insert into work_locations (company_id, employee_id, label, latitude, longitude, source)
           values ($1, $2, 'Obra', 40.4, -3.7, 'device_gps')`,
          [c.A, e.worker1],
        ),
      ),
    ).rejects.toThrow(/check constraint/);
  });
});
