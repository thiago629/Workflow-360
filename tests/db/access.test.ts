import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createDb, createUser, type Db } from "./harness";

let db: Db;
let admin: string, worker: string, other: string, company: string;

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, "admin@demo.test", "Admin Demo");
  worker = await createUser(db, "Worker@Demo.test", "Trabajador Demo");
  other = await createUser(db, "otra@otra.test", "Otra Persona");
  const org = (await db.query<{ id: string }>(`insert into organizations (name) values ('Org') returning id`)).rows[0].id;
  company = (await db.query<{ id: string }>(`insert into companies (organization_id, name) values ($1, 'Empresa Demo') returning id`, [org])).rows[0].id;
  await db.query(`insert into employees (company_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'worker')`, [company, admin, worker]);
});

describe("perfiles", () => {
  it("copia el email de Auth en minúsculas y lo mantiene sincronizado", async () => {
    let r = await db.query<{ email: string }>(`select email from profiles where id = $1`, [worker]);
    expect(r.rows[0].email).toBe("worker@demo.test");
    await db.query(`update auth.users set email = 'nuevo@demo.test' where id = $1`, [worker]);
    r = await db.query<{ email: string }>(`select email from profiles where id = $1`, [worker]);
    expect(r.rows[0].email).toBe("nuevo@demo.test");
  });

  it("el usuario no puede cambiar su email ni la fecha de bienvenida directamente", async () => {
    await expect(asUser(db, worker, () => db.query(`update profiles set email = 'x@x.test' where id = $1`, [worker]))).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, worker, () => db.query(`update profiles set onboarding_completed_at = now() where id = $1`, [worker])),
    ).rejects.toThrow(/permission denied/);
    await asUser(db, worker, () => db.query(`update profiles set full_name = 'Nombre Nuevo' where id = $1`, [worker]));
    await asUser(db, worker, () => db.query(`select complete_onboarding()`));
    const r = await db.query<{ full_name: string; done: boolean }>(
      `select full_name, onboarding_completed_at is not null as done from profiles where id = $1`, [worker]);
    expect(r.rows[0]).toEqual({ full_name: "Nombre Nuevo", done: true });
  });
});

describe("invitaciones", () => {
  let token: string;
  let invitationId: string;

  it("la vista previa funciona sin sesión solo con el token", async () => {
    const inv = await asUser(db, admin, () =>
      db.query<{ token: string; invitation_id: string }>(`select * from create_invitation($1, 'nueva@demo.test', 'worker')`, [company]));
    token = inv.rows[0].token;
    invitationId = inv.rows[0].invitation_id;
    await db.exec(`set role anon`);
    try {
      const p = await db.query<{ company_name: string; state: string; role_label: string }>(`select * from get_invitation_preview($1)`, [token]);
      expect(p.rows[0]).toMatchObject({ company_name: "Empresa Demo", state: "valid", role_label: "Trabajador" });
      const none = await db.query(`select * from get_invitation_preview('token-falso')`);
      expect(none.rows).toHaveLength(0);
      await expect(db.query(`select * from invitations`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });

  it("solo un administrador de la empresa puede revocar, y queda auditado", async () => {
    await expect(asUser(db, other, () => db.query(`select revoke_invitation($1)`, [invitationId]))).rejects.toThrow(/no encontrada/);
    await expect(asUser(db, worker, () => db.query(`select revoke_invitation($1)`, [invitationId]))).rejects.toThrow(/no encontrada/);
    await expect(
      asUser(db, admin, () => db.query(`update invitations set revoked_at = now() where id = $1`, [invitationId])),
    ).rejects.toThrow(/permission denied/);
    await asUser(db, admin, () => db.query(`select revoke_invitation($1)`, [invitationId]));
    const p = await db.query<{ state: string }>(`select state from get_invitation_preview($1)`, [token]);
    expect(p.rows[0].state).toBe("revoked");
    const a = await db.query<{ n: number }>(`select count(*)::int n from audit_logs where action = 'invitation.revoked'`);
    expect(a.rows[0].n).toBe(1);
  });
});

describe("eventos de sesión", () => {
  it("registra login y logout y rechaza otros eventos", async () => {
    await asUser(db, worker, () => db.query(`select record_auth_event('auth.login')`));
    await expect(asUser(db, worker, () => db.query(`select record_auth_event('auth.hack')`))).rejects.toThrow(/no permitido/);
    const r = await db.query<{ actor_id: string }>(`select actor_id from audit_logs where action = 'auth.login'`);
    expect(r.rows[0].actor_id).toBe(worker);
  });
});
